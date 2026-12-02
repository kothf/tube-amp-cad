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
