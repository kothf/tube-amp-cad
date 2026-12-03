// Uploading over the serial port (mcu-flash.js) against a bootloader written here after optiboot
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

runInThisContext(readFileSync(new URL("../mcu-flash.js", import.meta.url), "utf8"), { filename: "mcu-flash.js" });
const F = globalThis.McuFlash, S = F.STK;

// an Intel HEX file of `bytes` from address `start`, 16 a line
function hexOf(bytes, start = 0) {
  const rec = (addr, type, data) => { const b = [data.length, addr >> 8, addr & 255, type, ...data]; const sum = (-b.reduce((a, x) => a + x, 0)) & 255; return ":" + [...b, sum].map(x => x.toString(16).padStart(2, "0").toUpperCase()).join(""); };
  const L = []; for (let i = 0; i < bytes.length; i += 16) L.push(rec(start + i, 0, bytes.slice(i, i + 16)));
  L.push(rec(0, 1, [])); return L.join("\n") + "\n";
}

// optiboot as far as an upload goes: a chip with flash, in the bootloader only after a reset pulse on DTR
function board({ sig = [0x1e, 0x95, 0x0f], page = 128, size = 32768, deaf = false, rot = -1 } = {}) {
  const flash = new Uint8Array(size).fill(0xff); let inq = [], out = [], addr = 0, boot = false, dtr = false, left = false, waiter = null;
  const answer = (...b) => { out.push(...b); if (waiter) waiter(); };
  function eat() {
    for (;;) {
      if (!inq.length) return;
      const c = inq[0], need = c === S.LOAD_ADDR ? 4 : c === S.PROG_PAGE ? (inq.length >= 4 ? 5 + ((inq[1] << 8) | inq[2]) : 1e9) : c === S.READ_PAGE ? 5 : 2;
      if (inq.length < need) return;
      const m = inq.splice(0, need);
      if (!boot || deaf || m[need - 1] !== S.EOP) continue;
      if (c === S.GET_SYNC || c === S.ENTER) answer(S.INSYNC, S.OK);
      else if (c === S.READ_SIGN) answer(S.INSYNC, ...sig, S.OK);
      else if (c === S.LOAD_ADDR) { addr = (m[1] | (m[2] << 8)) * 2; answer(S.INSYNC, S.OK); }
      else if (c === S.PROG_PAGE) { const n = (m[1] << 8) | m[2]; for (let i = 0; i < n; i++) flash[addr + i] = m[4 + i]; if (rot >= addr && rot < addr + n) flash[rot] ^= 1; answer(S.INSYNC, S.OK); }
      else if (c === S.READ_PAGE) { const n = (m[1] << 8) | m[2]; answer(S.INSYNC, ...flash.subarray(addr, addr + n), S.OK); }
      else if (c === S.LEAVE) { answer(S.INSYNC, S.OK); boot = false; left = true; }
    }
  }
  return {
    flash, page, left: () => left,
    port: {
      async write(b) { inq.push(...b); eat(); },
      async read(n, ms) {
        const until = Date.now() + ms;
        while (out.length < n) { const l = until - Date.now(); if (l <= 0) { const e = new Error("no answer"); e.name = "TimeoutError"; throw e; } await new Promise(r => { waiter = r; setTimeout(r, l); }); waiter = null; }
        return Uint8Array.from(out.splice(0, n));
      },
      async signals(s) { if (s.dtr && !dtr) { boot = true; inq = []; out = []; } dtr = s.dtr; },
      async flush() { out = []; }
    }
  };
}
const FAST = { resetMs: 1, bootMs: 1, syncMs: 20, wait: 200, tries: 3 };
const program = n => Array.from({ length: n }, (_, i) => (i * 7 + 3) & 255);

test("an Intel HEX file is read into one image, gaps filled with FF", () => {
  const img = F.parseHex(hexOf(program(40)));
  assert.equal(img.start, 0); assert.equal(img.size, 40); assert.deepEqual([...img.data], program(40));
  const two = F.parseHex(":020000000C945E\n:02001000AABB89\n:00000001FF\n");
  assert.equal(two.size, 18); assert.equal(two.data[2], 0xff); assert.equal(two.data[16], 0xaa);
});

