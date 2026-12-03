/* Exact AVR mode: the built program of an AVR board (mcu-build.js, a .hex) run in the simulation by avr8js
   (avr8js.js, MIT), instruction by instruction at the chip's own clock, in place of the sketch interpreter.

     McuAvr.can(boardId)          has this board an exact mode (ATmega328P boards and chips, Mega 2560, Leonardo, Micro)
     McuAvr.wants(params)         does a part with these params ask for it (its own choice, else the app's setting)
     McuAvr.hold                  Set of part ids that run interpreted for now (breakpoints, no compiler)
     McuAvr.compile(e, board)     → what McuSketch.compile gives the simulation: { ok, errors, warnings, exact: true,
                                    start(host) → run }. e: the MCU element with e.hex (Intel hex) and e.sym
                                    ({ loop, setup, delay }: the program's addresses of those functions)
     McuAvr.key(boardId, code, libs)  what a built program is kept with, to see that the sketch has changed since
     McuAvr.parseHex(text, size)  → { bytes, size }

   The run meets the circuit as the interpreter's does (sim-digital.js): step(t, q) runs the chip from t for a
   slice and says when to come back. The chip stops at once when a pin changes its drive or the converter starts,
   and asks the circuit to come to that very time, so every edge is at the instruction that made it. The hardware
   I2C and SPI ports play their bytes on the pins bit by bit (a transfer, as the interpreter's Wire and SPI). */
