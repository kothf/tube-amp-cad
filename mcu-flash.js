/* Uploading a program to a real board over USB (Web Serial), as the Arduino IDE's Upload does.

     McuFlash.parseHex(text)            Intel HEX → { data: Uint8Array, start, size } (gaps filled with 0xFF)
     McuFlash.pages(image, pageSize)    the image cut into the chip's flash pages
     McuFlash.stk500(port, image, chip, onStep)
                                        the bootloader of the UNO and the Nano (optiboot and the old ATmegaBOOT):
                                        reset by DTR, sync, check the chip's signature, write page by page, read
                                        back and compare, leave
     McuFlash.open(serialPort, baud)    a Web Serial port wrapped into what stk500 talks to

   The port stk500 needs: write(bytes), read(n, ms) → Uint8Array of exactly n bytes or a rejection by time,
   signals({ dtr, rts }), flush(). No DOM in here; the tests give it a bootloader written in JavaScript. */
(function (root) {
  "use strict";

  // what the bootloader needs to know of a chip: its signature, page size (bytes), the flash the sketch may take
  // (the bootloader's part taken off) and the bootloader's speed
  const CHIPS = {
    atmega328p: { name: "ATmega328P", sig: [0x1e, 0x95, 0x0f], page: 128, flash: 32256, baud: 115200 },
    atmega328pOld: { name: "ATmega328P (old bootloader)", sig: [0x1e, 0x95, 0x0f], page: 128, flash: 30720, baud: 57600 },
    atmega168: { name: "ATmega168", sig: [0x1e, 0x94, 0x06], page: 128, flash: 14336, baud: 19200 }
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
    if (sig.some((x, i) => x !== chip.sig[i])) throw new FlashError(`The chip on the port says ${hex2(sig)}; a ${chip.name} says ${hex2(chip.sig)}. Another board is chosen on the sheet than is plugged in`, "signature");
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
    return { bytes: image.size, pages: pg.length };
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

  root.McuFlash = { CHIPS, FlashError, parseHex, pages, stk500, open, STK };
})(typeof window !== "undefined" ? window : globalThis);