test("a damaged file is refused with the line", () => {
  assert.throws(() => F.parseHex(":020000000C94CF\n:00000001FF\n"), /Line 1: the checksum is wrong/);
  assert.throws(() => F.parseHex("hello\n"), /Line 1 is not an Intel HEX record/);
  assert.throws(() => F.parseHex(":00000001FF\n"), /holds no program/);
});

test("an extended address record moves what follows (the Mega's upper flash)", () => {
  const img = F.parseHex(":020000021000EC\n:02000000AABB99\n:00000001FF\n");
  assert.equal(img.start, 0x10000); assert.deepEqual([...img.data], [0xaa, 0xbb]);
});

test("the image is cut into the chip's pages and padded", () => {
  const pg = F.pages(F.parseHex(hexOf(program(300))), 128);
  assert.equal(pg.length, 3); assert.deepEqual(pg.map(p => p.addr), [0, 128, 256]);
  assert.equal(pg[2].bytes[43], program(300)[299]); assert.equal(pg[2].bytes[44], 0xff);
});

test("a program is written to the board page by page, read back, and the bootloader left", async () => {
  const b = board(), prog = program(1000), steps = [];
  const r = await F.stk500(b.port, F.parseHex(hexOf(prog)), F.CHIPS.atmega328p, s => steps.push(s.step), FAST);
  assert.deepEqual([...b.flash.subarray(0, 1000)], prog); assert.equal(b.flash[1000], 0xff);
  assert.equal(r.pages, 8); assert.equal(r.bytes, 1000); assert.ok(b.left());
  assert.deepEqual([...new Set(steps)], ["reset", "sync", "write", "verify", "done"]);
});

test("a board that does not answer is said so, not waited for", async () => {
  await assert.rejects(F.stk500(board({ deaf: true }).port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega328p, null, FAST), e => e.why === "nosync" && /does not answer/.test(e.message));
});

test("another chip than the sheet's board is refused before anything is written", async () => {
  const b = board({ sig: [0x1e, 0x98, 0x01] });
  await assert.rejects(F.stk500(b.port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega328p, null, FAST), e => e.why === "signature" && /1e 98 01/.test(e.message));
  assert.ok(b.flash.every(x => x === 0xff));
});

test("a program larger than the chip's flash is refused with both sizes", async () => {
  await assert.rejects(F.stk500(board().port, F.parseHex(hexOf(program(32300))), F.CHIPS.atmega328p, null, FAST), e => e.why === "size" && /32300 bytes .* holds 32256/.test(e.message));
});

test("a byte that reads back wrong fails the upload with its address", async () => {
  await assert.rejects(F.stk500(board({ rot: 200 }).port, F.parseHex(hexOf(program(400))), F.CHIPS.atmega328p, null, FAST), e => e.why === "verify" && /0xc8/.test(e.message));
});

