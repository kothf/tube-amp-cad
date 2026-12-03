/* Uploading a program to a real board over USB (Web Serial), as the Arduino IDE's Upload does.

     McuFlash.parseHex(text)            Intel HEX → { data: Uint8Array, start, size } (gaps filled with 0xFF)
     McuFlash.pages(image, pageSize)    the image cut into the chip's flash pages
     McuFlash.stk500(port, image, chip, onStep)
                                        the bootloader of the UNO and the Nano (optiboot and the old ATmegaBOOT):
                                        reset by DTR, sync, check the chip's signature, write page by page, read
                                        back and compare, leave
     McuFlash.stk500v2(port, image, chip, onStep)
                                        the bootloader of the Mega 2560 (stk500boot): framed messages with a
                                        sequence number and a checksum
     McuFlash.avr109(port, image, chip, onStep)
                                        the bootloader of the Leonardo and the Micro (Caterina), on its own USB port
     McuFlash.touch(serialPort)         the Leonardo's way into its bootloader: the port opened at 1200 baud and closed
     McuFlash.bootPort(serial, serialPort, opts)
                                        touch, then the port the bootloader comes up on (another USB device)
     McuFlash.open(serialPort, baud)    a Web Serial port wrapped into what these talk to

   The port stk500 needs: write(bytes), read(n, ms) → Uint8Array of exactly n bytes or a rejection by time,
   signals({ dtr, rts }), flush(). No DOM in here; the tests give it a bootloader written in JavaScript. */
