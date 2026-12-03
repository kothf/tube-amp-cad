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

  const KIND = { uno: "m328", nano: "m328", promini5: "m328", promini3: "m328", atmega328p: "m328", atmega328p8: "m328", mega: "m2560", leonardo: "m32u4", micro: "m32u4", attiny85: "t85", attiny85_1: "t85" };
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
    if (kind === "t85") {
      // ATtiny85: one port, its vectors one word each. Timer 0 is avr8js's, with the tiny's registers; timer 1, the
      // USI, the comparator (the core's serial port listens through it) are set up in start()
      const T = A.ADCMuxInputType, R = A.ADCReference, PB = { PIN: 0x36, DDR: 0x37, PORT: 0x38,
        externalInterrupts: [null, null, { EICR: 0x55, EIMSK: 0x5b, EIFR: 0x5a, index: 6, iscOffset: 0, interrupt: 1 }],
        pinChange: { PCIE: 5, PCICR: 0x5b, PCIFR: 0x5a, PCMSK: 0x35, pinChangeInterrupt: 2, mask: 0x3f, offset: 0 } };
      const mux = { 0: { type: T.SingleEnded, channel: 0 }, 1: { type: T.SingleEnded, channel: 1 }, 2: { type: T.SingleEnded, channel: 2 }, 3: { type: T.SingleEnded, channel: 3 },
        12: { type: T.Constant, voltage: 1.1 }, 13: { type: T.Constant, voltage: 0 }, 15: { type: T.Temperature } };
      return { tiny: true, flash: 0x2000, sram: 0x160, map: { B: ["D0", "D1", "D2", "D3", "D4", null, null, null] }, ports: { B: PB }, clock: { CLKPR: 0x46 },
        sleep: { at: 0x55, se: 0x20, sh: 3, mask: 3 }, irq: [[0x5b, 0x60]],
        timers: [Object.assign({}, A.timer0Config, { compAInterrupt: 10, compBInterrupt: 11, ovfInterrupt: 5, TIFR: 0x58, TIMSK: 0x59, TCCRA: 0x4a, TCCRB: 0x53, TCCRC: 0, TCNT: 0x52, OCRA: 0x49, OCRB: 0x48,
          TOV: 2, OCFA: 0x10, OCFB: 8, TOIE: 2, OCIEA: 0x10, OCIEB: 8, compPortA: 0x38, compPinA: 0, compPortB: 0x38, compPinB: 1, externalClockPort: 0x38, externalClockPin: 2 })],
        usarts: [],
        adc: Object.assign({}, A.adcConfig, { ADMUX: 0x27, ADCSRA: 0x26, ADCSRB: 0x23, ADCL: 0x24, ADCH: 0x25, DIDR0: 0x34, adcInterrupt: 8, numChannels: 4, muxInputMask: 0x0f, muxChannels: mux,
          adcReferences: [R.AVCC, R.AREF, R.Internal1V1, R.Internal1V1, R.AVCC, R.AREF, R.Internal2V56, R.Internal2V56] }),
        eeprom: Object.assign({}, A.eepromConfig, { eepromReadyInterrupt: 6, EECR: 0x3c, EEDR: 0x3d, EEARL: 0x3e, EEARH: 0x3f }),
        wdt: Object.assign({}, A.watchdogConfig, { watchdogInterrupt: 12, MCUSR: 0x54, WDTCSR: 0x41 }) };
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
      image = parseHex(e.hex, kind === "m2560" ? 0x40000 : kind === "t85" ? 0x2000 : 0x8000);
      if (!image.size) fail("the built program is empty: build the sketch again in the Code tab");
    }
    const sym = e.sym || {};
    // (debug: the program came with the debugger's map of it, mcu-build.js debugInfo: breakpoints, steps, variables)
    const dbg = e.dbg && e.dbg.lines && e.dbg.lines.length ? e.dbg : null;
    return { ok: !errors.length, errors, warnings: [], debug: !!dbg, exact: true, start: host => start(A, chipOf(kind, A, board), board, image, sym, host, dbg, e.code || "") };
  }

  function start(A, chip, board, image, sym, host, dbg, code) {
    const F = board.fcpu || 16e6, steady = !!host.steady;
    const prog = new Uint16Array(chip.flash / 2); new Uint8Array(prog.buffer).set(image.bytes);
    const words = (image.size + 1) >> 1;
    // (an 8 K chip's relative jumps wrap around the end of its flash, and the linker uses that: a program past 4 K
    //  jumps "back" from its start to its end)
    const cpu = new A.CPU(prog, chip.sram), data = cpu.data, wrap = chip.flash === 0x2000 ? 0xfff : 0, step1 = wrap ? c => { A.avrInstruction(c); c.pc &= wrap; } : A.avrInstruction;
    const clock = chip.clock ? new A.AVRClock(cpu, F, chip.clock) : new A.AVRClock(cpu, F);
    const MCUSR = 0x54, ADCSRA = chip.adc.ADCSRA;
    // where the chip keeps its sleep bits (enable, and the mode's number) and the enable bits of its pins' interrupts
    const SL = chip.sleep || { at: 0x53, se: 1, sh: 1, mask: 7 }, IRQ = chip.irq || [[0x3d, 0xff], [0x68, 0xff]];
    const sleeps = () => (data[SL.at] & SL.se) !== 0, sleepMode = () => (data[SL.at] >> SL.sh) & SL.mask;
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
      if (p.sent) p.sent(s);
      if (s < 2) host.write(p.key, s); else host.mode(p.key, s === 3 ? 2 : 0);
    }
    const keyOf = n => (n === undefined ? null : board.pinOf(n));
    const role = (n, what) => { const p = byKey.get(keyOf(n)); if (p) p.bus = what; return p || null; };
    const C = board.consts, sda = role(C.SDA, "sda"), scl = role(C.SCL, "scl"), sck = role(C.SCK, "sck"), mosi = role(C.MOSI, "mosi"), miso = byKey.get(keyOf(C.MISO)) || null;
    const twiOn = () => !!chip.twi && (data[chip.twi.TWCR] & 4) !== 0, spiOn = () => !!chip.spi && (data[chip.spi.SPCR] & 0x50) === 0x50;
    let usiState = null;      // the ATtiny's USI: what it makes of its pins (below)
    let i2cSlave = null;      // the chip as another board's I2C device (the TWI port, or the USI)
    let t1Held = null;        // the pins its timer 1 has given to the circuit as a fast PWM (below)
    // the ports' pins to the circuit. The I2C lines belong to the bus while it is on; the SPI clock stands at its
    // idle level, the data line where the last byte left it
    const wire = { sck: null, mosi: null }; let spiPend = null;   // a byte of the SPI port played edge by edge (see the port below)
    function sync() {
      dirty = false;
      const tw = twiOn(), sp = spiOn();
      for (const p of pins) {
        let s = p.port.pinState(p.bit);
        if (t1Held && t1Held.has(p)) continue;
        if (usiState) { const o = usiState(p); if (o !== undefined) s = o; }
        if (p.bus) {
          if (tw && (p === sda || p === scl)) continue;
          if (sp && p === sck && s < 2) s = wire.sck !== null ? wire.sck : (data[chip.spi.SPCR] >> 3) & 1;
          else if (sp && p === mosi && s < 2) { if (wire.mosi !== null) s = wire.mosi; else if (p.st < 2) continue; }
        }
        put(p, s);
      }
    }
    // A low-level interrupt (INTn with ISC 00) has no flag of its own on the chip: it asks for as long as the pin is
    // low. avr8js keeps its flag when the interrupt is switched off while the pin is still low (detachInterrupt() in
    // the handler, the usual way to wake from sleep), and the next attachInterrupt() then fired at once with the pin
    // high. The flag is dropped whenever the mask is written; avr8js sets it again if the pin is low then.
    {
      const ext = []; Object.values(chip.ports).forEach(c => (c.externalInterrupts || []).forEach(x => { if (x) ext.push(x); }));
      [...new Set(ext.map(x => x.EIMSK))].forEach(reg => {
        const h = cpu.writeHooks[reg]; if (!h) return;
        cpu.writeHooks[reg] = (val, o, a, m) => { ext.forEach(x => { if (x.EIMSK === reg && ((data[x.EICR] >> x.iscOffset) & 3) === 0) data[x.EIFR] &= ~(1 << x.index); }); return h(val, o, a, m); };
      });
    }
    // (edgeAt: the circuit's time of this look, in cycles, when the program has run ahead of it: poll())
    let edgeAt = -1;
    const analogue = [], listeners = [];   // the comparator's look at its inputs; what needs every edge of the circuit
    function inputs() {
      freshAt = cpu.cycles;
      for (const p of pins) {
        if (p.st < 2) continue;
        const lv = host.read(p.key, true);
        if (lv !== p.in) { p.in = lv; p.port.setPin(p.bit, !!lv); if (p.seen) p.seen(lv); }
      }
      for (const f of analogue) f();
    }

    // ---- timers, the watchdog, the EEPROM ----
    const tms = chip.timers.map(c => {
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
      return tm;
    });
    // ---- what avr8js leaves out: a 16-bit timer's input capture (ICPn), and below the ATmega328P's comparator ----
    // An edge on the capture pin copies the counter to ICRn and sets ICFn (its interrupt when ICIEn is set). The
    // program runs in slices and may be ahead of the circuit: the value captured is the counter's at the circuit's
    // moment, not at the slice's. While the capture interrupt is on, or a timer is clocked from its pin, the pins
    // are taken at every step of the circuit (run.fast, poll).
    const m328 = !chip.tiny && !chip.usb && chip.flash === 0x8000;
    const caps = new Map();
    chip.timers.forEach((c, i) => {
      const tm = tms[i];
      if (c.externalClockPort) { const p = byPort.get(c.externalClockPort * 8 + c.externalClockPin); if (p) listeners.push(() => (data[c.TCCRB] & 6) === 6 && !!host.wired && host.wired(p.key)); }
      if (c.bits !== 16 || !c.captureInterrupt || chip.tiny) return;
      const at = { 0x81: m328 ? [0x25, 0] : chip.usb ? [0x2b, 4] : null, 0x91: chip.usb ? [0x28, 7] : null, 0xa1: [0x10b, 0], 0x121: [0x10b, 1] }[c.TCCRB];
      const p = at ? byPort.get(at[0] * 8 + at[1]) : null;
      const IC = { address: c.captureInterrupt, flagRegister: c.TIFR, flagMask: 0x20, enableRegister: c.TIMSK, enableMask: 0x20 };
      const h1 = cpu.writeHooks[c.TIFR], h2 = cpu.writeHooks[c.TIMSK];
      cpu.writeHooks[c.TIFR] = (val, o, a, m) => { const r = h1(val, o, a, m); cpu.clearInterruptByFlag(IC, val); return r; };
      cpu.writeHooks[c.TIMSK] = (val, o, a, m) => { const r = h2(val, o, a, m); cpu.updateInterruptEnable(IC, val); return r; };
      const cap = {
        on: () => (data[c.TIMSK] & 0x20) !== 0 && (data[c.TCCRB] & 7) !== 0,
        // lv: the level the input went to; taken when it is the edge ICESn asks for
        edge(lv) {
          if (((data[c.TCCRB] >> 6) & 1) !== (lv ? 1 : 0) || !(data[c.TCCRB] & 7)) return;
          tm.count(false);
          let n = tm.tcnt;
          if (tm.divider && edgeAt >= 0 && cpu.cycles > edgeAt) n = (n - Math.round((cpu.cycles - edgeAt) / tm.divider)) & 0xffff;
          data[c.ICR] = n & 255; data[c.ICR + 1] = (n >> 8) & 255;
          cpu.setInterruptFlag(IC);
        }
      };
      caps.set(c.TCCRB, cap);
      if (p) {
        const was = p.seen;
        // (ACIC: the comparator, not the pin, is timer 1's capture input)
        p.seen = lv => { if (was) was(lv); if (!(m328 && c.TCCRB === 0x81 && (data[0x50] & 4))) cap.edge(lv); };
        listeners.push(() => cap.on() && !!host.wired && host.wired(p.key));
      }
    });
    const wdt = new A.AVRWatchdog(cpu, chip.wdt, clock);
    // (ATtiny85: only switching the watchdog off needs the timed sequence; its time-out is set by a plain write)
    if (chip.tiny) { const W = chip.wdt.WDTCSR, h = cpu.writeHooks[W]; cpu.writeHooks[W] = (v, o, x, m) => { if ((v & 0x18) !== 0x18 && !((o & 8) && !(v & 8))) wdt.changeEnabledCycles = cpu.cycles + 4; return h(v, o, x, m); }; }
    new A.AVREEPROM(cpu, host.store("avrEeprom", () => new A.EEPROMMemoryBackend(board.eeprom || 1024)), chip.eeprom);
    const boot = host.store("avrBoot", () => ({ cause: 1 }));
    data[MCUSR] = boot.cause; boot.cause = 1;
    const reset0 = cpu.reset.bind(cpu);
    cpu.reset = () => { reset0(); if (cpu.cycles > 0) { boot.cause = 8; run.reset = "wdt"; } };

    // ---- the converter: the circuit comes to the time the conversion starts, then the pin is sampled ----
    const adc = new A.AVRADC(cpu, chip.adc), adcKey = new Map(board.pins.filter(p => p.adc !== undefined).map(p => [p.adc, p.key]));
    // ---- the ATmega328P's analogue comparator: AIN0 (D6, or the 1.1 V reference with ACBG) against AIN1 (D7, or an
    //      analogue input with ACME while the converter is off). Its output ACO, its interrupt on a toggle, a fall or
    //      a rise, and with ACIC it is timer 1's capture input. Looked at whenever the pins are taken.
    if (m328) {
      const ACSR = 0x50, AC = { address: 23 * 2, flagRegister: ACSR, flagMask: 0x10, enableRegister: ACSR, enableMask: 8 };
      const pos = byPort.get(0x2b * 8 + 6), neg = byPort.get(0x2b * 8 + 7), t1 = caps.get(0x81);
      let aco = 0, used = false;   // pins nobody asked about are not looked at: an open D6 would be reported as read
      const level = () => {
        const vp = data[ACSR] & 0x40 ? 1.1 : pos ? host.volts(pos.key) : 0;
        const mux = (data[0x7b] & 0x40) && !(data[0x7a] & 0x80) ? adcKey.get(data[0x7c] & 7) : null;
        const vn = mux ? host.volts(mux) : neg ? host.volts(neg.key) : 0;
        return vp > vn ? 1 : 0;
      };
      analogue.push(() => {
        if (!used || (data[ACSR] & 0x80)) return;
        const o = level(); if (o === aco) return;
        aco = o;
        const is = data[ACSR] & 3;
        if (is === 0 || (is === 2 && !o) || (is === 3 && o)) cpu.setInterruptFlag(AC);
        if ((data[ACSR] & 4) && t1) t1.edge(o);
      });
      cpu.readHooks[ACSR] = () => { if (!used) { used = true; if (!(data[ACSR] & 0x80)) aco = level(); } return (data[ACSR] & 0xdf) | (aco << 5); };
      cpu.writeHooks[ACSR] = val => {
        data[ACSR] = (val & 0xcf) | (data[ACSR] & 0x10); cpu.clearInterruptByFlag(AC, val); cpu.updateInterruptEnable(AC, val);
        used = true;
        if (!(val & 0x80)) aco = level();
        return true;
      };
      listeners.push(() => (data[ACSR] & 0x88) === 8 || ((data[ACSR] & 0x84) === 4 && !!t1 && t1.on()));
    }
    let adcWait = null;
    function sample(input) {
      const T = A.ADCMuxInputType, R = A.ADCReference, ch = k => (adcKey.has(k) ? host.volts(adcKey.get(k)) : 0);
      const v = input.type === T.SingleEnded ? ch(input.channel) : input.type === T.Constant ? input.voltage : input.type === T.Differential ? input.gain * (ch(input.positiveChannel) - ch(input.negativeChannel)) : chip.tiny ? 0.3225 : 0.314;
      // (the ATtiny85's third reference bit is bit 4 of ADMUX; avr8js looks for it in bit 3, which is a channel bit here)
      const mx = data[chip.adc.ADMUX], rt = chip.tiny ? chip.adc.adcReferences[((mx >> 6) & 3) | (mx & 0x10 ? 4 : 0)] : adc.referenceVoltageType, ref = rt === R.AVCC ? host.vcc() : rt === R.AREF ? host.aref() : rt === R.Internal2V56 ? 2.56 : 1.1;
      return ref > 0 ? Math.min(1023, Math.max(0, Math.floor(v / ref * 1024))) : 1023;
    }
    // (free-running: with ADATE set and no other trigger source chosen, the end of a conversion starts the next)
    const adcDone = val => { adc.completeADCRead(val); const v = data[ADCSRA]; if ((v & 0xa0) === 0xa0 && !(data[chip.adc.ADCSRB] & 7)) cpu.writeHooks[ADCSRA](v | 0x40, v, ADCSRA, 0xff); };
    const convert = input => { const val = sample(input); cpu.addClockEvent(() => adcDone(val), adc.sampleCycles); };
    let tracing = null;       // the dry run for the pin planner (trace(), below)
    adc.onADCRead = input => { if (tracing) tracing.adc(input); if (steady || tracing) convert(input); else { adcWait = input; halt = true; } };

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
    const ports = chip.tiny ? [] : chip.usarts.map(cfg => {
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
      // a report of the Keyboard and Mouse libraries (HID.cpp: the report's number, then its bytes), as the computer
      // takes it: the keys newly held down as what they type on a US keyboard, the mouse's steps, buttons and wheel
      //   po.hid: [{ t, k: "key", s } | { t, k: "move", x, y } | { t, k: "wheel", n } | { t, k: "btn", s, on } | { t, k: "raw", s }]
      po.hid = [];
      let held = [], btns = 0;
      const KEYS = "abcdefghijklmnopqrstuvwxyz1234567890", KEYS2 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$%^&*()", PUNCT = "-=[]\\ ;'`,./", PUNCT2 = "_+{}| :\"~<>?";
      const NAMED = { 40: "Enter", 41: "Esc", 42: "Backspace", 43: "Tab", 57: "Caps Lock", 70: "Print Screen", 71: "Scroll Lock", 72: "Pause", 73: "Insert", 74: "Home", 75: "Page Up", 76: "Delete", 77: "End", 78: "Page Down", 79: "Right", 80: "Left", 81: "Down", 82: "Up", 83: "Num Lock" };
      function keyName(u, shift) {
        if (u >= 4 && u <= 39) return (shift ? KEYS2 : KEYS)[u - 4];
        if (u === 44) return " ";
        if (u >= 45 && u <= 56 && u !== 50) return (shift ? PUNCT2 : PUNCT)[u - 45];
        if (u >= 58 && u <= 69) return "F" + (u - 57);
        return NAMED[u] || "key " + u;
      }
      function report(f) {
        const t = now(), id = f[0], sb = b => (b << 24) >> 24, note = q => { q.t = t; if (po.hid.length < 20000) po.hid.push(q); };
        if (id === 2 && f.length >= 9) {
          const mods = f[1], keys = f.slice(3, 9).filter(Boolean), shift = (mods & 0x22) !== 0, more = [mods & 0x11 ? "Ctrl" : "", mods & 0x44 ? "Alt" : "", mods & 0x88 ? "Win" : ""].filter(Boolean);
          for (const u of keys) {
            if (held.includes(u)) continue;
            const n = keyName(u, shift && !more.length), plain = n.length === 1 && !more.length;
            note({ k: "key", s: plain ? n : u === 40 && !more.length ? "[Enter]\n" : `[${more.concat(shift && (more.length || n.length > 1) ? ["Shift"] : [], [n.length === 1 ? n.toUpperCase() : n]).join("+")}]` });
          }
          held = keys;
        } else if (id === 1 && f.length >= 5) {
          const b = f[1] & 7, x = sb(f[2]), y = sb(f[3]), w = sb(f[4]);
          for (let i = 0; i < 3; i++) if ((b ^ btns) & (1 << i)) note({ k: "btn", s: ["left", "right", "middle"][i], on: (b >> i) & 1 });
          btns = b;
          if (x || y) note({ k: "move", x, y });
          if (w) note({ k: "wheel", n: w });
        } else note({ k: "raw", s: `report ${id}: ${f.slice(1).map(x => (x < 16 ? "0" : "") + x.toString(16)).join(" ")}` });
      }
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
          if (down & FIFOCON) { if (e === txEp() && po.open) for (const b of e.fifo) sent(po, dec, b, 2e-3); else if (type(e) === 3 && e.fifo.length) report(e.fifo); e.fifo = []; e.intx |= TXINI | RWAL | FIFOCON; }
          else if (down & TXINI) e.intx |= TXINI;
        } else if (down & FIFOCON) { e.fifo = []; e.rd = 0; e.intx &= ~(RXOUTI | RWAL); feed(); }
        irq();
      });
      data[UDCON] = 1; data[USBCON] = 0x20;
      return po;
    }

    // ---- the ATtiny85's own parts: timer 1, the USI, the comparator with the core's serial port on it ----
    let pwm1 = null, tinySerial = null;
    if (chip.tiny) {
      const PORT = 0x38, DDR = 0x37, port = cpu.gpioByPort[PORT], pb = n => byPort.get(PORT * 8 + n) || null;
      const TIFR = 0x58, TIMSK = 0x59, GIFR = 0x5a, GIMSK = 0x5b;
      // INT0 and the pin-change interrupt share their flag and enable registers
      const pinIrqs = [port.externalInts[2], port.PCINT].filter(Boolean);
      cpu.writeHooks[GIFR] = v => { pinIrqs.forEach(q => cpu.clearInterruptByFlag(q, v)); return true; };
      cpu.writeHooks[GIMSK] = v => { data[GIMSK] = v; pinIrqs.forEach(q => cpu.updateInterruptEnable(q, v)); return true; };
      // -- timer 1: 8 bits, a prescaler of 1 to 16384, the top in OCR1C, PWM on OC1A (PB1) and OC1B (PB4) with their
      //    inverted twins on PB0 and PB3. The counter is not stepped: its next event (a compare value met, the top
      //    passed) is reckoned from the registers and waited for.
      {
        const TCCR1 = 0x50, GTCCR = 0x4c, TCNT1 = 0x4f, OCR1A = 0x4e, OCR1B = 0x4b, OCR1C = 0x4d, PLLCSR = 0x47;
        const OVF = { address: 4, flagRegister: TIFR, flagMask: 4, enableRegister: TIMSK, enableMask: 4 }, CA = { address: 3, flagRegister: TIFR, flagMask: 0x40, enableRegister: TIMSK, enableMask: 0x40 },
          CB = { address: 9, flagRegister: TIFR, flagMask: 0x20, enableRegister: TIMSK, enableMask: 0x20 };
        const chs = [{ n: "A", ocr: OCR1A, irq: CA, bit: 1, inv: 0, pwm: () => data[TCCR1] & 0x40, com: () => (data[TCCR1] >> 4) & 3 }, { n: "B", ocr: OCR1B, irq: CB, bit: 4, inv: 3, pwm: () => data[GTCCR] & 0x40, com: () => (data[GTCCR] >> 4) & 3 }];
        chs.forEach(c => { c.lvl = 0; c.on = false; c.twin = false; });
        let cnt = 0, t0 = 0, tick = 0, gen = 0;
        const top = () => ((data[TCCR1] & 0xc0) || (data[GTCCR] & 0x40) ? data[OCR1C] : 255);
        // a timer clock in CPU cycles: the system clock, or the PLL's 64 MHz (32 MHz in its low-speed mode), through the prescaler
        const tickOf = () => { const cs = data[TCCR1] & 15; if (!cs) return 0; const pre = 1 << (cs - 1), pl = data[PLLCSR]; return pl & 4 ? pre * F / (pl & 0x80 ? 32e6 : 64e6) : pre; };
        const catchUp = () => { if (!tick) return; const k = Math.floor((cpu.cycles - t0) / tick); if (k > 0) { const T = top(); cnt = cnt > T ? (cnt + k) & 255 : (cnt + k) % (T + 1); t0 += k * tick; } };
        const out = (c, hi) => { c.lvl = hi ? 1 : 0; port.timerOverridePin(c.bit, hi ? 2 : 3); if (c.twin) port.timerOverridePin(c.inv, hi ? 3 : 2); };
        // the pins the timer holds: a channel with its compare output on; in PWM with COM = 1 the inverted twin too
        function hold() {
          for (const c of chs) {
            const com = c.com(), on = com !== 0, twin = on && !!c.pwm() && com === 1;
            if (c.on && !on) port.timerOverridePin(c.bit, 0);
            if (c.twin && !twin) port.timerOverridePin(c.inv, 0);
            const fresh = on && (!c.on || twin !== c.twin);
            c.on = on; c.twin = twin; if (fresh) out(c, c.lvl);
          }
        }
        function met(c) {
          cpu.setInterruptFlag(c.irq);
          const com = c.com(); if (!com) return;
          if (c.pwm()) { if (data[c.ocr] < top()) out(c, com === 3); }      // (a compare value at the top: the output stays as the bottom set it)
          else out(c, com === 1 ? !c.lvl : com === 3);
        }
        function bottom() {
          if ((data[TCCR1] & 0x40) || (data[GTCCR] & 0x40) || !(data[TCCR1] & 0x80)) cpu.setInterruptFlag(OVF);
          for (const c of chs) { const com = c.com(); if (com && c.pwm()) out(c, com === 3 ? data[c.ocr] === 0 : data[c.ocr] > 0); }
        }
        // the next event from where the counter stands: [timer clocks to it, whether it is the wrap to 0]
        const ahead = () => { const T = top(), wrap = cnt > T ? 256 - cnt : T + 1 - cnt; let dt = wrap; for (const c of chs) { const o = data[c.ocr]; if (o > cnt && o <= (cnt > T ? 255 : T) && o - cnt < dt) dt = o - cnt; } return dt === wrap ? -dt : dt; };
        function arm() {
          const g = ++gen; if (!tick) return;
          const first = Math.abs(ahead());
          cpu.addClockEvent(() => {
            if (g !== gen) return;
            // (a fast timer has several events inside one instruction of the program: all that are due are taken)
            for (let n = 0; n < 512; n++) {
              const a = ahead(), dt = Math.abs(a); if (n && t0 + dt * tick > cpu.cycles) break;
              t0 += dt * tick; cnt = a < 0 ? 0 : cnt + dt;
              if (cnt === 0) bottom();
              for (const c of chs) if (data[c.ocr] === cnt) met(c);
            }
            arm();
          }, Math.max(1, Math.round(t0 + first * tick - cpu.cycles)));
        }
        // A PWM whose period is a few instructions of the program long cannot be carried edge by edge (an edge is
        // seen when an instruction ends, which is a good part of such a period): the circuit plays it by its
        // frequency and duty instead. The pins it holds are kept out of sync().
        const FAST = 64, held = new Map();
        function drive() {
          const T = top(), per = tick * (T + 1), quick = tick > 0 && per < FAST;
          for (const c of chs) {
            const com = c.com(), o = data[c.ocr], d = o >= T ? 1 : o / (T + 1), on = quick && com && c.pwm();
            [[pb(c.bit), com === 3 ? 1 - d : d, on], [pb(c.inv), 1 - d, on && c.twin]].forEach(([p, duty, yes]) => {
              if (!p) return;
              if (yes && bitOf1(DDR, p.bit)) { const k = per + ":" + duty; if (held.get(p) !== k) { held.set(p, k); p.st = -1; host.pwm(p.key, F / per, duty); act = true; } }
              else if (held.has(p)) { held.delete(p); p.st = -1; dirty = true; }
            });
          }
        }
        const bitOf1 = (r, n) => (data[r] >> n) & 1;
        t1Held = held; port.addListener(drive);
        const set = (a, fn) => { cpu.writeHooks[a] = v => { catchUp(); fn(v); arm(); drive(); return true; }; };
        set(TCCR1, v => { data[TCCR1] = v; const k = tickOf(); if (k !== tick) { tick = k; t0 = cpu.cycles; } hold(); });
        set(GTCCR, v => {
          if (v & 2) t0 = cpu.cycles;
          data[GTCCR] = v & 0x71;
          // a forced compare: the output's action without the flag
          chs.forEach((c, i) => { if ((v & (i ? 8 : 4)) && !c.pwm()) { const com = c.com(); if (com) out(c, com === 1 ? !c.lvl : com === 3); } });
          hold();
        });
        set(TCNT1, v => { cnt = v; t0 = cpu.cycles; });
        [OCR1A, OCR1B, OCR1C].forEach(a => set(a, v => { data[a] = v; }));
        set(PLLCSR, v => { data[PLLCSR] = (v & 0x86) | (v & 2 ? 1 : 0); const k = tickOf(); if (k !== tick) { tick = k; t0 = cpu.cycles; } });     // (the PLL is locked as soon as it is switched on)
        cpu.readHooks[TCNT1] = () => { catchUp(); return cnt; };
        data[OCR1C] = 0xff;
        // TIFR and TIMSK are shared by both timers: a flag is cleared by writing a one to it
        const all = [tms[0].OVF, tms[0].OCFA, tms[0].OCFB, OVF, CA, CB];
        cpu.writeHooks[TIFR] = v => { all.forEach(q => cpu.clearInterruptByFlag(q, v)); return true; };
        cpu.writeHooks[TIMSK] = v => { data[TIMSK] = v; all.forEach(q => cpu.updateInterruptEnable(q, v)); return true; };
        // the operating point: a PWM output as its average
        pwm1 = () => {
          if (!tick) return; const T = top();
          for (const c of chs) {
            const com = c.com(), p = pb(c.bit); if (!com || !c.pwm() || !p || p.port.pinState(p.bit) >= 2) continue;
            const o = data[c.ocr], d = o >= T ? 1 : o / (T + 1), f = F / (tick * (T + 1));
            host.pwm(p.key, f, com === 3 ? 1 - d : d);
            const q = c.twin ? pb(c.inv) : null; if (q && q.port.pinState(q.bit) < 2) host.pwm(q.key, f, 1 - d);
          }
        };
      }
      // -- the USI: the shift register behind Wire (two wires: SDA on PB0, SCL on PB2, both open drain) and SPI
      //    (three wires: DO on PB1, DI on PB0, the clock on PB2). The master clocks it itself, by strobes in USICR;
      //    a clock from outside (a slave) is not followed.
      {
        const USICR = 0x2d, USISR = 0x2e, USIDR = 0x2f, USIBR = 0x30;
        const START = { address: 13, flagRegister: USISR, flagMask: 0x80, enableRegister: USICR, enableMask: 0x80 }, OVF = { address: 14, flagRegister: USISR, flagMask: 0x40, enableRegister: USICR, enableMask: 0x40 };
        const p0 = pb(0), p1 = pb(1), p2 = pb(2);
        let ownClock = -Infinity;      // when the program last toggled the clock itself (it is the master then)
        let latch = 1, was = { sda: 1, scl: 1 }, used = 0, ws = { scl: 1, sda: 1 };      // ws: the lines as another board's transfer has them
        const wm = () => (data[USICR] >> 4) & 3, bitOf = (r, n) => (data[r] >> n) & 1;
        // two wires: a line is pulled low by its port bit (and SDA by the register's top bit); else it is let go
        const sdaLow = () => bitOf(DDR, 0) && (!bitOf(PORT, 0) || !latch), sclLow = () => bitOf(DDR, 2) && !bitOf(PORT, 2);
        usiState = p => {
          const m = wm(); if (!m) return undefined;
          if (m === 1) return p === p1 && bitOf(DDR, 1) ? latch : undefined;
          return p === p0 ? (sdaLow() ? 0 : 3) : p === p2 ? (sclLow() ? 0 : 3) : undefined;
        };
        // the start and stop conditions of two-wire mode, from the lines as this chip drives them
        function lines() {
          if (wm() < 2) return;
          const sda = sdaLow() ? 0 : 1, scl = sclLow() || !ws.scl ? 0 : 1;      // (the clock another board holds low is low)
          if (scl && was.scl && sda !== was.sda) { if (sda) data[USISR] |= 0x20; else cpu.setInterruptFlag(START); }
          was = { sda, scl };
        }
        const open = () => !(data[USICR] & 8) || !bitOf(PORT, 2);      // the output latch follows the register while the clock is low (always, with no outer clock)
        const show = () => { if (open()) { const b = data[USIDR] >> 7; if (b !== latch) { latch = b; dirty = true; lines(); } } };
        const count = () => { const c = (data[USISR] + 1) & 15; data[USISR] = (data[USISR] & 0xf0) | c; if (!c) { data[USIBR] = data[USIDR]; cpu.setInterruptFlag(OVF); } };
        const shift = () => { const di = p0 ? (p0.st < 2 ? p0.st : p0.in) : 1; data[USIDR] = ((data[USIDR] << 1) | (di ? 1 : 0)) & 255; };
        port.addListener(() => { lines(); show(); });
        cpu.writeHooks[USIDR] = v => { data[USIDR] = v; show(); return true; };
        cpu.writeHooks[USISR] = v => { data[USISR] = (data[USISR] & 0xe0 & ~v) | (data[USISR] & 0x10) | (v & 15); cpu.clearInterruptByFlag(START, v); cpu.clearInterruptByFlag(OVF, v); return true; };
        cpu.writeHooks[USICR] = v => {
          const cs = (v >> 2) & 3, strobe = v & 2, tc = v & 1, m = (v >> 4) & 3;
          // the bit that comes in is the wire's: the circuit is brought to this moment first
          if (m && guard && (tc || strobe) && cpu.cycles - freshAt > LIM_HOT) throw STALE;
          data[USICR] = v & 0xfc; cpu.updateInterruptEnable(START, v); cpu.updateInterruptEnable(OVF, v);
          if (m && m !== used) {
            used = m;
            if (host.use) { if (m === 1) { if (p2) host.use(p2.key, "sck"); if (p1) host.use(p1.key, "mosi"); if (p0) host.use(p0.key, "miso"); } else { if (p0) host.use(p0.key, "sda"); if (p2) host.use(p2.key, "scl"); } }
          }
          if (cs < 2) { if (strobe && cs === 0) { shift(); count(); } }
          if (tc) {
            ownClock = cpu.cycles;
            const up = !bitOf(PORT, 2);
            if (cs >= 2 && up === (cs === 2)) shift();
            if (cs >= 2) count();      // (the counter takes the strobe, or both edges of the clock: one step for each toggle either way)
            cpu.writeData(PORT, data[PORT] ^ 4);
          }
          dirty = true; lines(); show();
          return true;
        };
        // -- two wires with the clock from outside (Wire.begin(address), TinyWireS): another board's transfer on the
        //    lines, edge by edge. The start is handed to the program when the clock has fallen (its interrupt waits
        //    for that), each ninth clock when the counter runs over; the program runs until it has dealt with it,
        //    (until its interrupt routine has returned), as the chip holds the clock low that long.
        //    → does this chip hold SDA low
        let startPend = false;
        // (as a device in two-wire mode, a line this chip lets go reads as the wire, whatever its direction bit says)
        const PIN = 0x36, pinRead = cpu.readHooks[PIN];
        const spin = { n: 0 }; let owes = false, used2 = false, first = false;      // owes: an interrupt routine of the program waits for the wire
        cpu.readHooks[USISR] = () => { spin.n++; return data[USISR]; };
        cpu.readHooks[PIN] = a => { spin.n++; let v = pinRead ? pinRead(a) : data[PIN]; if (used2 && wm() >= 2) for (const [p, m] of [[p0, 1], [p2, 4]]) if (p && p.st >= 2) v = (v & ~m) | (p.in ? m : 0); return v; };
        const give = (p, lv) => { if (p && p.st >= 2 && lv !== p.in) { p.in = lv; p.port.setPin(p.bit, !!lv); } };
        i2cSlave = {
          usi: true, answered: new Set(), now: 0,
          sample(scl, sda) {
            if (wm() < 2 || !(data[USICR] & 8) || run.error || run.reset || run.halted || steady || cpu.cycles - ownClock < 0.002 * F) { ws = { scl, sda }; startPend = false; return false; }
            give(p0, sda); give(p2, scl);
            const old = ws; ws = { scl, sda };
            if (scl && old.scl && sda !== old.sda) { if (sda) { data[USISR] |= 0x20; owes = !pump(() => cpu.interruptsEnabled, 0.02, spin); } else { catchUp(i2cSlave.now); startPend = true; } }
            else if (scl !== old.scl) {
              if (!!scl === !(data[USICR] & 4)) shift();
              count();
              if (scl && owes) owes = !pump(() => cpu.interruptsEnabled, 0.02, spin);
              if (!scl) {
                const startNow = startPend;
                if (startPend) { startPend = false; if (!used2) { used2 = true; if (host.use) { if (p0) host.use(p0.key, "sda"); if (p2) host.use(p2.key, "scl"); } } cpu.setInterruptFlag(START); first = true; }
                const over = (data[USISR] & 0x40) !== 0 && !startNow, byte = data[USIBR];
                owes = !pump(() => !(data[USISR] & 0xc0 & data[USICR]) && cpu.interruptsEnabled, 0.02, spin);
                // (the first byte after a start that this chip acknowledges is its address)
                if (over && first) { first = false; if (sdaLow()) i2cSlave.answered.add(byte >> 1); }
                const b = data[USIDR] >> 7; if (b !== latch) { latch = b; dirty = true; }
                if (dirty) sync();
              }
            }
            return !!sdaLow();
          }
        };
      }
      // -- the comparator, and the core's Serial on it (TinySoftwareSerial): TX on PB0 by timed loops, RX on PB1,
      //    whose start bit is the comparator's interrupt (PB1 against the 1.1 V reference). What PB0 sends is read
      //    back from its edges for the monitor; what is typed is played on PB1 as the bits of a frame.
      {
        const ACSR = 0x28, AC = { address: 7, flagRegister: ACSR, flagMask: 0x10, enableRegister: ACSR, enableMask: 8 };
        const tx = pb(0), rx = pb(1), dec = utf8 ? new TextDecoder("utf-8") : null, po = { out: [], raw: [], u: null, soft: true, rx: [], lastT: -1 };
        const lit = /\bSerial\s*\.\s*begin\s*\(\s*(\d+)\s*\)/.exec(String(code).replace(/\/\/.*$/gm, ""));
        let on = false, baud = lit ? +lit[1] : 0, edges = [], lvl = 1, busy = false, aco = 0;
        Object.defineProperty(po, "baud", { get() { return on ? baud || 9600 : 0; } });
        // a bit in clocks, as the computer on the other end counts it. The core's own bit is a timed loop, 12 clocks
        // for each count of its one-byte delay and 46 more: at some rates that is far from the rate asked for
        const bitC = () => F / baud;
        let told = false;
        const offRate = () => {
          if (told || !lit) return; told = true;
          const n = Math.trunc((F / baud - 39) / 12) & 255, real = 12 * (n || 256) + 46, off = real / (F / baud) - 1;
          if (Math.abs(off) > 0.04) run.warnings.push(`Serial.begin(${baud}) on this chip at ${F / 1e6} MHz sends at ${Math.round(F / real)} baud (${off > 0 ? "slower" : "faster"} by ${Math.round(Math.abs(off) * 100)} %): the core's timing loop cannot make ${baud}. A computer listening at ${baud} reads rubbish; ${F / baud > 1500 ? "use a higher rate" : "use a lower rate"}`);
        };
        // the frames in the edges kept so far, up to the moment c (cycles): a start bit, eight bits read in their middles
        function decode(c) {
          for (;;) {
            const k = edges.findIndex(e => !e[1]); if (k < 0) { edges.length = 0; return; }
            if (!baud) {
              // no rate named in the sketch: the shortest pulse of the first burst is a bit
              if (c - edges[edges.length - 1][0] < 0.002 * F) return;
              let least = Infinity; for (let i = k + 1; i < edges.length; i++) least = Math.min(least, edges[i][0] - edges[i - 1][0]);
              if (!isFinite(least)) { edges.length = 0; return; }
              const b = F / least; baud = BAUDS.reduce((a, x) => (Math.abs(x - b) < Math.abs(a - b) ? x : a), BAUDS[0]);
            }
            const T = bitC(), s = edges[k][0]; if (c < s + 9.5 * T) return;
            const at = t => { let v = 0; for (let i = k; i < edges.length && edges[i][0] <= t; i++) v = edges[i][1]; return v; };
            let b = 0; for (let i = 0; i < 8; i++) if (at(s + (1.5 + i) * T)) b |= 1 << i;
            if (at(s + 9.5 * T)) sent(po, dec, b, 25 / baud);
            const end = s + 9.5 * T; let j = k; while (j < edges.length && edges[j][0] <= end) j++;
            const last = j > 0 ? edges[j - 1][1] : 1; edges = edges.slice(j); if (!last) edges.unshift([end, 0]);
          }
        }
        if (tx) tx.sent = s => {
          const v = s === 0 ? 0 : 1; if (!on || v === lvl) { lvl = v; return; }
          lvl = v; edges.push([cpu.cycles, v]); decode(cpu.cycles);
          if (!v) cpu.addClockEvent(() => decode(cpu.cycles), Math.ceil(baud ? 10 * bitC() : 0.0021 * F));
          else if (!baud) cpu.addClockEvent(() => decode(cpu.cycles), Math.ceil(0.0021 * F));
        };
        // the comparator's output: its + input is the reference (ACBG), its − input PB1
        const fall = () => { if (on) { aco = 0x20; cpu.setInterruptFlag(AC); } }, rise = () => { aco = 0; };
        // (the core reads each bit a quarter of the way in: through the frame the pin is read as the wire is at that moment)
        if (rx) rx.seen = lv => { if (!busy) { if (lv) rise(); else { fall(); if (on) hotTo = Math.max(hotTo, cpu.cycles + Math.round(11 * F / (baud || 9600))); } } };
        cpu.readHooks[ACSR] = () => (data[ACSR] & 0xdf) | aco;
        cpu.writeHooks[ACSR] = v => {
          data[ACSR] = (v & 0xcf) | (data[ACSR] & 0x10); cpu.clearInterruptByFlag(AC, v); cpu.updateInterruptEnable(AC, v);
          const now1 = (v & 0xc8) === 0x48; if (now1 && !on) { edges.length = 0; lvl = tx && tx.st === 0 ? 0 : 1; }
          on = now1; if (on) { offRate(); pump(); }
          return true;
        };
        // a typed byte: PB1 as the chip reads it goes through the frame's bits
        function pump() {
          if (busy || !on || !po.rx.length || !rx) { if (!on) po.rx.length = 0; return; }
          busy = true;
          if (!baud) baud = 9600;
          const b = po.rx.shift(), T = bitC(), bits = [0]; for (let i = 0; i < 8; i++) bits.push((b >> i) & 1); bits.push(1);
          bits.forEach((v, i) => cpu.addClockEvent(() => { rx.port.setPin(rx.bit, !!v); if (i === 0) fall(); else if (v) rise(); }, Math.max(1, Math.round(i * T)) + 1));
          cpu.addClockEvent(() => { busy = false; rx.port.setPin(rx.bit, !!rx.in); pump(); }, Math.round(11 * T));
        }
        po.pump = pump; tinySerial = po;
        // (a wired RX pin is watched closely while the port is on: its start bit is the comparator's interrupt)
        po.listens = () => on && !!rx && !!host.wired && host.wired(rx.key);
      }
    }

    if (tinySerial) ports.push(tinySerial);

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
    // the program run on from outside its own turn, until something it owes another board is done (an I2C slave's
    // answer): its pins go out as it writes them, it reads them as they were, no breakpoint stops it
    //   spin: { n } counted up by the reads of what only the wire can change; a short loop of such reads waits for the
    //   wire, and the run is left there (the next edge goes on with it)
    function pump(done, seconds, spin) {
      if (run.error || run.reset || run.halted || steady || inBurst) return false;
      const end = cpu.cycles + Math.round(seconds * F), g0 = guard; guard = false;
      let lo = cpu.pc, hi = lo, k = 0, n0 = spin ? spin.n : 0;
      try {
        while (cpu.cycles < end && !done()) {
          if (spin) {
            const pc = cpu.pc; if (pc < lo) lo = pc; else if (pc > hi) hi = pc;
            if (++k === 96) { if (hi - lo <= 16 && spin.n - n0 >= 8) break; k = 0; lo = hi = pc; n0 = spin.n; }
          }
          if (asleep >= 0) {
            const ev = cpu.nextClockEvent, due = cpu.interruptsEnabled && cpu.nextInterrupt >= 0;
            if (!due) { if (!ev || ev.cycles > end) break; if (ev.cycles > cpu.cycles) cpu.cycles = ev.cycles; }
            cpu.tick(); if (cpu.pc !== sleepPc) sleepOut();
          } else {
            const pc = cpu.pc;
            if (hasSleep && prog[pc] === 0x9588 && sleeps()) { step1(cpu); sleepIn(sleepMode()); continue; }
            step1(cpu); if (pc === aLoop) entries++; cpu.tick();
          }
          if (dirty) sync();
          if (run.reset || run.error) break;
        }
      } finally { guard = g0; }
      act = true;
      return done();
    }
    // another board's transfer finds this one where its own clock has it: the program is run up to that board's
    // moment first (t in this board's seconds), a few milliseconds at most
    function catchUp(t) { const d = t - cpu.cycles / F; if (d > 0 && d < 1) pump(() => false, Math.min(d, 0.005)); }
    function burst(fn) {
      bt = now(); inBurst = true; host.burst(true);
      try { return fn(); } finally { host.burst(false); inBurst = false; act = true; }
    }
    const wait = dt => { bt += dt; };
    const od = (p, low) => put(p, low ? 0 : 3);
    const later = (fn, s) => cpu.addClockEvent(fn, cyc(s));
    if (sda && scl && chip.twi) {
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
      // -- the port as a slave (Wire.begin(address)): another board's transfer is on the lines, bit by bit; the bytes
      //    reach this chip's port as its states (the address taken, a byte in, a byte asked for, the stop), and after
      //    each the program runs until its interrupt has dealt with it: the real chip holds the clock low that long
      const TC = chip.twi, sl = { wait: false, ack: false, mode: "" }, crHook = cpu.writeHooks[TC.TWCR];
      cpu.writeHooks[TC.TWCR] = (v, o, a, m) => { if (sl.wait && (v & 0x80)) { sl.wait = false; sl.ack = (v & 0x40) !== 0; } return crHook(v, o, a, m); };
      const status = st => { data[TC.TWSR] = (data[TC.TWSR] & 7) | st; }, raise = st => { status(st); sl.wait = true; cpu.setInterruptFlag(twi.TWI); const ok = pump(() => !sl.wait, 0.02); if (!ok) { sl.wait = false; sl.ack = false; cpu.clearInterrupt(twi.TWI); } return ok; };
      const idle = () => { sl.mode = ""; status(0xf8); };
      i2cSlave = {
        now: 0,
        // the address it answers to, or -1: the port on, its acknowledge on, the program running
        addr() { if (!sl.mode) catchUp(i2cSlave.now); return (data[TC.TWCR] & 0x44) === 0x44 && !run.error && !run.reset && !run.halted && !steady ? data[TC.TWAR] >> 1 : -1; },
        start(rd) { if (sl.mode) this.stop(); claim(); sl.mode = rd ? "tx" : "rx"; sl.last = false; if (!raise(rd ? 0xa8 : 0x60)) idle(); },
        // a byte from the master: acknowledged as the program said after the one before
        write(b) { if (sl.mode !== "rx") return false; const ack = sl.ack; data[TC.TWDR] = b; if (!raise(ack ? 0x80 : 0x88) || !ack) { idle(); return false; } return true; },
        // the byte the master reads (again: it acknowledged the one before)
        read(again) {
          if (sl.mode !== "tx" || sl.last) return 0xff;
          if (again) { if (!sl.ack) { sl.last = true; raise(0xc8); return 0xff; } if (!raise(0xb8)) { idle(); return 0xff; } }
          return data[TC.TWDR];
        },
        stop() { if (sl.mode === "rx") raise(0xa0); else if (sl.mode === "tx" && !sl.last) raise(0xc0); idle(); }
      };
    }
    if (sck && mosi && chip.spi) {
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
      get fast() { return IRQ.some(q => (data[q[0]] & q[1]) !== 0) || (!!tinySerial && tinySerial.listens()) || listeners.some(f => f()); },
      get power() { return asleep < 0 ? null : { mode: SLEEP[asleep] || "idle", wdt: wdt.enabled, bod: true, adc: (data[ADCSRA] & 0x80) !== 0, timed: wdt.enabled || asleep === 0 }; },
      port: n => ports[n] || null,
      // the chip as another board's I2C device (null: its port cannot be one)
      get i2c() { return i2cSlave; },
      // what a board with its own USB did as a keyboard and a mouse (usbPort's hid)
      get hid() { const po = ports.find(q => q && q.usb); return po ? po.hid : []; },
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
      // the chip asleep: a pin's edge may wake it. Awake with a pin's interrupt on: the pins are taken at every
      // step of the circuit, so that a pulse shorter than the program's slice (an ADC's 8 µs ready pulse) still
      // sets its interrupt flag
      poll(t) {
        if (run.error || run.reset || run.halted) return false;
        if (asleep < 0) { if (!steady && !inBurst && run.fast) { edgeAt = Math.floor(t * F); inputs(); edgeAt = -1; } return false; }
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
            if (hasSleep && prog[pc] === 0x9588 && sleeps()) { step1(cpu); sleepIn(sleepMode()); continue; }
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
        if (hasSleep && prog[pc] === 0x9588 && sleeps()) { step1(cpu); sleepIn(sleepMode()); continue; }
        step1(cpu); cpu.tick();
        if (dirty) { sync(); inputs(); }
        if (run.reset || cpu.pc >= words) break;
      }
      if (dirty) sync();
      pwmSteady(); if (pwm4) pwm4(); if (pwm1) pwm1();
      return Infinity;
    }
    // ---- what the program does with the pins, for the pin planner (uses(), below): the program runs dry, its
    // delay() calls passed over, and every use of a pin is told to host.note(key, role, line) with the line of the
    // sketch that led to it. A use is seen where it happens: in the core's own pin functions (by their addresses),
    // in the pins' registers (a DDR bit set, a pull-up switched on, a bit of a PIN register tested), at the converter,
    // at a timer's output, at the pin interrupts' masks and at the serial ports.
    run.trace = function (seconds, budget) {
      // A plain use of a pin (made an output, read, a pull-up) is the sketch's when the sketch's own code does it:
      // the instruction, or the call of the core's function, lies in a function of the sketch (prev: a call
      // optimised to a jump leaves no return address). Done by a library, it is "a library's pin".
      let last = 0, prev = 0, news = 0;
      const own = new Uint8Array(words + 1), hooked = new Uint8Array(words + 1);
      if (D) dbg.funcs.forEach(f => { if (f.l > 0) own.fill(1, f.a >> 1, Math.min(words, f.e >> 1)); }); else own.fill(1);
      const mine = pc => own[pc] === 1;
      const PLAIN = new Set(["out", "in", "pullup", "dw", "din"]);
      const note = (p, what, own) => { if (!p) return; if (PLAIN.has(what) && !own) { if (what === "dw") return; what = "lib"; } if (host.note(p.key, what, where())) news = cpu.cycles; };
      const where = () => { if (!D) return 0; const l = lineAt(cpu.pc * 2); if (l) return l; for (const c of callers()) if (c.line) return c.line; return last; };
      const called = () => { const sp = spNow(); let r = 0; for (let j = 1; j <= PCW; j++) r = r * 256 + data[sp + j]; return mine(r - 1) || mine(prev); };
      const byNum = n => byKey.get(board.pinOf(n)) || null;
      const T = { ret: -1, sp: 0, adc(input) { if (input.type === A.ADCMuxInputType.SingleEnded && adcKey.has(input.channel)) note(byKey.get(adcKey.get(input.channel)), "ain"); } };
      const core = () => T.ret >= 0;
      // the core's functions: the pin is the first argument (r24), or the second (r22) of a Servo's attach()
      const at = new Map(), on = (name, fn) => { const a = sym[name]; if (a >= 0 && (a >> 1) < words) { at.set(a >> 1, fn); hooked[a >> 1] = 1; } };
      const ddr = p => (data[chip.ports[p.l].DDR] >> p.bit) & 1;
      pins.forEach(p => { p.l = Object.keys(chip.ports).find(l => cpu.gpioByPort[chip.ports[l].PORT] === p.port); });
      on("pinMode", () => note(byNum(data[24]), data[22] === 1 ? "out" : data[22] === 2 ? "pullup" : "in", called()));
      on("digitalWrite", () => { const p = byNum(data[24]); if (p && !ddr(p)) note(p, "dw", called()); });
      on("digitalRead", () => note(byNum(data[24]), "din", called()));
      on("analogWrite", () => note(byNum(data[24]), "pwm"));
      on("_Z4tonehjm", () => note(byNum(data[24]), "tone"));
      on("_ZN5Servo6attachEi", () => note(byNum(data[22]), "servo")); on("_ZN5Servo6attachEiii", () => note(byNum(data[22]), "servo"));
      // the pins' registers, written outside those functions
      const pinReg = new Map();
      Object.keys(chip.ports).forEach(l => {
        const cfg = chip.ports[l], port = cpu.gpioByPort[cfg.PORT], bitPin = b => byPort.get(cfg.PORT * 8 + b) || null;
        pinReg.set(cfg.PIN, bitPin);
        const hd = cpu.writeHooks[cfg.DDR], hp = cpu.writeHooks[cfg.PORT];
        cpu.writeHooks[cfg.DDR] = (v, o, a, m) => { if (!core()) for (let b = 0; b < 8; b++) if ((v & ~o) >> b & 1) note(bitPin(b), "out", mine(cpu.pc)); return hd(v, o, a, m); };
        cpu.writeHooks[cfg.PORT] = (v, o, a, m) => { if (!core()) for (let b = 0; b < 8; b++) if (((v & ~o & ~data[cfg.DDR]) >> b) & 1) note(bitPin(b), "pullup", mine(cpu.pc)); return hp(v, o, a, m); };
        // a timer's output on a pin
        const ov = port.timerOverridePin.bind(port);
        port.timerOverridePin = (b, mode) => { if (mode) note(bitPin(b), "pwm"); return ov(b, mode); };
        // the pin interrupts' masks
        (cfg.externalInterrupts || []).forEach((q, b) => { if (!q) return; const h = cpu.writeHooks[q.EIMSK]; cpu.writeHooks[q.EIMSK] = (v, o, a, m) => { if ((v & ~o) >> q.index & 1) note(bitPin(b), "irq"); return h ? h(v, o, a, m) : false; }; });
        const pc = cfg.pinChange; if (pc) { const h = cpu.writeHooks[pc.PCMSK]; cpu.writeHooks[pc.PCMSK] = (v, o, a, m) => { for (let b = 0; b < 8; b++) if (((v & ~o & pc.mask) >> b) & 1) note(bitPin(b + (pc.offset || 0)), "irq"); return h ? h(v, o, a, m) : false; }; }
      });
      if (chip.twi) { const W = chip.twi.TWCR, h = cpu.writeHooks[W]; cpu.writeHooks[W] = (v, o, a, m) => { if (v & 4 & ~o) { note(sda, "sda"); note(scl, "scl"); } return h ? h(v, o, a, m) : false; }; }
      // a PIN register read by the sketch's own code: the bits the next instruction looks at
      function peek(pc) {
        const op = prog[pc]; let reg = -1, d = -1, len = 1;
        if ((op & 0xfd00) === 0x9900) { const f = pinReg.get(((op >> 3) & 31) + 0x20); if (f) note(f(op & 7), "din", true); return; }       // sbic, sbis
        if ((op & 0xf800) === 0xb000) { reg = (((op >> 5) & 0x30) | (op & 15)) + 0x20; d = (op >> 4) & 31; }                             // in
        else if ((op & 0xfe0f) === 0x9000) { reg = prog[pc + 1]; d = (op >> 4) & 31; len = 2; }                                         // lds
        const f = reg >= 0 ? pinReg.get(reg) : null; if (!f) return;
        const nx = prog[pc + len]; let mask = 0;
        if ((nx & 0xfc08) === 0xfc00 && ((nx >> 4) & 31) === d) mask = 1 << (nx & 7);                                                     // sbrc, sbrs
        else if ((nx & 0xf000) === 0x7000 && ((nx >> 4) & 15) + 16 === d) mask = ((nx >> 4) & 0xf0) | (nx & 15);                         // andi
        else if ((nx & 0xfc00) === 0x2000 && ((nx >> 4) & 31) === d) mask = data[((nx >> 5) & 16) | (nx & 15)];                          // and with a register
        for (let b = 0; b < 8; b++) if ((mask >> b) & 1) note(f(b), "din", true);
      }
      tracing = T;
      const most = cpu.cycles + seconds * F, t0 = Date.now(), top = sym.$ramTop || 0;
      let low = spNow() || data.length - 1, n = 0, seen = cpu.cycles; const QUIET = 0.06 * F;
      try {
        while (cpu.cycles < most && !run.error) {
          if ((++n & 4095) === 0 && Date.now() - t0 > budget) break;
          if (asleep >= 0) {
            inputs();
            const ev = cpu.nextClockEvent, due = cpu.interruptsEnabled && cpu.nextInterrupt >= 0;
            if (!due) { if (!ev) break; if (ev.cycles > cpu.cycles) cpu.cycles = ev.cycles; }
            cpu.tick(); if (cpu.pc !== sleepPc) sleepOut();
            continue;
          }
          const pc = cpu.pc;
          if (mark && mark[pc]) last = mark[pc];
          if (pc === aLoop) { entries++; if (entries > 24 && cpu.cycles - news > QUIET) break; }       // nothing new for a while: that was all
          else if (pc === aDelay) data[22] = data[23] = data[24] = data[25] = 0;
          if (T.ret >= 0) { if (pc === T.ret && spNow() > T.sp) T.ret = -1; }
          else {
            if (hooked[pc]) { at.get(pc)(); const sp = spNow(); let r = 0; for (let j = 1; j <= PCW; j++) r = r * 256 + data[sp + j]; T.ret = r; T.sp = sp; }
            else if (own[pc]) peek(pc);
          }
          prev = pc;
          if (hasSleep && prog[pc] === 0x9588 && sleeps()) { step1(cpu); sleepIn(sleepMode()); continue; }
          step1(cpu); cpu.tick();
          const sp = data[93] | (data[94] << 8); if (sp && sp < low) low = sp;
          if (dirty) sync();
          if (cpu.cycles - seen > 2000) { seen = cpu.cycles; inputs(); }
          if (run.reset || cpu.pc >= words) break;
        }
      } catch (e) { if (e !== STALE) throw e; }
      tracing = null;
      // the serial ports that were begun, on their pins
      ports.forEach((po, k) => { const u = (board.uarts || {})[k]; if (po && po.baud > 0 && u && !po.usb) { if (u[0]) host.note(u[0], "rx", 0); if (u[1]) host.note(u[1], "tx", 0); } });
      return { t: cpu.cycles / F, loops: Math.max(0, entries - 1), stack: top ? { free: low + 1 - top, low, top } : null };
    };
    return run;
  }

  // What the built program does with the pins: { ok, pins: Map(key → { roles: Set, lines: Map(role → line) }), t,
  // loops, stack: { free } | null }. prog: { hex, sym, dbg }. The inputs change as the run goes (a button pressed and
  // let go, an analogue input that wanders), so the code behind a digitalRead() is reached.
  const usesCache = new Map();
  function uses(prog, board, opts) {
    opts = opts || {};
    const ck = board.id + "\n" + prog.hex.length + "\n" + prog.hex.slice(0, 64) + prog.hex.slice(-4096);
    if (!opts.fresh && usesCache.has(ck)) return usesCache.get(ck);
    const out = { ok: false, built: true, pins: new Map(), t: 0, loops: 0, stack: null, error: null };
    const c = compile(prog, board);
    if (c.ok) {
      const order = new Map(board.pins.map((p, i) => [p.key, i])), vcc = board.elec.vcc; let run = null;
      const now = () => (run ? run.$.t : 0), s = {};
      const note = (k, what, line) => { if (!k) return false; let p = out.pins.get(k); if (!p) out.pins.set(k, p = { roles: new Set(), lines: new Map() }); const fresh = !p.roles.has(what); p.roles.add(what); if (line && !p.lines.has(what)) p.lines.set(what, line); return fresh; };
      const host = { dry: true, note, use: (k, what) => note(k, what, 0), mode() {}, write() {}, latch() {}, pwm() {}, dac() {}, burst() {}, power() {}, stop() {}, uart() {}, level: () => 0, store: (n, mk) => s[n] || (s[n] = mk()),
        // a button's two states in turn, each pin at its own moments; an I²C line is let go (high)
        read(k) { const p = out.pins.get(k); if (p && (p.roles.has("sda") || p.roles.has("scl"))) return 1; return (Math.floor(now() / 0.004 + (order.get(k) || 0) * 0.37) & 1) ^ 1; },
        volts(k) { return vcc * (0.5 + 0.45 * Math.sin(now() * 230 + (order.get(k) || 0))); }, vcc: () => vcc, aref: () => vcc };
      try { run = c.start(host); const r = run.trace(opts.time || 4, opts.budget || 300); out.ok = true; out.t = r.t; out.loops = r.loops; out.stack = r.stack; if (run.error) out.stopped = run.error; }
      catch (e) { out.error = { line: 0, msg: String(e && e.message || e) }; }
      // a library's pin that has a job with a name (a bus, a servo, PWM …) is that job's
      out.pins.forEach(p => { if (p.roles.has("in") || p.roles.has("pullup")) p.roles.delete("din"); if (p.roles.has("out")) p.roles.delete("dw"); if (p.roles.size > 1) p.roles.delete("lib"); });
    } else out.error = c.errors[0] || null;
    if (usesCache.size > 20) usesCache.clear();
    usesCache.set(ck, out); return out;
  }

  // what a board runs when nothing was chosen for it: the built program, unless Settings say the sketch
  // (params.exact: true or false is the choice made for this board in the Code tab)
  const wants = p => (p && typeof p.exact === "boolean" ? p.exact : !(root.CadSettings && root.CadSettings.get("mcuExact") === false));
  // boards (part ids) that run their sketch in the interpreter for now, whatever is chosen: the Code tab puts a
  // board here while it has breakpoints, or when the compiler could not be reached
  const hold = new Set();
  // what a board did as a USB keyboard and mouse (a run's hid), as lines to read: what was typed, line by line, the
  // mouse's steps in a row added up, a button pressed and let go at once as a click
  function hidText(list, times) {
    const rows = [];   // { t, k, s | x, y | n }
    for (const q of list || []) {
      const last = rows[rows.length - 1];
      if (q.k === "key") { if (last && last.k === "key" && !last.s.endsWith("\n")) last.s += q.s; else rows.push({ t: q.t, k: "key", s: q.s }); }
      else if (q.k === "move") { if (last && last.k === "move") { last.x += q.x; last.y += q.y; } else rows.push({ t: q.t, k: "move", x: q.x, y: q.y }); }
      else if (q.k === "wheel") { if (last && last.k === "wheel") last.n += q.n; else rows.push({ t: q.t, k: "wheel", n: q.n }); }
      else if (q.k === "btn") { if (!q.on && last && last.k === "btn" && last.on === 1 && last.s === q.s) last.on = 2; else rows.push({ t: q.t, k: "btn", s: q.s, on: q.on ? 1 : 0 }); }
      else rows.push({ t: q.t, k: "raw", s: q.s });
    }
    const way = (n, pos, neg) => (n ? `${Math.abs(n)} ${n > 0 ? pos : neg}` : "");
    return rows.map(r => (times ? `[${r.t.toFixed(3)} s] ` : "") + (r.k === "key" ? "Keyboard: " + r.s.replace(/\n$/, "")
      : r.k === "move" ? "Mouse: moved " + ([way(r.x, "right", "left"), way(r.y, "down", "up")].filter(Boolean).join(", ") || "there and back")
        : r.k === "wheel" ? "Mouse: wheel " + (way(r.n, "up", "down") || "there and back")
          : r.k === "btn" ? `Mouse: ${r.s} ${r.on === 2 ? "click" : r.on ? "button pressed" : "button released"}` : "USB: " + r.s)).join("\n");
  }

  root.McuAvr = { can, key, compile, parseHex, KIND, wants, hold, uses, hidText };
})(typeof window !== "undefined" ? window : globalThis);