// ---- the Mega 2560's bootloader, after stk500boot.c: framed messages, a sequence number that is 1 or the one it
// expects, and one page erased per write command counted from page 0 (not from the address) ----
function mega({ sig = [0x1e, 0x98, 0x01], size = 262144, deaf = false, rot = -1, old = false } = {}) {
  const V = F.V2, flash = new Uint8Array(size).fill(0x00), page = 256;       // 00 = "never erased": a write without its erase shows
  let out = [], waiter = null, boot = false, dtr = false, left = false, st = 0, seq = 1, len = 0, sum = 0, body = [], address = 0, erase = 0;
  const send = m => { const f = [0x1b, seq, m.length >> 8, m.length & 255, 0x0e, ...m]; f.push(f.reduce((a, x) => a ^ x, 0)); out.push(...f); seq = (seq + 1) & 255; if (waiter) waiter(); };
  function process(m) {
    const c = m[0];
    if (c === V.SIGN_ON) send([c, 0, 8, ...Buffer.from("AVRISP_2")]);
    else if (c === V.READ_SIGN && !old) send([c, 0, sig[Math.min(m[4], 2)], 0]);
    else if (c === V.SPI_MULTI) send([c, 0, 0, m[4], 0, m[4] === 0x30 ? sig[Math.min(m[6], 2)] : 0, 0]);
    else if (c === V.ENTER) send([c, 0]);
    else if (c === V.LEAVE) { send([c, 0]); boot = false; left = true; }
    else if (c === V.LOAD_ADDR) { address = (((m[1] << 24) | (m[2] << 16) | (m[3] << 8) | m[4]) << 1) >>> 0; send([c, 0]); }
    else if (c === V.PROG_FLASH) {
      const n = (m[1] << 8) | m[2];
      if (erase < 253952) { flash.fill(0xff, erase, erase + page); erase += page; }
      for (let i = 0; i < n; i++) flash[address + i] &= m[10 + i];          // flash only clears bits
      if (rot >= address && rot < address + n) flash[rot] ^= 1;
      address += n; send([c, 0]);
    } else if (c === V.READ_FLASH) { const n = (m[1] << 8) | m[2]; send([c, 0, ...flash.subarray(address, address + n), 0]); address += n; }
    else send([c, 0xc0]);
  }
  function eat(c) {
    if (!boot || deaf) return;
    if (st === 0) { if (c === 0x1b) { st = 1; sum = 0x1b; } }
    else if (st === 1) { if (c === 1 || c === seq) { seq = c; st = 2; sum ^= c; } else st = 0; }
    else if (st === 2) { len = c << 8; st = 3; sum ^= c; }
    else if (st === 3) { len |= c; st = 4; sum ^= c; }
    else if (st === 4) { if (c === 0x0e) { st = 5; sum ^= c; body = []; } else st = 0; }
    else if (st === 5) { body.push(c); sum ^= c; if (body.length === len) st = 6; }
    else if (st === 6) { st = 0; if (c === sum) process(body); }
  }
  return {
    flash, left: () => left,
    port: {
      async write(b) { for (const c of b) eat(c); },
      async read(n, ms) {
        const until = Date.now() + ms;
        while (out.length < n) { const l = until - Date.now(); if (l <= 0) { const e = new Error("no answer"); e.name = "TimeoutError"; throw e; } await new Promise(r => { waiter = r; setTimeout(r, l); }); waiter = null; }
        return Uint8Array.from(out.splice(0, n));
      },
      async signals(s) { if (s.dtr && !dtr) { boot = true; st = 0; seq = 1; erase = 0; out = []; } dtr = s.dtr; },
      async flush() { out = []; }
    }
  };
}

test("a Mega 2560 takes a program past 64 k and past 128 k: every page in order, read back, the bootloader left", async () => {
  const b = mega(), prog = program(140000), steps = [];
  for (let i = 3000; i < 3600; i++) prog[i] = 0xff;                           // a stretch of empty pages in the middle
  const r = await F.stk500v2(b.port, F.parseHex(hexOf64(prog)), F.CHIPS.atmega2560, s => steps.push(s.step), FAST);
  assert.deepEqual([...b.flash.subarray(0, 140000)], prog);
  assert.equal(r.pages, Math.ceil(140000 / 256)); assert.equal(r.bytes, 140000); assert.ok(b.left());
  assert.deepEqual([...new Set(steps)], ["reset", "sync", "write", "verify", "done"]);
});
// an Intel HEX file with the extended address records a program past 64 k needs
function hexOf64(bytes) {
  const rec = (addr, type, data) => { const b = [data.length, addr >> 8, addr & 255, type, ...data]; const sum = (-b.reduce((a, x) => a + x, 0)) & 255; return ":" + [...b, sum].map(x => x.toString(16).padStart(2, "0").toUpperCase()).join(""); };
  const L = [];
  for (let i = 0; i < bytes.length; i += 16) { if (i % 65536 === 0) L.push(rec(0, 4, [0, i >> 16])); L.push(rec(i & 65535, 0, bytes.slice(i, i + 16))); }
  L.push(rec(0, 1, [])); return L.join("\n") + "\n";
}