(function (root) {
  "use strict";

  // what the bootloader needs to know of a chip: its signature, page size (bytes), the flash the sketch may take
  // (the bootloader's part taken off) and the bootloader's speed
  const CHIPS = {
    atmega328p: { name: "ATmega328P", sig: [0x1e, 0x95, 0x0f], page: 128, flash: 32256, baud: 115200 },
    atmega328pOld: { name: "ATmega328P (old bootloader)", sig: [0x1e, 0x95, 0x0f], page: 128, flash: 30720, baud: 57600 },
    atmega168: { name: "ATmega168", sig: [0x1e, 0x94, 0x06], page: 128, flash: 14336, baud: 19200 },
    atmega2560: { name: "ATmega2560", sig: [0x1e, 0x98, 0x01], page: 256, flash: 253952, baud: 115200 },
    atmega32u4: { name: "ATmega32U4", sig: [0x1e, 0x95, 0x87], page: 128, flash: 28672, baud: 57600 }
  };

  class FlashError extends Error { constructor(message, why) { super(message); this.name = "FlashError"; this.why = why || ""; } }

  function parseHex(text) {
    const chunks = []; let base = 0, end = false, lineNo = 0, lo = Infinity, hi = 0;
    for (const raw of String(text || "").split(/\r?\n/)) {
      lineNo++; const line = raw.trim(); if (!line) continue;
      if (end) throw new FlashError(`Line ${lineNo}: there is data after the end record`, "hex");
      if (line[0] !== ":" || line.length < 11 || line.length % 2 === 0 || /[^0-9a-f]/i.test(line.slice(1))) throw new FlashError(`Line ${lineNo} is not an Intel HEX record`, "hex");
      const b = new Uint8Array((line.length - 1) / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(line.substr(1 + 2 * i, 2), 16);
      const n = b[0], addr = (b[1] << 8) | b[2], type = b[3];
      if (b.length !== n + 5) throw new FlashError(`Line ${lineNo}: the record's length does not match its count`, "hex");
      let sum = 0; for (const x of b) sum = (sum + x) & 255;
      if (sum) throw new FlashError(`Line ${lineNo}: the checksum is wrong (the file is damaged)`, "hex");
      if (type === 0) { const at = base + addr; chunks.push({ at, bytes: b.subarray(4, 4 + n) }); lo = Math.min(lo, at); hi = Math.max(hi, at + n); }
      else if (type === 1) end = true;
      else if (type === 2) base = ((b[4] << 8) | b[5]) << 4;
      else if (type === 4) base = (((b[4] << 8) | b[5]) << 16) >>> 0;
      else if (type !== 3 && type !== 5) throw new FlashError(`Line ${lineNo}: record type ${type} is not known`, "hex");
    }
    if (!chunks.length) throw new FlashError("The file holds no program", "hex");
    const data = new Uint8Array(hi - lo).fill(0xff); chunks.forEach(c => data.set(c.bytes, c.at - lo));
    return { data, start: lo, size: hi - lo };
  }

  // the image in pages of the chip: [{ addr (bytes), bytes (pageSize long, padded with 0xFF) }]; empty pages left out
  function pages(image, pageSize) {
    const out = [], first = Math.floor(image.start / pageSize) * pageSize, last = image.start + image.size;
    for (let a = first; a < last; a += pageSize) {
      const p = new Uint8Array(pageSize).fill(0xff); let any = false;
      for (let i = 0; i < pageSize; i++) { const k = a + i - image.start; if (k >= 0 && k < image.size) { p[i] = image.data[k]; if (p[i] !== 0xff) any = true; } }
      if (any) out.push({ addr: a, bytes: p });
    }
    return out;
  }

  const STK = { OK: 0x10, INSYNC: 0x14, EOP: 0x20, GET_SYNC: 0x30, ENTER: 0x50, LEAVE: 0x51, LOAD_ADDR: 0x55, PROG_PAGE: 0x64, READ_PAGE: 0x74, READ_SIGN: 0x75 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const hex2 = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join(" ");

  // one command: the bytes, then INSYNC, `n` bytes of answer, OK
  async function cmd(port, bytes, n, ms) {
    await port.write(Uint8Array.from([...bytes, STK.EOP]));
    const a = await port.read(n + 2, ms || 1000);
    if (a[0] !== STK.INSYNC || a[n + 1] !== STK.OK) throw new FlashError(`The bootloader answered ${hex2(a)} where ${hex2([STK.INSYNC])} … ${hex2([STK.OK])} was expected`, "sync");
    return a.subarray(1, n + 1);
  }

  /* The whole upload. onStep({ step: "reset" | "sync" | "write" | "verify" | "done", done, total }) for the
     progress line; opts.wait = ms a step may take (tests make it short), opts.verify = false skips the reading back. */
  async function stk500(port, image, chip, onStep, opts) {
    const o = opts || {}, say = onStep || (() => {}), pg = pages(image, chip.page), top = image.start + image.size;
    if (top > chip.flash) throw new FlashError(`The program is ${top} bytes and the ${chip.name} holds ${chip.flash}: it does not fit`, "size");
    // the reset: DTR (and RTS, for the clones that wire that one) through the board's capacitor
    say({ step: "reset" });
    await port.signals({ dtr: false, rts: false }); await sleep(o.resetMs ?? 250);
    await port.signals({ dtr: true, rts: true }); await sleep(o.bootMs ?? 60);
    say({ step: "sync" });
    let synced = false;
    for (let i = 0; i < (o.tries ?? 8) && !synced; i++) {
      await port.flush();
      try { await cmd(port, [STK.GET_SYNC], 0, o.syncMs ?? 250); synced = true; } catch (e) { if (!(e instanceof FlashError) && e.name !== "TimeoutError") throw e; }
    }
    if (!synced) throw new FlashError("The board does not answer: no bootloader at this speed on this port", "nosync");
    const sig = await cmd(port, [STK.READ_SIGN], 3, o.wait);
    sameChip(sig, chip);
    await cmd(port, [STK.ENTER], 0, o.wait);
    const load = a => cmd(port, [STK.LOAD_ADDR, (a >> 1) & 255, (a >> 9) & 255], 0, o.wait);   // the address counts words
    for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      await cmd(port, [STK.PROG_PAGE, chip.page >> 8, chip.page & 255, 0x46, ...pg[i].bytes], 0, o.wait);
      say({ step: "write", done: i + 1, total: pg.length });
    }
    if (o.verify !== false) for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      const back = await cmd(port, [STK.READ_PAGE, chip.page >> 8, chip.page & 255, 0x46], chip.page, o.wait);
      for (let k = 0; k < chip.page; k++) if (back[k] !== pg[i].bytes[k])
        throw new FlashError(`The board read back another byte at 0x${(pg[i].addr + k).toString(16)} than was written (0x${back[k].toString(16)} for 0x${pg[i].bytes[k].toString(16)})`, "verify");
      say({ step: "verify", done: i + 1, total: pg.length });
    }
    await cmd(port, [STK.LEAVE], 0, o.wait);
    say({ step: "done", bytes: image.size, pages: pg.length });
    return { bytes: image.size, pages: pg.length, sig: Array.from(sig) };
  }

  const isTimeout = e => e instanceof FlashError || (e && e.name === "TimeoutError");
  const verifyErr = (addr, got, want) => new FlashError(`The board read back another byte at 0x${addr.toString(16)} than was written (0x${got.toString(16)} for 0x${want.toString(16)})`, "verify");
  const fits = (image, chip) => { const top = image.start + image.size; if (top > chip.flash) throw new FlashError(`The program is ${top} bytes and the ${chip.name} holds ${chip.flash}: it does not fit`, "size"); };
  function sameChip(sig, chip) { if (sig.some((x, i) => x !== chip.sig[i])) { const e = new FlashError(`The chip on the port says ${hex2(sig)}; ${/^[AEIOU]/.test(chip.name) ? "an" : "a"} ${chip.name} says ${hex2(chip.sig)}. Another board is chosen on the sheet than is plugged in`, "signature"); e.sig = Array.from(sig); throw e; } }

  /* ---- STK500v2, as the Mega 2560's bootloader (stk500boot.c) speaks it ----
     A message: 1B, sequence number, length (2 bytes, high first), 0E, the body, the XOR of all before. The answer
     comes in the same frame with the same number; its body starts with the command and a status (0 = done).
     The bootloader erases one page per write command, counting from page 0 whatever the address says, so the
     pages go to it in order from 0 without one left out. */
  const V2 = { START: 0x1b, TOKEN: 0x0e, SIGN_ON: 0x01, LOAD_ADDR: 0x06, ENTER: 0x10, LEAVE: 0x11, PROG_FLASH: 0x13, READ_FLASH: 0x14, READ_SIGN: 0x1b, SPI_MULTI: 0x1d };
  function v2frame(seq, body) {
    const m = new Uint8Array(body.length + 6); m[0] = V2.START; m[1] = seq; m[2] = body.length >> 8; m[3] = body.length & 255; m[4] = V2.TOKEN; m.set(body, 5);
    let x = 0; for (let i = 0; i < m.length - 1; i++) x ^= m[i]; m[m.length - 1] = x; return m;
  }
  async function v2recv(port, seq, ms) {
    const until = Date.now() + ms, left = () => Math.max(1, until - Date.now());
    for (;;) {
      const b = await port.read(1, left()); if (b[0] !== V2.START) continue;      // anything before a frame's start is skipped
      const h = await port.read(4, left()); if (h[3] !== V2.TOKEN) continue;
      const n = (h[1] << 8) | h[2], rest = await port.read(n + 1, left());
      let x = V2.START; for (const y of h) x ^= y; for (let i = 0; i < n; i++) x ^= rest[i];
      if (x !== rest[n]) throw new FlashError("An answer of the bootloader came damaged (its checksum is wrong)", "sync");
      if (h[0] !== seq) continue;                                                // an answer to an earlier try
      return rest.subarray(0, n);
    }
  }
  async function stk500v2(port, image, chip, onStep, opts) {
    const o = opts || {}, say = onStep || (() => {}), wait = o.wait || 1000;
    fits(image, chip);
    // every page from 0 to the program's end, the empty ones too (see above)
    const pg = [], top = image.start + image.size;
    for (let a = 0; a < top; a += chip.page) { const p = new Uint8Array(chip.page).fill(0xff); for (let i = 0; i < chip.page; i++) { const k = a + i - image.start; if (k >= 0 && k < image.size) p[i] = image.data[k]; } pg.push({ addr: a, bytes: p }); }
    let seq = 0;
    const cmd = async (body, ms) => {
      seq = (seq + 1) & 255; await port.write(v2frame(seq, body));
      const a = await v2recv(port, seq, ms || wait);
      if (a[0] !== body[0] || a[1] !== 0) throw new FlashError(`The bootloader refused command 0x${body[0].toString(16)} (it answered ${hex2(a.subarray(0, 2))})`, "sync");
      return a;
    };
    say({ step: "reset" });
    await port.signals({ dtr: false, rts: false }); await sleep(o.resetMs ?? 250);
    await port.signals({ dtr: true, rts: true }); await sleep(o.bootMs ?? 60);
    say({ step: "sync" });
    let synced = false;
    for (let i = 0; i < (o.tries ?? 8) && !synced; i++) {
      await port.flush(); seq = 0;                                               // the bootloader always takes number 1
      try { await cmd([V2.SIGN_ON], o.syncMs ?? 300); synced = true; } catch (e) { if (!isTimeout(e)) throw e; }
    }
    if (!synced) throw new FlashError("The board does not answer: no bootloader at this speed on this port", "nosync");
    const sig = [];
    // the signature: the bootloader's own command for it, as today's avrdude asks; the older way if it is refused
    for (let i = 0; i < 3; i++) {
      let a; try { a = (await cmd([V2.READ_SIGN, 4, 0x30, 0, i, 0]))[2]; } catch (e) { if (!(e instanceof FlashError)) throw e; a = (await cmd([V2.SPI_MULTI, 4, 4, 0, 0x30, 0, i, 0]))[5]; }
      sig.push(a);
    }
    sameChip(sig, chip);
    await cmd([V2.ENTER, 200, 100, 25, 32, 0, 0x53, 3, 0xac, 0x53, 0, 0]);
    // the address counts words; the top bit says "beyond 64 k words", which chips of the Mega's size need
    const load = a => { const w = a >> 1; return cmd([V2.LOAD_ADDR, 0x80 | ((w >>> 24) & 0x7f), (w >> 16) & 255, (w >> 8) & 255, w & 255]); };
    for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      await cmd([V2.PROG_FLASH, chip.page >> 8, chip.page & 255, 0xc1, 10, 0x40, 0x4c, 0x20, 0, 0, ...pg[i].bytes]);
      say({ step: "write", done: i + 1, total: pg.length });
    }
    if (o.verify !== false) for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      const back = await cmd([V2.READ_FLASH, chip.page >> 8, chip.page & 255, 0x20]);
      for (let k = 0; k < chip.page; k++) if (back[2 + k] !== pg[i].bytes[k]) throw verifyErr(pg[i].addr + k, back[2 + k], pg[i].bytes[k]);
      say({ step: "verify", done: i + 1, total: pg.length });
    }
    await cmd([V2.LEAVE, 1, 1]);
    say({ step: "done", bytes: image.size, pages: pg.length });
    return { bytes: image.size, pages: pg.length, sig: Array.from(sig) };
  }

  /* ---- AVR109, as the Leonardo's and the Micro's bootloader (Caterina) speaks it ----
     One letter a command, the answer a carriage return or the bytes asked for. The port is the bootloader's own
     USB port: no reset from here (see bootPort). A page write erases its page first. */
  async function avr109(port, image, chip, onStep, opts) {
    const o = opts || {}, say = onStep || (() => {}), wait = o.wait || 1000, pg = pages(image, chip.page);
    fits(image, chip);
    const ask = async (bytes, n, ms) => { await port.write(Uint8Array.from(bytes)); return port.read(n, ms || wait); };
    const done = async (bytes, what) => { const a = await ask(bytes, 1); if (a[0] !== 13) throw new FlashError(`The bootloader refused ${what} (it answered ${hex2(a)})`, "sync"); };
    const ch = c => c.charCodeAt(0);
    say({ step: "sync" });
    let id = null;
    for (let i = 0; i < (o.tries ?? 5) && !id; i++) {
      await port.flush();
      try { id = await ask([ch("S")], 7, o.syncMs ?? 400); } catch (e) { if (!isTimeout(e)) throw e; }
    }
    if (!id) throw new FlashError("The board's bootloader does not answer on this port", "nosync");
    const block = await ask([ch("b")], 3);
    if (block[0] !== ch("Y") || ((block[1] << 8) | block[2]) < chip.page) throw new FlashError(`The bootloader "${String.fromCharCode(...id)}" does not take whole pages: it is not the Leonardo's`, "sync");
    const sig = Array.from(await ask([ch("s")], 3)).reverse();                    // it sends the last byte first
    sameChip(sig, chip);
    await done([ch("P")], "to start");
    const load = a => done([ch("A"), (a >> 9) & 255, (a >> 1) & 255], "an address");   // in words, high byte first
    for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      await done([ch("B"), chip.page >> 8, chip.page & 255, ch("F"), ...pg[i].bytes], "a page");
      say({ step: "write", done: i + 1, total: pg.length });
    }
    if (o.verify !== false) for (let i = 0; i < pg.length; i++) {
      await load(pg[i].addr);
      const back = await ask([ch("g"), chip.page >> 8, chip.page & 255, ch("F")], chip.page);
      for (let k = 0; k < chip.page; k++) if (back[k] !== pg[i].bytes[k]) throw verifyErr(pg[i].addr + k, back[k], pg[i].bytes[k]);
      say({ step: "verify", done: i + 1, total: pg.length });
    }
    await done([ch("L")], "to finish");
    await done([ch("E")], "to start the sketch");
    say({ step: "done", bytes: image.size, pages: pg.length });
    return { bytes: image.size, pages: pg.length, sig: Array.from(sig) };
  }

  // The Leonardo's sketch watches its USB port: opened at 1200 baud and closed, the board restarts into its bootloader
  async function touch(serialPort) {
    await serialPort.open({ baudRate: 1200 });
    try { await serialPort.setSignals({ dataTerminalReady: false }); } catch (e) { /* some drivers have no such line */ }
    await serialPort.close();
  }

  /* ---- which board is on the port ----
     Two things tell: the USB ids of the port (a board with its own USB chip names itself; a clone's USB bridge
     names only the bridge) and the chip's signature, which the bootloader gives. */
  // signature → the chip and the boards of the sheet (mcu-boards.js ids) that carry it
  const SIGS = { "1e950f": ["ATmega328P", ["uno", "nano", "promini5", "promini3"]], "1e9514": ["ATmega328", ["uno", "nano", "promini5", "promini3"]], "1e9516": ["ATmega328PB", []],
    "1e9406": ["ATmega168", []], "1e940b": ["ATmega168P", []], "1e9801": ["ATmega2560", ["mega"]], "1e9703": ["ATmega1280", []], "1e9587": ["ATmega32U4", ["leonardo", "micro"]] };
  const sigKey = sig => Array.from(sig, x => x.toString(16).padStart(2, "0")).join("");
  const chipOf = sig => { const q = SIGS[sigKey(sig)]; return q ? { name: q[0], boards: q[1], sig: hex2(sig) } : { name: "", boards: [], sig: hex2(sig) }; };
  // USB vendor:product → the board (boards: the sheet's ids it can be), or a USB-serial bridge (boards: null, any board may sit behind)
  const ARD = { "0043": ["Arduino UNO R3", ["uno"]], "0001": ["Arduino UNO", ["uno"]], "0243": ["Arduino UNO R3", ["uno"]], "0042": ["Arduino Mega 2560 R3", ["mega"]], "0010": ["Arduino Mega 2560", ["mega"]], "0242": ["Arduino Mega 2560 R3", ["mega"]],
    "8036": ["Arduino Leonardo", ["leonardo"]], "0036": ["Arduino Leonardo (bootloader)", ["leonardo"]], "8037": ["Arduino Micro", ["micro"]], "0037": ["Arduino Micro (bootloader)", ["micro"]],
    "0058": ["Arduino Nano Every", []], "0069": ["Arduino UNO R4 Minima", []], "1002": ["Arduino UNO R4 WiFi", []], "003d": ["Arduino Due", []], "804d": ["Arduino Zero", []] };
  const BRIDGE = { "1a86:7523": "CH340", "1a86:5523": "CH341", "1a86:55d4": "CH9102", "10c4:ea60": "CP210x", "0403:6001": "FT232R", "0403:6015": "FT231X", "067b:2303": "PL2303" };
  function usbBoard(info) {
    if (!info || info.usbVendorId === undefined) return null;
    const h = x => (x || 0).toString(16).padStart(4, "0"), v = h(info.usbVendorId), p = h(info.usbProductId), id = `${v}:${p}`;
    if (v === "2341" || v === "2a03") { const q = ARD[p]; return q ? { id, name: q[0], boards: q[1], bridge: false } : { id, name: "an Arduino board", boards: null, bridge: false }; }
    if (BRIDGE[id]) return { id, name: `${BRIDGE[id]} USB-serial bridge`, boards: null, bridge: true };
    if (v === "303a") return { id, name: "an Espressif (ESP32) board", boards: [], bridge: false };
    if (v === "2e8a") return { id, name: "a Raspberry Pi Pico", boards: [], bridge: false };
    return { id, name: "", boards: null, bridge: false };
  }
  /* Ask a board behind a USB-serial bridge what it is, when the upload got no answer: the bootloaders of the
     other boards are tried in turn (reset, sync, signature, leave). serialPort is closed here; tried = what the
     upload itself asked, { proto, baud }. Gives { proto, baud, sig, chip } or null. */
  async function probe(serialPort, tried, opts) {
    const o = opts || {}, ways = [["stk500", 115200], ["stk500", 57600], ["stk500v2", 115200]].filter(w => !(tried && w[0] === tried.proto && w[1] === tried.baud));
    for (const [proto, baud] of ways) {
      let p = null;
      try {
        p = await open(serialPort, baud);
        await p.signals({ dtr: false, rts: false }); await sleep(o.resetMs ?? 250);
        await p.signals({ dtr: true, rts: true }); await sleep(o.bootMs ?? 60);
        let sig = null;
        if (proto === "stk500") {
          for (let i = 0; i < (o.tries ?? 5) && !sig; i++) { await p.flush(); try { await cmd(p, [STK.GET_SYNC], 0, o.syncMs ?? 250); sig = Array.from(await cmd(p, [STK.READ_SIGN], 3, o.wait)); await cmd(p, [STK.LEAVE], 0, o.wait).catch(() => {}); } catch (e) { if (!isTimeout(e)) throw e; sig = null; } }
        } else {
          let seq = 0;
          const c2 = async (body, ms) => { seq = (seq + 1) & 255; await p.write(v2frame(seq, body)); const a = await v2recv(p, seq, ms || o.wait || 1000); if (a[0] !== body[0] || a[1] !== 0) throw new FlashError("refused", "sync"); return a; };
          for (let i = 0; i < (o.tries ?? 5) && !sig; i++) {
            await p.flush(); seq = 0;
            try { await c2([V2.SIGN_ON], o.syncMs ?? 300); sig = []; for (let k = 0; k < 3; k++) { let a; try { a = (await c2([V2.READ_SIGN, 4, 0x30, 0, k, 0]))[2]; } catch (e) { if (!(e instanceof FlashError)) throw e; a = (await c2([V2.SPI_MULTI, 4, 4, 0, 0x30, 0, k, 0]))[5]; } sig.push(a); } await c2([V2.LEAVE, 1, 1]).catch(() => {}); }
            catch (e) { if (!isTimeout(e)) throw e; sig = null; }
          }
        }
        if (sig && sig[0] === 0x1e) return { proto, baud, sig, chip: chipOf(sig) };
      } catch (e) { /* this way gave nothing: the next one */ }
      finally { if (p) await p.close(); }
    }
    return null;
  }

  /* From the port of the running sketch to the port of the bootloader. The bootloader is another USB device, so
     the browser shows it as another port, and one the page may not have been let to yet:
       - the port the page already knows that appears after the touch is taken as it comes;
       - else opts.pick() is called once the sketch's port is gone: the page shows its button, and the promise
         it returns gives the port the user chose (the browser asks for a click before its port list);
       - a port that stays where it was (a board already in its bootloader after two presses of reset, or a
         sketch that does not listen) is returned itself.
     The bootloader waits 8 seconds; opts.waitMs is how long this looks. serial = navigator.serial. */
  async function bootPort(serial, serialPort, opts) {
    const o = opts || {}, before = await serial.getPorts(), until = Date.now() + (o.waitMs ?? 9000), stayMs = o.stayMs ?? 2000, t0 = Date.now();
    await touch(serialPort);
    let picked = null, asked = false, open = false, goneAt = 0;
    for (;;) {
      const now = await serial.getPorts(), fresh = now.find(p => !before.includes(p));
      if (fresh) return fresh;
      if (picked) return picked;
      const here = now.includes(serialPort);
      if (here && Date.now() - t0 > stayMs) return serialPort;
      if (!here && !goneAt) goneAt = Date.now();
      // a port the browser knows comes back within a second or so: the user is asked only after that
      if (!here && !asked && o.pick && Date.now() - goneAt >= (o.askMs ?? 1500)) { asked = true; open = true; Promise.resolve(o.pick()).then(p => { picked = p; open = false; }, () => { open = false; }); }
      // while the user is at the browser's port list the time is theirs (a port chosen late is known the next time)
      if (Date.now() > until + (open ? o.pickMs ?? 60000 : 0)) throw new FlashError("The board went to its bootloader, and no port was chosen for it in time", "noboot");
      await sleep(o.pollMs ?? 150);
    }
  }

  /* A Web Serial port (navigator.serial.requestPort()) as the port above. One reader runs for the port's life
     and feeds a queue; read(n, ms) takes n bytes from it or gives up by time. */
  async function open(serialPort, baud) {
    await serialPort.open({ baudRate: baud, bufferSize: 4096 });
    const reader = serialPort.readable.getReader(), writer = serialPort.writable.getWriter();
    let buf = new Uint8Array(0), wake = null, dead = null;
    (async () => {
      try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (value && value.length) { const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb; if (wake) wake(); } } }
      catch (e) { dead = e; if (wake) wake(); }
    })();
    return {
      write: bytes => writer.write(bytes),
      async read(n, ms) {
        const until = Date.now() + (ms || 1000);
        while (buf.length < n) {
          if (dead) throw new FlashError("The port was closed: the cable was pulled or another program took it", "port");
          const left = until - Date.now();
          if (left <= 0) { const e = new Error(`no answer in ${ms || 1000} ms`); e.name = "TimeoutError"; throw e; }
          await new Promise(r => { wake = r; setTimeout(r, left); }); wake = null;
        }
        const out = buf.subarray(0, n); buf = buf.slice(n); return out;
      },
      signals: s => serialPort.setSignals({ dataTerminalReady: !!s.dtr, requestToSend: !!s.rts }),
      async flush() { buf = new Uint8Array(0); },
      async close() { try { await reader.cancel(); } catch (e) { /* already closed */ } try { reader.releaseLock(); writer.releaseLock(); await serialPort.close(); } catch (e) { /* already closed */ } }
    };
  }

  root.McuFlash = { CHIPS, FlashError, parseHex, pages, stk500, stk500v2, avr109, touch, bootPort, open, STK, V2, chipOf, usbBoard, probe };
})(typeof window !== "undefined" ? window : globalThis);