(function (root) {
  "use strict";

  const KIND = { uno: "m328", nano: "m328", promini5: "m328", promini3: "m328", atmega328p: "m328", atmega328p8: "m328", mega: "m2560", leonardo: "m32u4", micro: "m32u4" };
  const can = id => !!KIND[id];
  const BAUDS = [300, 600, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 31250, 38400, 57600, 74880, 76800, 115200, 230400, 250000, 500000, 1000000, 2000000];
  const SLEEP = { 0: "idle", 1: "adc", 2: "down", 3: "save", 6: "standby", 7: "save" };

  // what a built program was built from, in a few characters: kept with it, so a sketch changed since is seen
  function key(boardId, code, libs) {
    let h = 0x811c9dc5; const s = String(code) + (Array.isArray(libs) && libs.length ? "\n" + libs.map(l => l.n + "@" + l.v).join(",") : "");
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return `${boardId}:${s.length}:${h.toString(16)}`;
  }

  function parseHex(text, size) {
    const bytes = new Uint8Array(size); let base = 0, top = 0;
    for (const l of String(text || "").split(/\r?\n/)) {
      if (l[0] !== ":") continue;
      const n = parseInt(l.substr(1, 2), 16), a = parseInt(l.substr(3, 4), 16), ty = parseInt(l.substr(7, 2), 16);
      if (ty === 2) base = parseInt(l.substr(9, 4), 16) << 4;
      else if (ty === 4) base = parseInt(l.substr(9, 4), 16) * 65536;
      else if (ty === 0) for (let i = 0; i < n; i++) { const at = base + a + i; if (at < size) { bytes[at] = parseInt(l.substr(9 + 2 * i, 2), 16); if (at >= top) top = at + 1; } }
    }
    return { bytes, size: top };
  }

  // Arduino Mega 2560: the board's pins by port and bit (the core's pins_arduino.h)
  const MEGA_PORTS = (() => {
    const P = {}; "ABCDEFGHJKL".split("").forEach(l => { P[l] = new Array(8).fill(null); });
    "E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0".split(" ").forEach((s, i) => { P[s[0]][+s[1]] = "D" + i; });
    for (let i = 0; i < 8; i++) { P.F[i] = "A" + i; P.K[i] = "A" + (8 + i); }
    return P;
  })();

  // The chips, from avr8js's parts. The ATmega328P is the library's own; the ATmega2560 is set up here (its
  // interrupt vectors are two words each: vector n is at 2n).
  function chipOf(kind, A, board) {
    if (kind === "m328") {
      return { flash: 0x8000, sram: 8192, map: board.ports, ports: { B: A.portBConfig, C: A.portCConfig, D: A.portDConfig },
        timers: [A.timer0Config, A.timer1Config, A.timer2Config], usarts: [A.usart0Config], adc: A.adcConfig, twi: A.twiConfig, spi: A.spiConfig,
        eeprom: A.eepromConfig, wdt: A.watchdogConfig };
    }
    const v = n => n * 2, SE = A.ADCMuxInputType.SingleEnded, K = A.ADCMuxInputType.Constant, R = A.ADCReference;
    const ei = k => ({ EICR: k < 4 ? 0x69 : 0x6a, EIMSK: 0x3d, EIFR: 0x3c, index: k, iscOffset: (k & 3) * 2, interrupt: v(1 + k) });
    const pc = (i, mask, offset) => ({ PCIE: i, PCICR: 0x68, PCIFR: 0x3b, PCMSK: 0x6b + i, pinChangeInterrupt: v(9 + i), mask, offset });
    const port = (PIN, more) => Object.assign({ PIN, DDR: PIN + 1, PORT: PIN + 2, externalInterrupts: [] }, more);
    const P = { A: port(0x20), B: port(0x23, { pinChange: pc(0, 0xff, 0) }), C: port(0x26), D: port(0x29, { externalInterrupts: [ei(0), ei(1), ei(2), ei(3)] }),
      E: port(0x2c, { externalInterrupts: [null, null, null, null, ei(4), ei(5), ei(6), ei(7)], pinChange: pc(1, 0x01, 0) }), F: port(0x2f), G: port(0x32), H: port(0x100),
      J: port(0x103, { pinChange: pc(1, 0x7f, 1) }), K: port(0x106, { pinChange: pc(2, 0xff, 0) }), L: port(0x109) };
    const t8 = (base, vec, a, b, clk) => Object.assign({}, base, { compAInterrupt: v(vec), compBInterrupt: v(vec + 1), ovfInterrupt: v(vec + 2), compPortA: a[0].PORT, compPinA: a[1], compPortB: b[0].PORT, compPinB: b[1],
      externalClockPort: clk ? clk[0].PORT : 0, externalClockPin: clk ? clk[1] : 0 });
    const t16 = (base, tifr, timsk, vec, a, b, c, clk) => Object.assign({}, A.timer1Config, { captureInterrupt: v(vec), compAInterrupt: v(vec + 1), compBInterrupt: v(vec + 2), compCInterrupt: v(vec + 3), ovfInterrupt: v(vec + 4),
      TIFR: tifr, TIMSK: timsk, TCCRA: base, TCCRB: base + 1, TCCRC: base + 2, TCNT: base + 4, ICR: base + 6, OCRA: base + 8, OCRB: base + 10, OCRC: base + 12, OCFC: 8, OCIEC: 8,
      compPortA: a[0].PORT, compPinA: a[1], compPortB: b[0].PORT, compPinB: b[1], compPortC: c[0].PORT, compPinC: c[1], externalClockPort: clk[0].PORT, externalClockPin: clk[1] });
    const usart = (b, vec) => ({ rxCompleteInterrupt: v(vec), dataRegisterEmptyInterrupt: v(vec + 1), txCompleteInterrupt: v(vec + 2), UCSRA: b, UCSRB: b + 1, UCSRC: b + 2, UBRRL: b + 4, UBRRH: b + 5, UDR: b + 6 });
    if (kind === "m32u4") {
      // ATmega32U4 (Leonardo, Micro): ports B to F, timers 0, 1 and 3 (avr8js) and the 10-bit timer 4 (timer4 below),
      // USART1, the converter's channels by the board's A numbers (A0 is ADC7 …; MUX5 is bit 5 of ADCSRB), the USB port
      const Q = { B: port(0x23, { pinChange: pc(0, 0xff, 0) }), C: port(0x26), D: port(0x29, { externalInterrupts: [ei(0), ei(1), ei(2), ei(3)] }),
        E: port(0x2c, { externalInterrupts: [null, null, null, null, null, null, Object.assign(ei(6), { interrupt: v(7) })] }), F: port(0x2f) };
      const map = { B: ["SS", "SCK", "MOSI", "MISO", "D8", "D9", "D10", "D11"], C: [null, null, null, null, null, null, "D5", "D13"], D: ["D3", "D2", "D0", "D1", "D4", null, "D12", "D6"],
        E: [null, null, null, null, null, null, "D7", null], F: ["A5", "A4", null, null, "A3", "A2", "A1", "A0"] };
      const m4 = { 0x1e: { type: K, voltage: 1.1 }, 0x1f: { type: K, voltage: 0 } };
      [[7, 0], [6, 1], [5, 2], [4, 3], [1, 4], [0, 5], [0x20, 6], [0x22, 7], [0x23, 8], [0x24, 9], [0x25, 10], [0x21, 11]].forEach(([mx, a]) => { m4[mx] = { type: SE, channel: a }; });
      return { flash: 0x8000, sram: 8192, map, ports: Q, mux5: 0x20, usb: { gen: v(10), com: v(11) }, timer4: { ovf: v(41), A: [Q.C, 7], B: [Q.B, 6], D: [Q.D, 7] },
        timers: [t8(A.timer0Config, 21, [Q.B, 7], [Q.D, 0], [Q.D, 7]), t16(0x80, 0x36, 0x6f, 16, [Q.B, 5], [Q.B, 6], [Q.B, 7], [Q.D, 6]), t16(0x90, 0x38, 0x71, 31, [Q.C, 6], [{ PORT: 0 }, 0], [{ PORT: 0 }, 0], [Q.E, 6])],
        usarts: [null, usart(0xc8, 25)],
        adc: Object.assign({}, A.adcConfig, { adcInterrupt: v(29), numChannels: 12, muxInputMask: 0x3f, muxChannels: m4, adcReferences: [R.AREF, R.AVCC, R.Reserved === undefined ? R.AVCC : R.Reserved, R.Internal2V56] }),
        twi: Object.assign({}, A.twiConfig, { twiInterrupt: v(36) }), spi: Object.assign({}, A.spiConfig, { spiInterrupt: v(24) }),
        eeprom: Object.assign({}, A.eepromConfig, { eepromReadyInterrupt: v(30) }), wdt: Object.assign({}, A.watchdogConfig, { watchdogInterrupt: v(12) }) };
    }
    const mux = { 0x1e: { type: K, voltage: 1.1 }, 0x1f: { type: K, voltage: 0 } };
    for (let i = 0; i < 8; i++) { mux[i] = { type: SE, channel: i }; mux[0x20 + i] = { type: SE, channel: 8 + i }; }
    return { flash: 0x40000, sram: 8192 + 0x100, map: MEGA_PORTS, ports: P,
      timers: [t8(A.timer0Config, 21, [P.B, 7], [P.G, 5], [P.D, 7]), t16(0x80, 0x36, 0x6f, 16, [P.B, 5], [P.B, 6], [P.B, 7], [P.D, 6]), t8(A.timer2Config, 13, [P.B, 4], [P.H, 6], null),
        t16(0x90, 0x38, 0x71, 31, [P.E, 3], [P.E, 4], [P.E, 5], [P.E, 6]), t16(0xa0, 0x39, 0x72, 41, [P.H, 3], [P.H, 4], [P.H, 5], [P.H, 7]), t16(0x120, 0x3a, 0x73, 46, [P.L, 3], [P.L, 4], [P.L, 5], [P.L, 2])],
      usarts: [usart(0xc0, 25), usart(0xc8, 36), usart(0xd0, 51), usart(0x130, 54)],
      adc: Object.assign({}, A.adcConfig, { adcInterrupt: v(29), numChannels: 16, muxInputMask: 0x3f, muxChannels: mux, adcReferences: [R.AREF, R.AVCC, R.Internal1V1, R.Internal2V56] }),
      twi: Object.assign({}, A.twiConfig, { twiInterrupt: v(39) }), spi: Object.assign({}, A.spiConfig, { spiInterrupt: v(24) }),
      eeprom: Object.assign({}, A.eepromConfig, { eepromReadyInterrupt: v(30) }), wdt: Object.assign({}, A.watchdogConfig, { watchdogInterrupt: v(12) }) };
  }

  function compile(e, board) {
    const A = root.AVR8js, kind = KIND[board.id], errors = [];
    const fail = msg => errors.push({ line: 0, col: 0, msg });
    let image = null;
    if (!A) fail("the AVR emulator (avr8js.js) is not loaded");
    else if (!kind) fail(`the ${board.name} has no exact mode: it runs the sketch itself`);
    else if (!e.hex) fail("the board is set to run its built program, and there is none yet: build the sketch in the Code tab");
    else {
      image = parseHex(e.hex, kind === "m2560" ? 0x40000 : 0x8000);
      if (!image.size) fail("the built program is empty: build the sketch again in the Code tab");
    }
    const sym = e.sym || {};
    // (debug: the program came with the debugger's map of it, mcu-build.js debugInfo: breakpoints, steps, variables)
    const dbg = e.dbg && e.dbg.lines && e.dbg.lines.length ? e.dbg : null;
    return { ok: !errors.length, errors, warnings: [], debug: !!dbg, exact: true, start: host => start(A, chipOf(kind, A, board), board, image, sym, host, dbg) };
  }

  function start(A, chip, board, image, sym, host, dbg) {
    const F = board.fcpu || 16e6, steady = !!host.steady;
    const prog = new Uint16Array(chip.flash / 2); new Uint8Array(prog.buffer).set(image.bytes);
    const words = (image.size + 1) >> 1;
    const cpu = new A.CPU(prog, chip.sram), data = cpu.data, step1 = A.avrInstruction;
    const clock = new A.AVRClock(cpu, F);
    const SMCR = 0x53, MCUSR = 0x54, EIMSK = 0x3d, PCICR = 0x68, ADCSRA = chip.adc.ADCSRA;
    const now = () => cpu.cycles / F;
    const cyc = s => Math.max(1, Math.round(s * F));

    // ---- the pins ----
    // st: what the circuit has from the pin (avr8js PinState: 0 low, 1 high, 2 input, 3 input with the pull-up)
    const pins = [], byKey = new Map(), byPort = new Map();
    let dirty = false, halt = false, act = false, hotTo = -1, lastWrite = -1, freshAt = 0, guard = false;
    // A read of a port's pins must see the circuit as it is at that moment, and the program runs ahead of the
    // circuit. So a read that comes later than LIM after the pins were last taken from the circuit stops the
    // instruction (STALE is thrown through the emulator, which has changed nothing yet): the circuit is brought to
    // this time, the pins are taken again and the instruction runs once more. LIM is short while the program
    // watches the circuit (it read soon after it wrote a pin, or saw a pin change: a 1-Wire slot, a sensor's pulse
    // train) and longer while it only polls.
    const HOT = 150e-6, STALE = { stale: true }, LIM_HOT = Math.max(8, Math.round(2e-6 * F)), LIM_COOL = Math.round(20e-6 * F), HOT_C = Math.round(HOT * F);
    const FAST_Q = 10e-6;      // the slice while a pin's interrupt is on: an edge is taken within this
    Object.keys(chip.ports).forEach(l => {
      const cfg = chip.ports[l], port = new A.AVRIOPort(cpu, cfg), keys = chip.map[l] || [];
      keys.forEach((key, bit) => { if (key && board.pins.some(q => q.key === key)) { const p = { port, bit, key, st: 2, in: 0, bus: "" }; pins.push(p); byKey.set(key, p); byPort.set(cfg.PORT * 8 + bit, p); } });
      port.addListener(() => { dirty = true; });
      let last = -1;
      cpu.readHooks[cfg.PIN] = addr => {
        const t = cpu.cycles;
        if (lastWrite >= 0 && t - lastWrite < HOT_C && hotTo < lastWrite + HOT_C) hotTo = lastWrite + HOT_C;
        if (guard && t - freshAt > (t < hotTo ? LIM_HOT : LIM_COOL)) throw STALE;
        const val = data[addr], seen = val & ~data[cfg.DDR];
        if (seen !== last) { if (last >= 0) hotTo = t + HOT_C; last = seen; }
        return val;
      };
    });
    function put(p, s) {
      if (p.st === s) return;
      p.st = s; act = true;
      if (s < 2) host.write(p.key, s); else host.mode(p.key, s === 3 ? 2 : 0);
    }
    const keyOf = n => (n === undefined ? null : board.pinOf(n));
    const role = (n, what) => { const p = byKey.get(keyOf(n)); if (p) p.bus = what; return p || null; };
    const C = board.consts, sda = role(C.SDA, "sda"), scl = role(C.SCL, "scl"), sck = role(C.SCK, "sck"), mosi = role(C.MOSI, "mosi"), miso = byKey.get(keyOf(C.MISO)) || null;
    const twiOn = () => (data[chip.twi.TWCR] & 4) !== 0, spiOn = () => (data[chip.spi.SPCR] & 0x50) === 0x50;
    // the ports' pins to the circuit. The I2C lines belong to the bus while it is on; the SPI clock stands at its
    // idle level, the data line where the last byte left it
    const wire = { sck: null, mosi: null }; let spiPend = null;   // a byte of the SPI port played edge by edge (see the port below)
    function sync() {
      dirty = false;
      const tw = twiOn(), sp = spiOn();
      for (const p of pins) {
        let s = p.port.pinState(p.bit);
        if (p.bus) {
          if (tw && (p === sda || p === scl)) continue;
          if (sp && p === sck && s < 2) s = wire.sck !== null ? wire.sck : (data[chip.spi.SPCR] >> 3) & 1;
          else if (sp && p === mosi && s < 2) { if (wire.mosi !== null) s = wire.mosi; else if (p.st < 2) continue; }
        }
        put(p, s);
      }
    }
    function inputs() {
      freshAt = cpu.cycles;
      for (const p of pins) {
        if (p.st < 2) continue;
        const lv = host.read(p.key, true);
        if (lv !== p.in) { p.in = lv; p.port.setPin(p.bit, !!lv); }
      }
    }

    // ---- timers, the watchdog, the EEPROM ----
    chip.timers.forEach(c => {
      const tm = new A.AVRTimer(cpu, c), upd = tm.updateCompPin.bind(tm);
      // Fast PWM: the chip changes the pin one timer clock after the counter meets the compare value (so the pin is
      // high for OCR + 1 counts, analogWrite(128) on pins 5 and 6 gives 129/256); avr8js changes it at the meeting.
      // A compare value at the top never shows: the change at the bottom comes with it and wins.
      tm.updateCompPin = (comp, name, bottom) => {
        if (bottom || tm.timerMode !== 3 || comp < 2 || !tm.divider) return upd(comp, name, bottom);
        if (tm["ocr" + name] >= tm.TOP) return undefined;
        cpu.addClockEvent(() => { if (tm.timerMode === 3) upd(comp, name, false); }, tm.divider);
        return undefined;
      };
    });
    const wdt = new A.AVRWatchdog(cpu, chip.wdt, clock);
    new A.AVREEPROM(cpu, host.store("avrEeprom", () => new A.EEPROMMemoryBackend(board.eeprom || 1024)), chip.eeprom);
    const boot = host.store("avrBoot", () => ({ cause: 1 }));
    data[MCUSR] = boot.cause; boot.cause = 1;
    const reset0 = cpu.reset.bind(cpu);
    cpu.reset = () => { reset0(); if (cpu.cycles > 0) { boot.cause = 8; run.reset = "wdt"; } };

    // ---- the converter: the circuit comes to the time the conversion starts, then the pin is sampled ----
    const adc = new A.AVRADC(cpu, chip.adc), adcKey = new Map(board.pins.filter(p => p.adc !== undefined).map(p => [p.adc, p.key]));
    let adcWait = null;
    function sample(input) {
      const T = A.ADCMuxInputType, R = A.ADCReference, ch = k => (adcKey.has(k) ? host.volts(adcKey.get(k)) : 0);
      const v = input.type === T.SingleEnded ? ch(input.channel) : input.type === T.Constant ? input.voltage : input.type === T.Differential ? input.gain * (ch(input.positiveChannel) - ch(input.negativeChannel)) : 0.314;
      const rt = adc.referenceVoltageType, ref = rt === R.AVCC ? host.vcc() : rt === R.AREF ? host.aref() : rt === R.Internal2V56 ? 2.56 : 1.1;
      return ref > 0 ? Math.min(1023, Math.max(0, Math.floor(v / ref * 1024))) : 1023;
    }
    // (free-running: with ADATE set and no other trigger source chosen, the end of a conversion starts the next)
    const adcDone = val => { adc.completeADCRead(val); const v = data[ADCSRA]; if ((v & 0xa0) === 0xa0 && !(data[chip.adc.ADCSRB] & 7)) cpu.writeHooks[ADCSRA](v | 0x40, v, ADCSRA, 0xff); };
    const convert = input => { const val = sample(input); cpu.addClockEvent(() => adcDone(val), adc.sampleCycles); };
    adc.onADCRead = input => { if (steady) convert(input); else { adcWait = input; halt = true; } };

    // ---- the serial ports ----
    const utf8 = typeof TextDecoder !== "undefined", enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    // a byte the program sent, for the monitor: bytes that follow each other closely make one entry
    const sent = (po, dec, b, gap) => {
      po.raw.push(b);
      const s = dec ? dec.decode(Uint8Array.of(b), { stream: true }) : String.fromCharCode(b);
      if (!s) return;
      const t = now(), last = po.out[po.out.length - 1];
      if (last && t - po.lastT < gap && last.s.length < 2048) last.s += s; else po.out.push({ t, s });
      po.lastT = t;
    };
    const ports = chip.usarts.map(cfg => {
      if (!cfg) return usbPort();   // Serial on a chip with its own USB (ATmega32U4)
      const u = new A.AVRUSART(cpu, cfg, F), dec = utf8 ? new TextDecoder("utf-8") : null, po = { out: [], raw: [], u, rx: [], lastT: -1 };
      Object.defineProperty(po, "frame", { get() { return { bits: u.bitsPerChar, par: u.parityEnabled ? (u.parityOdd ? 2 : 1) : 0, stop: u.stopBits }; } });
      Object.defineProperty(po, "baud", { get() {
        if (!u.txEnable && !u.rxEnable) return 0;
        const b = u.baudRate, near = BAUDS.reduce((a, x) => (Math.abs(x - b) < Math.abs(a - b) ? x : a), BAUDS[0]);
        return Math.abs(near - b) <= 0.025 * near ? near : Math.round(b);
      } });
      u.onByteTransmit = b => sent(po, dec, b, 25 / (u.baudRate || 9600));
      const pump = () => { while (po.rx.length && u.rxEnable && !u.rxBusy) u.writeByte(po.rx.shift()); if (!u.rxEnable) po.rx.length = 0; };
      u.onRxComplete = pump; po.pump = pump;
      return po;
    });

    // ---- the USB port of an ATmega32U4, with a computer on its other end ----
    // The chip's USB device controller as the Arduino core uses it (USBCore.cpp, CDC.cpp): the control endpoint and
    // the endpoints' FIFOs. The computer resets the bus 2 ms after the board attaches, gives it an address, picks
    // its configuration and opens the serial port (DTR and RTS on), a request every millisecond; from then on it
    // takes what the sketch prints at once and hands over what is typed. The descriptors are not asked for.
    function usbPort() {
      const U = chip.usb, dec = utf8 ? new TextDecoder("utf-8") : null, po = { out: [], raw: [], u: null, usb: true, rx: [], lastT: -1, open: false };
      Object.defineProperty(po, "baud", { get() { return po.open ? 9600 : 0; } });
      const UHWCON = 0xd7, USBCON = 0xd8, USBSTA = 0xd9, UDCON = 0xe0, UDINT = 0xe1, UDIEN = 0xe2, UDFNUML = 0xe4, UDFNUMH = 0xe5, UEINTX = 0xe8, UENUM = 0xe9, UECONX = 0xeb, UECFG0X = 0xec, UECFG1X = 0xed,
        UESTA0X = 0xee, UEIENX = 0xf0, UEDATX = 0xf1, UEBCLX = 0xf2, UEINT = 0xf4, PLLCSR = 0x49;
      const TXINI = 1, RXOUTI = 4, RXSTPI = 8, RWAL = 0x20, FIFOCON = 0x80;
      const eps = []; for (let i = 0; i < 7; i++) eps.push({ conx: 0, cfg0: 0, cfg1: 0, intx: 0, ienx: 0, fifo: [], rd: 0 });
      const GEN = { address: U.gen, flagRegister: UDINT, flagMask: 0, enableRegister: UDIEN, enableMask: 0xff, constant: true };
      const COM = { address: U.com, flagRegister: UEINT, flagMask: 0, enableRegister: UEIENX, enableMask: 0xff, constant: true };
      let cur = 0, udint = 0, udien = 0, udcon = 1, usbcon = 0x20, frame = 0, host = false, todo = [];
      const size = e => 8 << ((e.cfg1 >> 4) & 7), isIn = e => (e.cfg0 & 1) !== 0, type = e => e.cfg0 >> 6, on = e => (e.conx & 1) !== 0 && (e.cfg1 & 2) !== 0;
      // the two interrupts stand while a flag that is let through is up (the program takes the flags down itself)
      function irq() {
        let m = 0; eps.forEach((e, i) => { if (e.intx & e.ienx) m |= 1 << i; });
        data[UEINT] = m; data[UDINT] = udint;
        if (udint & udien) cpu.queueInterrupt(GEN); else cpu.clearInterrupt(GEN, false);
        if (m) cpu.queueInterrupt(COM); else cpu.clearInterrupt(COM, false);
      }
      const rxEp = () => eps.find((e, i) => i && on(e) && !isIn(e) && type(e) === 2), txEp = () => eps.find((e, i) => i && on(e) && isIn(e) && type(e) === 2);
      // what was typed, into the receiving endpoint's bank when it is free
      function feed() {
        const e = rxEp(); if (!e || !po.open || (e.intx & FIFOCON) || !po.rx.length) return;
        e.fifo = po.rx.splice(0, size(e)); e.rd = 0; e.intx |= RXOUTI | RWAL | FIFOCON; irq();
      }
      po.pump = feed;
      // the computer's side: a request to the control endpoint (8 bytes); the next one when this one was taken
      function setup() {
        if (!todo.length) return;
        const e = eps[0];
        if (on(e) && !(e.intx & RXSTPI)) {
          const q = todo.shift();
          if (q === "open") { po.open = true; feed(); } else { e.fifo = q.slice(); e.rd = 0; e.intx |= RXSTPI; irq(); }
        }
        if (todo.length) later(setup, 1e-3);
      }
      function sof() {
        if (!host) return;
        if (asleep <= 0) { udint |= 4; frame = (frame + 1) & 0x7ff; irq(); feed(); }
        later(sof, 1e-3);
      }
      function attach() {
        if (host || !(usbcon & 0x80) || (usbcon & 0x20) || (udcon & 1)) return;
        host = true;
        later(() => {
          udint |= 8; irq();   // the end of the bus reset
          todo = [[0x00, 0x05, 1, 0, 0, 0, 0, 0], [0x00, 0x09, 1, 0, 0, 0, 0, 0], [0x21, 0x22, 3, 0, 0, 0, 0, 0], "open"];
          later(setup, 1e-3); later(sof, 1e-3);
        }, 2e-3);
      }
      const reg = (addr, rd, wr) => { if (rd) cpu.readHooks[addr] = rd; cpu.writeHooks[addr] = v => { wr(v); return true; }; };
      reg(PLLCSR, null, v => { data[PLLCSR] = (v & 0x12) | (v & 2 ? 1 : 0); });
      reg(UHWCON, null, v => { data[UHWCON] = v; });
      reg(USBCON, () => usbcon, v => { usbcon = v; data[USBCON] = v; attach(); });
      reg(USBSTA, () => 3, () => {});
      reg(UDCON, () => udcon, v => { udcon = v & 0x0d; data[UDCON] = udcon; attach(); });
      reg(UDINT, () => udint, v => { udint &= v; irq(); });
      reg(UDIEN, () => udien, v => { udien = v; data[UDIEN] = v; irq(); });
      reg(UDFNUML, () => frame & 255, () => {}); reg(UDFNUMH, () => frame >> 8, () => {});
      reg(UENUM, () => cur, v => { cur = v & 7; if (cur > 6) cur = 6; });
      reg(UECONX, () => eps[cur].conx, v => { eps[cur].conx = v & 1; });
      reg(UECFG0X, () => eps[cur].cfg0, v => { eps[cur].cfg0 = v; });
      reg(UECFG1X, () => eps[cur].cfg1, v => {
        const e = eps[cur]; e.cfg1 = v; e.fifo = []; e.rd = 0;
        // memory given to the endpoint: a sending one (and the control one) starts with its bank free
        e.intx = !(v & 2) ? 0 : cur === 0 ? TXINI : isIn(e) ? TXINI | RWAL | FIFOCON : 0;
        irq();
      });
      reg(UESTA0X, () => (eps[cur].cfg1 & 2 ? 0x80 : 0), () => {});
      reg(UEIENX, () => eps[cur].ienx, v => { eps[cur].ienx = v; irq(); });
      reg(UEBCLX, () => { const e = eps[cur]; return isIn(e) && cur ? e.fifo.length : Math.max(0, e.fifo.length - e.rd); }, () => {});
      reg(UEDATX, () => {
        const e = eps[cur], v = e.rd < e.fifo.length ? e.fifo[e.rd++] : 0;
        if (cur && e.rd >= e.fifo.length) e.intx &= ~RWAL;
        return v;
      }, v => { const e = eps[cur]; if (e.fifo.length < size(e)) e.fifo.push(v & 255); if (cur && e.fifo.length >= size(e)) e.intx &= ~RWAL; });
      // a flag is taken down by writing 0 to it
      reg(UEINTX, () => eps[cur].intx, v => {
        const e = eps[cur], down = e.intx & ~v & ~RWAL;
        e.intx &= v | RWAL;
        if (cur === 0) {
          // the request was read, or the answer (the empty packet that ends a request) is handed over: the computer takes it at once
          if (down & (RXSTPI | TXINI)) { e.fifo = []; e.rd = 0; e.intx |= TXINI; }
        } else if (isIn(e)) {
          // the bank is sent: the computer has it, the bank is free again
          if (down & FIFOCON) { if (e === txEp() && po.open) for (const b of e.fifo) sent(po, dec, b, 2e-3); e.fifo = []; e.intx |= TXINI | RWAL | FIFOCON; }
          else if (down & TXINI) e.intx |= TXINI;
        } else if (down & FIFOCON) { e.fifo = []; e.rd = 0; e.intx &= ~(RXOUTI | RWAL); feed(); }
        irq();
      });
      data[UDCON] = 1; data[USBCON] = 0x20;
      return po;
    }

    // ---- timer 4 of the ATmega32U4: its PWM outputs (pins 6 and 13 of a Leonardo, OC4B) and its overflow ----
    // The 10-bit counter is not stepped: each period is laid out when it starts (the compare values are taken
    // then, as the chip takes them at the bottom), and the pins change at their moments. Clocked from the system
    // clock; the PLL as its clock, the dead times and the fault input are left out.
    let pwm4 = null;
    if (chip.timer4) {
      const T = chip.timer4, TA = 0xc0, TB = 0xc1, TC = 0xc2, TD = 0xc3, CNT = 0xbe, TH = 0xbf, TIMSK = 0x72, TIFR = 0x39, OCR = { A: 0xcf, B: 0xd0, C: 0xd1, D: 0xd2 };
      const ocr = { A: 0, B: 0, C: 0xff, D: 0 }, OVF = { address: T.ovf, flagRegister: TIFR, flagMask: 4, enableRegister: TIMSK, enableMask: 4 };
      const chs = [["A", () => (data[TA] >> 6) & 3, () => data[TA] & 2], ["B", () => (data[TA] >> 4) & 3, () => data[TA] & 1], ["D", () => (data[TC] >> 2) & 3, () => data[TC] & 1]]
        .map(([n, com, en]) => ({ n, com, en, port: cpu.gpioByPort[T[n][0].PORT], bit: T[n][1], key: (byPort.get(T[n][0].PORT * 8 + T[n][1]) || {}).key, on: false }));
      let gen = 0, t0 = 0, per = 0, presc = 0, going = false;
      const lay = () => { const cs = data[TB] & 15, top = Math.max(1, ocr.C), pcm = (data[TD] & 3) === 1; return { cs, top, pcm, presc: cs ? 1 << (cs - 1) : 0, counts: pcm ? 2 * top : top + 1 }; };
      const set = (c, hi) => c.port.timerOverridePin(c.bit, hi ? 2 : 3);
      // a channel's share of the period at the high level, and where it falls and rises (in counts from the bottom)
      function plan(c, L) {
        const com = c.com(); if (!c.en() || com < 2) return null;
        const o = Math.min(ocr[c.n], L.top);
        let duty, fall, rise;
        if (L.pcm) { duty = o / L.top; fall = o; rise = L.counts - o; } else { duty = o >= L.top ? 1 : (o + 1) / L.counts; fall = o + 1; rise = L.counts; }
        return { duty: com === 3 ? 1 - duty : duty, fall, rise, inv: com === 3, flat: duty <= 0 || duty >= 1 };
      }
      function cycle(g) {
        if (g !== gen) return;
        const L = lay(); if (!L.cs) { going = false; return; }
        t0 = cpu.cycles; presc = L.presc; per = L.counts * L.presc;
        cpu.setInterruptFlag(OVF);
        for (const c of chs) {
          const q = plan(c, L);
          if (!q) { if (c.on) { c.on = false; c.port.timerOverridePin(c.bit, 0); } continue; }
          c.on = true;
          if (q.flat) { set(c, q.duty >= 1); continue; }
          set(c, !q.inv);
          cpu.addClockEvent(() => { if (g === gen && c.on) set(c, q.inv); }, q.fall * L.presc);
          if (q.rise < L.counts) cpu.addClockEvent(() => { if (g === gen && c.on) set(c, !q.inv); }, q.rise * L.presc);
        }
        cpu.addClockEvent(() => cycle(g), per);
      }
      const kick = () => { const L = lay(); if (!L.cs) { gen++; going = false; return; } if (!going || L.presc !== presc || L.counts * L.presc !== per) { gen++; going = true; cycle(gen); } };
      const off = () => { for (const c of chs) if (c.on && (!c.en() || c.com() < 2)) { c.on = false; c.port.timerOverridePin(c.bit, 0); } };
      [TA, TB, TC, TD, 0xc4].forEach(a => { cpu.writeHooks[a] = v => { data[a] = v; off(); kick(); return true; }; });
      Object.keys(OCR).forEach(n => { cpu.writeHooks[OCR[n]] = v => { data[OCR[n]] = v; ocr[n] = ((data[TH] & 3) << 8) | v; if (n === "C") kick(); return true; }; });
      cpu.readHooks[CNT] = () => { if (!going || !presc) return data[CNT]; const L = lay(); let k = Math.floor((cpu.cycles - t0) / presc) % L.counts; if (L.pcm && k > L.top) k = L.counts - k; data[TH] = (k >> 8) & 3; return k & 255; };
      cpu.writeHooks[TIFR] = v => { cpu.clearInterruptByFlag(OVF, v); return true; };
      cpu.writeHooks[TIMSK] = v => { data[TIMSK] = v; cpu.updateInterruptEnable(OVF, v); return true; };
      data[OCR.C] = 0xff;
      // the operating point: each output as its average
      pwm4 = () => { const L = lay(); if (!L.cs) return; for (const c of chs) { const q = plan(c, L); if (q && c.key && c.port.pinState(c.bit) < 2) host.pwm(c.key, F / (L.counts * L.presc), q.duty); } };
    }
    // the converter's sixth channel bit where the chip keeps it elsewhere than avr8js looks (ATmega32U4: bit 5 of ADCSRB)
    if (chip.mux5) {
      const ADCSRB = chip.adc.ADCSRB, h = cpu.writeHooks[ADCSRA];
      cpu.writeHooks[ADCSRA] = (v, o, a, m) => { const b = data[ADCSRB]; data[ADCSRB] = (b & ~8) | (b & chip.mux5 ? 8 : 0); try { return h(v, o, a, m); } finally { data[ADCSRB] = b; } };
    }

    // ---- the hardware I2C and SPI ports: their bytes on the pins, as a transfer ----
    let bt = 0, inBurst = false;
    function burst(fn) {
      bt = now(); inBurst = true; host.burst(true);
      try { return fn(); } finally { host.burst(false); inBurst = false; act = true; }
    }
    const wait = dt => { bt += dt; };
    const od = (p, low) => put(p, low ? 0 : 3);
    const later = (fn, s) => cpu.addClockEvent(fn, cyc(s));
    if (sda && scl) {
      const twi = new A.AVRTWI(cpu, chip.twi, F);
      let used = false;
      const q = () => 0.25 / Math.max(1000, twi.sclFrequency);
      const bit = b => { od(sda, !b); wait(q()); od(scl, false); wait(2 * q()); od(scl, true); wait(q()); };
      const rbit = () => { od(sda, false); wait(q()); od(scl, false); wait(q()); const lv = host.read(sda.key); wait(q()); od(scl, true); wait(q()); return lv; };
      const byte = b => { for (let i = 7; i >= 0; i--) bit((b >> i) & 1); return rbit() === 0; };
      const claim = () => { if (!used) { used = true; if (host.use) { host.use(sda.key, "sda"); host.use(scl.key, "scl"); } } };
      twi.eventHandler = {
        start() { claim(); burst(() => { od(sda, false); od(scl, false); wait(q()); od(sda, true); wait(2 * q()); od(scl, true); wait(q()); }); later(() => twi.completeStart(), 4 * q()); },
        stop() { burst(() => { od(sda, true); wait(q()); od(scl, false); wait(q()); od(sda, false); wait(2 * q()); }); later(() => twi.completeStop(), 4 * q()); },
        connectToSlave(addr, write) { const ack = burst(() => byte((addr << 1) | (write ? 0 : 1))); later(() => twi.completeConnect(ack), 36 * q()); },
        writeByte(val) { const ack = burst(() => byte(val)); later(() => twi.completeWrite(ack), 36 * q()); },
        readByte(ack) { const val = burst(() => { let b = 0; for (let i = 0; i < 8; i++) b = (b << 1) | rbit(); bit(ack ? 0 : 1); return b; }); later(() => twi.completeRead(val), 36 * q()); }
      };
    }
    if (sck && mosi) {
      const spi = new A.AVRSPI(cpu, chip.spi, F), SPCR = chip.spi.SPCR, hook = cpu.writeHooks[SPCR];
      let used = false;
      // the port switched on or its clock's idle level changed: the clock pin goes there at once
      cpu.writeHooks[SPCR] = (val, old, addr, mask) => {
        const r = hook(val, old, addr, mask);
        if ((val & 0x50) === 0x50 && !used) { used = true; if (host.use) { host.use(sck.key, "sck"); if (miso) host.use(miso.key, "miso"); host.use(mosi.key, "mosi"); } }
        dirty = true;
        return r;
      };
      spi.onByte = val => {
        const mode = spi.spiMode, cpol = mode >> 1, cpha = mode & 1, lsb = spi.dataOrder === "lsbFirst", half = 0.5 / spi.spiFrequency;
        const drive = sck.port.pinState(sck.bit) < 2, dout = mosi.port.pinState(mosi.bit) < 2;
        // A logic chip on the clock or the data line (a 74HC595) takes the byte only from real edges: each half bit
        // is a moment of the chip's clock at which the pins change and the circuit is brought up to it; the master
        // reads its input at the sampling edge, with the circuit at that instant.
        if (!steady && host.logic && (host.logic(sck.key) || host.logic(mosi.key))) {
          const hc = Math.max(1, Math.round(half * F)); let r = 0;
          const lead = i => {
            const k = lsb ? i : 7 - i;
            if (cpha && drive) wire.sck = 1 - cpol;
            if (dout) wire.mosi = (val >> k) & 1;
            dirty = true;
            cpu.addClockEvent(() => {
              spiPend = () => {
                if (miso ? host.read(miso.key, true) : 1) r |= 1 << k;
                if (drive) wire.sck = cpha ? cpol : 1 - cpol;
                dirty = true;
                cpu.addClockEvent(() => {
                  if (!cpha && drive) { wire.sck = cpol; dirty = true; }
                  if (i < 7) lead(i + 1); else { wire.sck = null; spi.completeTransfer(r); }
                }, hc);
              };
              halt = true;
            }, hc);
          };
          lead(0);
          return;
        }
        const back = burst(() => {
          let r = 0;
          for (let i = 0; i < 8; i++) {
            const k = lsb ? i : 7 - i, b = (val >> k) & 1;
            if (cpha && drive) put(sck, 1 - cpol);
            if (dout) put(mosi, b);
            wait(half);
            if (drive) put(sck, cpha ? cpol : 1 - cpol);
            if (miso ? host.read(miso.key, true) : 1) r |= 1 << k;
            wait(half);
            if (!cpha && drive) put(sck, cpol);
          }
          return r;
        });
        cpu.addClockEvent(() => spi.completeTransfer(back), spi.transferCycles);
      };
    }

    // ---- sleep: the chip stands until an interrupt; in the deeper modes its timers' interrupts stand too ----
    let hasSleep = false; for (let i = 0; i < words; i++) if (prog[i] === 0x9588) { hasSleep = true; break; }
    let asleep = -1, sleepPc = 0, masked = null;
    function sleepIn(mode) {
      asleep = mode; sleepPc = cpu.pc;
      if (mode !== 0) {
        // power-down and standby stop every timer; power-save and ADC noise reduction leave timer 2 running
        masked = chip.timers.map((c, i) => (i === 2 && mode !== 2 && mode !== 6 ? null : [c.TIMSK, data[c.TIMSK]])).filter(Boolean);
        masked.forEach(m => cpu.writeData(m[0], 0));
      }
      if (host.power) host.power();
    }
    function sleepOut() {
      asleep = -1;
      if (masked) { masked.forEach(m => cpu.writeData(m[0], m[1])); masked = null; }
      if (host.power) host.power();
    }

    // ---- the average of a PWM pin, for the operating point: from its timer's registers ----
    function pwmSteady() {
      chip.timers.forEach(c => {
        const a = data[c.TCCRA], b = data[c.TCCRB], div = c.dividers[b & 7]; if (!div) return;
        const r16 = at => data[at] | (data[at + 1] << 8), rd = at => (c.bits === 16 ? r16(at) : data[at]);
        const wgm = c.bits === 16 ? ((b >> 1) & 12) | (a & 3) : ((b >> 1) & 4) | (a & 3);
        let top, fast, byA = false;
        if (c.bits === 8) { if (wgm === 1) { top = 255; fast = false; } else if (wgm === 3) { top = 255; fast = true; } else if (wgm === 5) { top = rd(c.OCRA); fast = false; byA = true; } else if (wgm === 7) { top = rd(c.OCRA); fast = true; byA = true; } else return; }
        else {
          const T = { 1: [255, 0], 2: [511, 0], 3: [1023, 0], 5: [255, 1], 6: [511, 1], 7: [1023, 1], 8: [-1, 0], 9: [-2, 0], 10: [-1, 0], 11: [-2, 0], 14: [-1, 1], 15: [-2, 1] }[wgm]; if (!T) return;
          top = T[0] === -1 ? rd(c.ICR) : T[0] === -2 ? rd(c.OCRA) : T[0]; fast = !!T[1]; byA = T[0] === -2;
        }
        if (!(top > 0)) return;
        const f = fast ? F / (div * (top + 1)) : F / (div * 2 * top);
        [[6, c.OCRA, c.compPortA, c.compPinA, true], [4, c.OCRB, c.compPortB, c.compPinB, false], [2, c.OCRC, c.compPortC, c.compPinC, false]].forEach(([sh, ocr, portAt, bit, isA]) => {
          const com = (a >> sh) & 3, p = ocr && portAt ? byPort.get(portAt * 8 + bit) : null;
          if (!p || com < 2 || (isA && byA) || p.port.pinState(p.bit) >= 2) return;
          let d = fast ? (rd(ocr) + 1) / (top + 1) : rd(ocr) / top;
          d = Math.min(1, Math.max(0, d)); if (com === 3) d = 1 - d;
          host.pwm(p.key, f, d);
        });
      });
    }

    // ---- the debugger ----
    // The compiler's map of the program (dbg) says at which instruction each line of the sketch starts. With the
    // debugger on, the program stops before such an instruction: at a breakpoint's line, or where a step ends.
    // How deep a call is, is read from the stack pointer (a called function's is lower).
    const D = dbg ? { on: false, bps: new Set(), mode: "run", line: 0, fn: null, sp: 0, entry: false, skip: -1, pl: 0, ppc: -1 } : null;
    const mark = D ? new Uint16Array(prog.length) : null;
    if (D) for (let k = 0; k + 1 < dbg.lines.length; k += 2) if (dbg.lines[k + 1] > 0 && (dbg.lines[k] >> 1) < mark.length) mark[dbg.lines[k] >> 1] = Math.min(65535, dbg.lines[k + 1]);
    const fnAt = at => { const f = dbg.funcs; let lo = 0, hi = f.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (at < f[m].a) hi = m - 1; else if (at >= f[m].e) lo = m + 1; else return f[m]; } return null; };
    // the sketch's line the instruction at a flash address belongs to (0: not the sketch's code)
    const lineAt = at => { const f = fnAt(at); if (!f) return 0; const L = dbg.lines; let lo = 0, hi = L.length / 2 - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m * 2] <= at) { k = m; lo = m + 1; } else hi = m - 1; } return k >= 0 && L[k * 2] >= f.a ? L[k * 2 + 1] : 0; };
    const spNow = () => data[93] | (data[94] << 8);
    function dbgHit(pc) {
      const d = D, line = mark[pc], f = fnAt(pc * 2), sp = spNow(), m = d.mode;
      // a breakpoint stops where its line is come to, not at the line's later instructions
      // (pl, ppc: the line begun last, and where)
      let stop = d.bps.has(line) && !(line === d.pl && f === fnAt(d.ppc * 2));
      if (m === "pause") stop = true;
      else if (m === "into") stop = stop || line !== d.line || f !== d.fn;
      else if (m === "over") stop = stop || sp > d.sp || (f === d.fn && line !== d.line && (d.entry || sp >= d.sp));
      else if (m === "out") stop = stop || sp > d.sp || (f === d.fn && f && pc * 2 === f.a && sp >= d.sp);
      d.pl = line; d.ppc = pc;
      if (!stop) return false;
      d.line = line; d.fn = f; d.sp = sp; d.entry = !!f && pc * 2 === f.a; d.mode = "run";
      run.halted = { line };
      return true;
    }
    // a variable's bytes read as its type says (mcu-build.js debugInfo, t): plain data for the Code tab
    const rd = (at, n) => { let x = 0; for (let k = n - 1; k >= 0; k--) x = x * 256 + (data[at + k] || 0); return x; };
    const f32 = new DataView(new ArrayBuffer(4));
    const textAt = (at, most) => { let o = ""; for (let k = 0; k < most && at + k < data.length; k++) { const ch = data[at + k]; if (!ch) break; o += String.fromCharCode(ch); } return o; };
    function valueOf(t, at, deep) {
      if (at < 0 || at >= data.length) return null;
      const k = t[0];
      if (k === "i") { const n = t[2]; if (n > 6) { let x = 0n; for (let j = n - 1; j >= 0; j--) x = x * 256n + BigInt(data[at + j] || 0); return String(t[3] ? x : BigInt.asIntN(n * 8, x)); } const x = rd(at, n); return t[3] ? x : x >= 2 ** (n * 8 - 1) ? x - 2 ** (n * 8) : x; }
      if (k === "c") { const x = data[at]; return x > 127 ? x - 256 : x; }
      if (k === "b") return data[at] !== 0;
      if (k === "f") { for (let j = 0; j < 4; j++) f32.setUint8(j, data[at + j] || 0); return f32.getFloat32(0, true); }
      if (k === "e") { const x = rd(at, t[2]), nm = t[3] && t[3][x]; return nm ? { x: `${nm} = ${x}` } : x; }
      if (k === "p") { const x = rd(at, 2); return t[2] && x >= 0x100 && x < data.length ? { s: textAt(x, 80) } : x; }
      if (k === "S") { const b = rd(at, 2), n = rd(at + 4, 2); return b >= 0x100 && b < data.length ? { s: textAt(b, Math.min(n, 80)) } : { s: "" }; }
      if (k === "a") {
        if (t[2][0] === "c") return { s: textAt(at, Math.min(t[1], 80)) };
        const size = sizeOf(t[2]), max = deep > 1 ? 8 : 64, a = []; if (!size) return { x: "array" };
        for (let j = 0; j < t[1] && j < max; j++) a.push(valueOf(t[2], at + j * size, deep + 1));
        return { a, n: t[1] };
      }
      if (k === "o") { const o = {}; t[3].forEach(([name, off, ft]) => { o[name] = deep > 3 ? null : valueOf(ft, at + off, deep + 1); }); return { o }; }
      return { x: t[1] };
    }
    const sizeOf = t => (t[0] === "i" || t[0] === "f" || t[0] === "e" ? t[2] : t[0] === "c" || t[0] === "b" ? 1 : t[0] === "p" ? 2 : t[0] === "S" ? 6 : t[0] === "a" ? t[1] * sizeOf(t[2]) : t[0] === "o" || t[0] === "x" ? t[2] : 0);
    const KIND_OF = { i: "i", c: "i", f: "f", b: "b", e: "i", p: "i", S: "s", a: "a", o: "o", x: "x" };
    const nameOf = t => (t[0] === "a" ? `${nameOf(t[2])}[${t[1]}]` : t[1]);
    const rowOf = (name, t, at) => { let v; try { v = valueOf(t, at, 0); } catch (e) { v = null; } const k = t[0] === "a" && t[2][0] === "c" ? "s" : t[0] === "p" && t[2] ? "s" : KIND_OF[t[0]]; return { name, type: nameOf(t), kind: k, of: t[0] === "a" ? KIND_OF[t[2][0]] + (sizeOf(t[2]) * 8 || "") : undefined, bits: sizeOf(t) * 8 || undefined, v }; };
    // the calls that led here, read from the stack: each return address that lies in a function of the sketch, right
    // after a call instruction (innermost first: { f, line of the call })
    const PCW = chip.flash > 0x20000 ? 3 : 2;
    function callers() {
      const out = [];
      for (let i = spNow() + 1; i + PCW <= data.length; i++) {
        let r = 0; for (let j = 0; j < PCW; j++) r = r * 256 + data[i + j];
        if (r < 2 || r >= words) continue;
        const g = fnAt(r * 2); if (!g) continue;
        const p1 = prog[r - 1], p2 = prog[r - 2];
        if (!((p1 & 0xf000) === 0xd000 || p1 === 0x9509 || p1 === 0x9519 || (p2 & 0xfe0e) === 0x940e)) continue;
        out.push({ f: g, line: lineAt(r * 2 - 2) }); i += PCW - 1;
      }
      return out;
    }
    function dbgState() {
      const at = cpu.pc * 2, cur = fnAt(at), h = run.halted, up = callers().reverse();
      let locals = null; const globals = dbg.globals.map(g => rowOf(g.n, g.t, g.at));
      // the variables of the function the program stands in, where the compiler keeps each one at this instruction:
      // a register, the function's frame on the stack (from Y), or a fixed place in memory
      if (cur) { const y = data[28] | (data[29] << 8); locals = cur.vars.filter(x => at >= x.lo && at < x.hi).map(x => rowOf(x.n, x.t, x.k === "y" ? y + x.at : x.at)); }
      const stack = up.map((u, k) => ({ fn: u.f.n, from: k ? up[k - 1].line : 0 }));
      if (cur) stack.push({ fn: cur.n, from: up.length ? up[up.length - 1].line : 0 });
      // (in a library's code, a delay(): the line of the sketch that called it)
      // (… or, when that was a jump and left no trace on the stack, the line begun last)
      const inner = up[up.length - 1], last = D.ppc >= 0 ? fnAt(D.ppc * 2) : null, fn = cur ? cur.n : inner ? inner.f.n : last ? last.n : entries > 0 ? "loop" : "setup";
      if (!cur && !inner && last) stack.push({ fn: last.n, from: 0 });
      return { line: h ? h.line : cur ? lineAt(at) || D.pl : inner ? inner.line : D.pl, at: !!h, stack, fn, locals, globals, t: now() };
    }

    const aLoop = sym.loop >= 0 ? sym.loop >> 1 : -1, aDelay = sym.delay >= 0 ? sym.delay >> 1 : -1;
    let entries = 0, slice = 0;
    const STEADY_MOST = 0.25;      // the most chip time a run for the operating point takes
    const run = {
      $: { get t() { return inBurst ? bt : cpu.cycles / F; }, slept: false, ser: { get baud() { return ports[0] ? ports[0].baud : 0; } } },
      exact: true, serial: ports[0] ? ports[0].out : [], warnings: [], error: null, line: 0, reset: "", alarm: Infinity, radio: false, halted: null, canDebug: !!D, watch: new Map(),
      get notes() { return []; },
      get loops() { return Math.max(0, entries - 1); },
      get setupDone() { return entries > 0; },
      get active() { return act; },
      get fast() { return (data[EIMSK] | data[PCICR]) !== 0; },
      get power() { return asleep < 0 ? null : { mode: SLEEP[asleep] || "idle", wdt: wdt.enabled, bod: true, adc: (data[ADCSRA] & 0x80) !== 0, timed: wdt.enabled || asleep === 0 }; },
      port: n => ports[n] || null,
      web: () => null, http() {}, webForget() {},
      // the debugger: the lines to stop at (switches it on); go on, to the next breakpoint or by a step; where the
      // program is and what its variables hold
      breakpoints(lines) { if (!D) return false; D.on = true; D.bps = new Set((lines || []).map(Number)); return true; },
      go(mode) {
        if (!D) return false; D.on = true;
        if (!run.halted) { const at = cpu.pc * 2; D.fn = fnAt(at); D.line = lineAt(at); D.sp = spNow(); D.entry = false; }
        D.mode = mode || "run"; D.skip = run.halted ? cpu.pc : -1; D.jump = true; run.halted = null; return true;
      },
      debugState: () => (D ? dbgState() : null),
      input(text, n) {
        const po = ports[n || 0]; if (!po) return false;
        const bytes = typeof text !== "string" ? text : enc ? enc.encode(String(text)) : Array.from(String(text), ch => ch.charCodeAt(0) & 255);
        for (const b of bytes) po.rx.push(b);
        po.pump();
        return asleep >= 0;
      },
      // the chip asleep: a pin's edge may wake it
      poll(t) {
        if (asleep < 0 || run.error || run.reset || run.halted) return false;
        const c = Math.floor(t * F); if (cpu.cycles < c) cpu.cycles = c;
        inputs();
        return cpu.interruptsEnabled && cpu.nextInterrupt >= 0;
      },
      step(t, q) {
        if (run.error || run.reset || run.halted) return Infinity;
        // (after a stop the circuit's time has gone on a little while it settled: the chip's clock joins it)
        if (D && D.jump) { D.jump = false; const c = Math.floor(t * F); if (cpu.cycles < c) cpu.cycles = c; }
        act = false;
        if (adcWait) { const i = adcWait; adcWait = null; convert(i); }
        halt = false;
        if (dirty) sync();
        inputs();
        if (spiPend) { const fn = spiPend; spiPend = null; fn(); if (dirty) sync(); }
        if (steady) return steadyRun();
        if (asleep >= 0) { const c = Math.floor(t * F); if (cpu.cycles < c) cpu.cycles = c; }
        // the slice: short while a pin's interrupt is on (the edge is taken at the next slice), else longer and
        // longer while the program changes no pin; a read of the pins stops it by itself (STALE)
        slice = run.fast ? Math.min(q, FAST_Q) : Math.min(5e-3, Math.max(q, slice * 2));
        const end = Math.max(cpu.cycles + 1, Math.floor((t + slice) * F));
        let wake = -1, c0 = cpu.cycles, pc0 = cpu.pc;
        guard = true;
        try {
        while (cpu.cycles < end) {
          if (asleep >= 0) {
            const ev = cpu.nextClockEvent, due = cpu.interruptsEnabled && cpu.nextInterrupt >= 0;
            if (!due && (!ev || ev.cycles > end)) { wake = ev ? ev.cycles / F : Infinity; break; }
            if (!due && ev.cycles > cpu.cycles) cpu.cycles = ev.cycles;
            cpu.tick();
            if (cpu.pc !== sleepPc) sleepOut();
          } else {
            const pc = cpu.pc;
            if (hasSleep && prog[pc] === 0x9588 && (data[SMCR] & 1)) { step1(cpu); sleepIn((data[SMCR] >> 1) & 7); continue; }
            if (D && mark[pc]) { if (!D.on) { D.pl = mark[pc]; D.ppc = pc; } else { if (pc !== D.skip && dbgHit(pc)) break; D.skip = -1; } }
            c0 = cpu.cycles; pc0 = pc;
            step1(cpu);
            if (pc === aLoop) entries++;
            if (dirty) lastWrite = cpu.cycles;
            cpu.tick();
          }
          if (dirty || halt || run.reset) break;
        }
        } catch (e) {
          if (e !== STALE) throw e;
          // the instruction is taken back: its cycle, and the pointer a load with pre-decrement has already moved
          cpu.cycles = c0; cpu.pc = pc0;
          const op = prog[pc0] & 0xfe0f, at = op === 0x900e ? 26 : op === 0x900a ? 28 : op === 0x9002 ? 30 : 0;
          if (at) cpu.dataView.setUint16(at, (cpu.dataView.getUint16(at, true) + 1) & 0xffff, true);
        }
        guard = false;
        if (cpu.pc >= words && !run.reset) { run.error = { line: 0, msg: "the program ran past its end (a call through a bad pointer, or the stack ran into the variables)" }; return Infinity; }
        if (run.reset) return Infinity;
        if (wake >= 0) return wake;
        return now();
      }
    };
    // the operating point: from reset until loop() first waits (delay) or has gone round once; the delays themselves
    // are passed over
    function steadyRun() {
      const most = STEADY_MOST * F + cpu.cycles;
      while (cpu.cycles < most) {
        if (asleep >= 0) { run.$.slept = true; break; }
        const pc = cpu.pc;
        if (pc === aLoop) { entries++; if (entries > 1) break; }
        else if (pc === aDelay) {
          if (entries > 0) { run.$.slept = true; break; }
          data[22] = data[23] = data[24] = data[25] = 0;
        }
        if (hasSleep && prog[pc] === 0x9588 && (data[SMCR] & 1)) { step1(cpu); sleepIn((data[SMCR] >> 1) & 7); continue; }
        step1(cpu); cpu.tick();
        if (dirty) { sync(); inputs(); }
        if (run.reset || cpu.pc >= words) break;
      }
      if (dirty) sync();
      pwmSteady(); if (pwm4) pwm4();
      return Infinity;
    }
    return run;
  }

  // what a board runs when nothing was chosen for it: the built program, unless Settings say the sketch
  // (params.exact: true or false is the choice made for this board in the Code tab)
  const wants = p => (p && typeof p.exact === "boolean" ? p.exact : !(root.CadSettings && root.CadSettings.get("mcuExact") === false));
  // boards (part ids) that run their sketch in the interpreter for now, whatever is chosen: the Code tab puts a
  // board here while it has breakpoints, or when the compiler could not be reached
  const hold = new Set();
  root.McuAvr = { can, key, compile, parseHex, KIND, wants, hold };
})(typeof window !== "undefined" ? window : globalThis);