test("a bootloader without the signature command is asked the older way", async () => {
  const b = mega({ old: true });
  await F.stk500v2(b.port, F.parseHex(hexOf(program(700))), F.CHIPS.atmega2560, null, FAST);
  assert.deepEqual([...b.flash.subarray(0, 700)], program(700));
});

test("a Mega that does not answer, another chip, a bad byte: each said as it is", async () => {
  await assert.rejects(F.stk500v2(mega({ deaf: true }).port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega2560, null, FAST), e => e.why === "nosync");
  const uno = mega({ sig: [0x1e, 0x95, 0x0f] });
  await assert.rejects(F.stk500v2(uno.port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega2560, null, FAST), e => e.why === "signature" && /1e 95 0f/.test(e.message));
  assert.ok(uno.flash.every(x => x === 0));
  await assert.rejects(F.stk500v2(mega({ rot: 700 }).port, F.parseHex(hexOf(program(900))), F.CHIPS.atmega2560, null, FAST), e => e.why === "verify" && /0x2bc/.test(e.message));
  await assert.rejects(F.stk500v2(mega().port, F.parseHex(hexOf64(program(254000))), F.CHIPS.atmega2560, null, FAST), e => e.why === "size" && /254000 bytes .* holds 253952/.test(e.message));
});

// ---- the Leonardo's bootloader, after Caterina.c: one letter a command; a block write erases its page ----
function caterina({ sig = [0x1e, 0x95, 0x87], deaf = false, rot = -1 } = {}) {
  const flash = new Uint8Array(32768).fill(0x00), page = 128; let inq = [], out = [], waiter = null, addr = 0, left = false;
  const put = (...b) => { out.push(...b); if (waiter) waiter(); };
  function eat() {
    for (;;) {
      if (!inq.length) return;
      const c = String.fromCharCode(inq[0]), need = c === "A" ? 3 : c === "T" ? 2 : c === "g" ? 4 : c === "B" ? (inq.length >= 3 ? 4 + ((inq[1] << 8) | inq[2]) : 1e9) : 1;
      if (inq.length < need) return;
      const m = inq.splice(0, need); if (deaf || left) continue;
      if (c === "S") put(...Buffer.from("CATERIN"));
      else if (c === "V") put(0x31, 0x30);
      else if (c === "p") put(0x53);
      else if (c === "a") put(0x59);
      else if (c === "b") put(0x59, page >> 8, page & 255);
      else if (c === "t") put(0x44, 0);
      else if (c === "s") put(sig[2], sig[1], sig[0]);
      else if (c === "P" || c === "L" || c === "T") put(13);
      else if (c === "E") { put(13); left = true; }
      else if (c === "A") { addr = (m[1] << 9) | (m[2] << 1); put(13); }
      else if (c === "B") {
        if (m[3] !== 0x46) { put(0x3f); continue; }
        const n = (m[1] << 8) | m[2], at = addr; flash.fill(0xff, at, at + page);
        for (let i = 0; i < n; i++) flash[at + i] &= m[4 + i];
        if (rot >= at && rot < at + n) flash[rot] ^= 1;
        addr += n; put(13);
      } else if (c === "g") { const n = (m[1] << 8) | m[2]; put(...flash.subarray(addr, addr + n)); addr += n; }
      else if (inq[0] !== 27) put(0x3f);
    }
  }
  return {
    flash, left: () => left,
    port: {
      async write(b) { inq.push(...b); eat(); },
      async read(n, ms) {
        const until = Date.now() + ms;
        while (out.length < n) { const l = until - Date.now(); if (l <= 0) { const e = new Error("no answer"); e.name = "TimeoutError"; throw e; } await new Promise(r => { waiter = r; setTimeout(r, l); }); waiter = null; }
        return Uint8Array.from(out.splice(0, n));
      },
      async signals() {}, async flush() { out = []; }
    }
  };
}

test("a Leonardo's bootloader takes the program page by page, gives it back, and starts the sketch", async () => {
  const b = caterina(), prog = program(5000), steps = [];
  const r = await F.avr109(b.port, F.parseHex(hexOf(prog)), F.CHIPS.atmega32u4, s => steps.push(s.step), FAST);
  assert.deepEqual([...b.flash.subarray(0, 5000)], prog); assert.equal(r.pages, 40); assert.ok(b.left());
  assert.deepEqual([...new Set(steps)], ["sync", "write", "verify", "done"]);
});

test("a port without the bootloader, another chip, a bad byte, too large a program on a Leonardo", async () => {
  await assert.rejects(F.avr109(caterina({ deaf: true }).port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega32u4, null, FAST), e => e.why === "nosync" && /bootloader does not answer/.test(e.message));
  await assert.rejects(F.avr109(caterina({ sig: [0x1e, 0x95, 0x0f] }).port, F.parseHex(hexOf(program(10))), F.CHIPS.atmega32u4, null, FAST), e => e.why === "signature" && /1e 95 0f/.test(e.message));
  await assert.rejects(F.avr109(caterina({ rot: 300 }).port, F.parseHex(hexOf(program(600))), F.CHIPS.atmega32u4, null, FAST), e => e.why === "verify" && /0x12c/.test(e.message));
  await assert.rejects(F.avr109(caterina().port, F.parseHex(hexOf(program(28700))), F.CHIPS.atmega32u4, null, FAST), e => e.why === "size");
});

// ---- from the sketch's port to the bootloader's: navigator.serial as far as bootPort uses it ----
function usb({ listens = true, known = false, bootAfter = 30 } = {}) {
  const log = [], sketch = { name: "sketch", async open(o) { log.push("open " + o.baudRate); this.baud = o.baudRate; }, async setSignals(s) { log.push("dtr " + s.dataTerminalReady); },
    async close() { log.push("close"); if (this.baud === 1200 && listens) { ports.splice(ports.indexOf(sketch), 1); setTimeout(() => { there = true; if (known) ports.push(boot); }, bootAfter); } } };
  const boot = { name: "boot" }, ports = [sketch]; let there = false;
  return { log, sketch, boot, serial: { getPorts: async () => ports.slice() }, bootThere: () => there };
}
const QUICK = { waitMs: 400, stayMs: 120, pollMs: 10, pickMs: 300, askMs: 60 };

test("the Leonardo is restarted by a 1200 baud touch, and a bootloader port the browser knows is taken as it comes", async () => {
  const u = usb({ known: true }); let asked = 0;
  const p = await F.bootPort(u.serial, u.sketch, Object.assign({ pick: () => { asked++; return new Promise(() => {}); } }, QUICK));
  assert.equal(p, u.boot); assert.deepEqual(u.log, ["open 1200", "dtr false", "close"]);
  assert.equal(asked, 0);
});

test("a bootloader port the browser does not know yet is asked of the user, once", async () => {
  const u = usb(); let asked = 0;
  const p = await F.bootPort(u.serial, u.sketch, Object.assign({ pick: () => { asked++; return new Promise(r => setTimeout(() => r(u.boot), 60)); } }, QUICK));
  assert.equal(p, u.boot); assert.equal(asked, 1);
});

test("a board that stays on its port (already in the bootloader) is used as it is; no choice made in time is said", async () => {
  const stay = usb({ listens: false });
  assert.equal(await F.bootPort(stay.serial, stay.sketch, QUICK), stay.sketch);
  const u = usb();
  await assert.rejects(F.bootPort(u.serial, u.sketch, Object.assign({ pick: () => new Promise(() => {}) }, QUICK)), e => e.why === "noboot");
  const late = usb(), t0 = Date.now();
  const p = await F.bootPort(late.serial, late.sketch, Object.assign({ pick: () => new Promise(r => setTimeout(() => r(late.boot), 550)) }, QUICK));
  assert.equal(p, late.boot); assert.ok(Date.now() - t0 >= 500);          // the port list was open past the 400 ms: its time is the user's
});

// ---- which board is on the port ----
test("the port's USB ids name a board with its own USB chip, and only the bridge of a clone", () => {
  assert.deepEqual(F.usbBoard({ usbVendorId: 0x2341, usbProductId: 0x0043 }), { id: "2341:0043", name: "Arduino UNO R3", boards: ["uno"], bridge: false });
  assert.deepEqual(F.usbBoard({ usbVendorId: 0x2a03, usbProductId: 0x0042 }).boards, ["mega"]);
  assert.deepEqual(F.usbBoard({ usbVendorId: 0x2341, usbProductId: 0x8036 }).boards, ["leonardo"]);
  const ch = F.usbBoard({ usbVendorId: 0x1a86, usbProductId: 0x7523 });
  assert.ok(ch.bridge && ch.boards === null && /CH340/.test(ch.name));
  assert.ok(F.usbBoard({ usbVendorId: 0x10c4, usbProductId: 0xea60 }).bridge && F.usbBoard({ usbVendorId: 0x0403, usbProductId: 0x6001 }).bridge);
  assert.deepEqual(F.usbBoard({ usbVendorId: 0x303a, usbProductId: 0x1001 }).boards, [], "an ESP32 is none of the boards this uploads to");
  assert.equal(F.usbBoard({}), null); assert.equal(F.usbBoard(null), null);
  assert.equal(F.usbBoard({ usbVendorId: 0x1234, usbProductId: 1 }).boards, null, "an unknown device is not judged");
});

test("a chip's signature names the chip and the boards that carry it", () => {
  assert.deepEqual(F.chipOf([0x1e, 0x95, 0x0f]), { name: "ATmega328P", boards: ["uno", "nano", "promini5", "promini3"], sig: "1e 95 0f" });
  assert.deepEqual(F.chipOf([0x1e, 0x98, 0x01]).boards, ["mega"]);
  assert.equal(F.chipOf([0x1e, 0x00, 0x00]).name, "");
});

// a Web Serial port in front of the board above, whose bootloader listens at one speed only
const serialOf = (b, speed) => {
  let baud = 0;
  return { opens: [], async open(o) { baud = o.baudRate; this.opens.push(baud); }, async close() {}, async setSignals(s) { if (baud === speed) await b.port.signals({ dtr: s.dataTerminalReady }); },
    readable: { getReader: () => { let off = false; return { async read() { for (;;) { if (off) return { done: true }; try { return { value: await b.port.read(1, 15), done: false }; } catch (e) { /* nothing yet */ } } }, async cancel() { off = true; }, releaseLock() {} }; } },
    writable: { getWriter: () => ({ async write(x) { if (baud === speed) await b.port.write(x); }, releaseLock() {} }) } };
};

test("a board that did not answer is asked at the other bootloaders' speeds, and its chip read", async () => {
  // the sheet said UNO (115200): on the port is a Nano with the old bootloader
  const old = serialOf(board(), 57600), got = await F.probe(old, { proto: "stk500", baud: 115200 }, FAST);
  assert.equal(got.proto, "stk500"); assert.equal(got.baud, 57600); assert.equal(got.chip.name, "ATmega328P");
  assert.ok(!old.opens.includes(115200), "the speed the upload tried is not tried again");
  // the sheet said Mega (STK500v2): on the port is a UNO
  const uno = await F.probe(serialOf(board(), 115200), { proto: "stk500v2", baud: 115200 }, FAST);
  assert.equal(uno.baud, 115200); assert.deepEqual(uno.sig, [0x1e, 0x95, 0x0f]);
  // nobody there
  assert.equal(await F.probe(serialOf(board({ deaf: true }), 115200), { proto: "stk500", baud: 115200 }, FAST), null);
});
