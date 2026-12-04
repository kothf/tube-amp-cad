// Upload for the Mega 2560 (the STK500v2 bootloader) and for the Leonardo and the Micro (the 1200 baud restart,
// the bootloader's own USB port, AVR109), against bootloaders written here after the real ones.
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${got}`);

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const board = (id, code) => cad.evaluate(async ({ id, code }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const U = C.makeComp("mcu", { board: id, code }, 460, 340, 0); U.label = "A1"; S.comps.push(U);
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 500));
}, { id, code });
const pane = () => cad.evaluate(() => {
  const $ = id => document.getElementById(id), t = el => (el.hidden ? "" : el.innerText.replace(/\s+/g, " ").trim());
  return { status: t($("cd-bd-status")), sizes: t($("cd-bd-sizes")), up: t($("cd-bd-up-status")), cls: $("cd-bd-up-status").className, btn: t($("btn-cd-bd-up")), busy: $("cd-build").getAttribute("aria-busy"), open: !$("cd-build").hidden };
});
const built = async () => { await cad.waitForFunction(() => { const b = document.getElementById("cd-build"); return b.getAttribute("aria-busy") === "false" && !/Building|Fetching/.test(document.getElementById("cd-bd-status").textContent); }, null, { timeout: 120000 }); await cad.waitForTimeout(150); return pane(); };
// what an earlier upload (of this part or of one before it) said is wiped before the click, so that the wait is for this one
const press = () => cad.evaluate(() => { document.getElementById("cd-bd-up-status").textContent = ""; document.getElementById("btn-cd-bd-up").click(); });
const settled = async () => { await cad.waitForFunction(() => { const s = document.getElementById("cd-bd-up-status"); return !s.hidden && /Uploaded|does not|did not|stopped|could not|went back|No port|in time/.test(s.textContent); }, null, { timeout: 180000 }); return pane(); };
const size = async () => +(/Program ([\d,]+) of/.exec((await pane()).sizes) || [0, "0"])[1].replace(/,/g, "");
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const SKETCH = "void setup() { Serial.begin(115200); pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, !digitalRead(13)); Serial.println(millis()); delay(250); }\n";

// the boards of this test, in the page: Web Serial ports with a bootloader behind
await cad.evaluate(() => {
  // a port: eat(bytes, put) is the board's side of the wire
  const wire = (eat, more) => {
    let out = [], wake = null; const put = (...b) => { out.push(...b); if (wake) wake(); };
    const port = Object.assign({ baud: 0, opens: [], async open(o) { port.baud = o.baudRate; port.opens.push(o.baudRate); }, async close() { if (port.closed) port.closed(); }, async setSignals(s) { if (port.signals) port.signals(s, () => { out = []; }); },
      readable: { getReader: () => { let off = false; return { async read() { while (!out.length && !off) await new Promise(r => { wake = r; setTimeout(r, 20); }); if (off) return { done: true }; return { value: Uint8Array.from(out.splice(0)), done: false }; }, async cancel() { off = true; }, releaseLock() {} }; } },
      writable: { getWriter: () => ({ async write(b) { eat(b, put); }, releaseLock() {} }) } }, more || {});
    return port;
  };
  // the Mega's stk500boot: frames, the sequence number, one page erased per write counted from page 0
  const mega = () => {
    const flash = new Uint8Array(262144).fill(0); let boot = false, st = 0, seq = 1, len = 0, sum = 0, body = [], address = 0, erase = 0;
    const port = wire((bytes, put) => {
      const send = m => { const f = [0x1b, seq, m.length >> 8, m.length & 255, 0x0e, ...m]; f.push(f.reduce((a, x) => a ^ x, 0)); put(...f); seq = (seq + 1) & 255; };
      const run = m => { const c = m[0];
        if (c === 0x01) send([c, 0, 8, 65, 86, 82, 73, 83, 80, 95, 50]); else if (c === 0x1b) send([c, 0, [0x1e, 0x98, 0x01][Math.min(m[4], 2)], 0]); else if (c === 0x1d) send([c, 0, 0, m[4], 0, m[4] === 0x30 ? [0x1e, 0x98, 0x01][Math.min(m[6], 2)] : 0, 0]);
        else if (c === 0x10 || c === 0x11) send([c, 0]); else if (c === 0x06) { address = (((m[1] << 24) | (m[2] << 16) | (m[3] << 8) | m[4]) << 1) >>> 0; send([c, 0]); }
        else if (c === 0x13) { const n = (m[1] << 8) | m[2]; if (erase < 253952) { flash.fill(0xff, erase, erase + 256); erase += 256; } for (let i = 0; i < n; i++) flash[address + i] &= m[10 + i]; address += n; send([c, 0]); }
        else if (c === 0x14) { const n = (m[1] << 8) | m[2]; send([c, 0, ...flash.subarray(address, address + n), 0]); address += n; } else send([c, 0xc0]); };
      for (const c of bytes) { if (!boot) continue;
        if (st === 0) { if (c === 0x1b) { st = 1; sum = 0x1b; } } else if (st === 1) { if (c === 1 || c === seq) { seq = c; st = 2; sum ^= c; } else st = 0; }
        else if (st === 2) { len = c << 8; st = 3; sum ^= c; } else if (st === 3) { len |= c; st = 4; sum ^= c; } else if (st === 4) { if (c === 0x0e) { st = 5; sum ^= c; body = []; } else st = 0; }
        else if (st === 5) { body.push(c); sum ^= c; if (body.length === len) st = 6; } else if (st === 6) { st = 0; if (c === sum) run(body); } }
    });
    port.signals = (s, clear) => { if (s.dataTerminalReady) { boot = true; st = 0; seq = 1; erase = 0; clear(); } }; port.flash = flash; return port;
  };
  // the Leonardo's Caterina on its own port
  const caterina = deaf => {
    const flash = new Uint8Array(32768).fill(0); let inq = [], addr = 0;
    const port = wire((bytes, put) => { inq.push(...bytes);
      for (;;) { if (!inq.length) return; const c = String.fromCharCode(inq[0]), need = c === "A" ? 3 : c === "T" ? 2 : c === "g" ? 4 : c === "B" ? (inq.length >= 3 ? 4 + ((inq[1] << 8) | inq[2]) : 1e9) : 1; if (inq.length < need) return;
        const m = inq.splice(0, need); if (deaf) continue;
        if (c === "S") put(67, 65, 84, 69, 82, 73, 78); else if (c === "b") put(0x59, 0, 128); else if (c === "s") put(0x87, 0x95, 0x1e); else if (c === "P" || c === "L" || c === "T") put(13);
        else if (c === "E") { put(13); port.left = true; } else if (c === "A") { addr = (m[1] << 9) | (m[2] << 1); put(13); }
        else if (c === "B") { const n = (m[1] << 8) | m[2]; flash.fill(0xff, addr, addr + 128); for (let i = 0; i < n; i++) flash[addr + i] &= m[4 + i]; addr += n; put(13); }
        else if (c === "g") { const n = (m[1] << 8) | m[2]; put(...flash.subarray(addr, addr + n)); addr += n; } else put(0x3f); } });
    port.flash = flash; return port;
  };
  /* a Leonardo on USB: the sketch's port, which goes away at a 1200 baud touch, and the bootloader's port, which
     the browser lists by itself only once the user has chosen it (as Chrome does) */
  const leonardo = ({ listens = true } = {}) => {
    const L = { ports: [], known: false, asks: 0 }, boot = caterina(false);
    const sketch = wire(() => {}, { closed() { if (sketch.baud === 1200 && listens) { L.ports = []; setTimeout(() => { L.booted = true; if (L.known) L.ports = [boot]; }, 400); } } });
    L.ports = [sketch]; L.sketch = sketch; L.boot = boot;
    L.serial = { getPorts: async () => L.ports.slice(), requestPort: async () => { L.asks++; if (L.ports.includes(sketch) && !L.booted) return sketch; L.known = true; L.ports = [boot]; return boot; } };
    return L;
  };
  // a UNO's optiboot (STK500)
  const uno = () => {
    const S = McuFlash.STK, flash = new Uint8Array(32768).fill(0xff); let inq = [], addr = 0, boot = false;
    const port = wire((bytes, put) => { inq.push(...bytes);
      for (;;) { if (!inq.length) return; const c = inq[0], need = c === S.LOAD_ADDR ? 4 : c === S.PROG_PAGE ? (inq.length >= 4 ? 5 + ((inq[1] << 8) | inq[2]) : 1e9) : c === S.READ_PAGE ? 5 : 2; if (inq.length < need) return;
        const m = inq.splice(0, need); if (!boot) continue;
        if (c === S.GET_SYNC || c === S.ENTER || c === S.LEAVE) put(S.INSYNC, S.OK); else if (c === S.READ_SIGN) put(S.INSYNC, 0x1e, 0x95, 0x0f, S.OK); else if (c === S.LOAD_ADDR) { addr = (m[1] | (m[2] << 8)) * 2; put(S.INSYNC, S.OK); }
        else if (c === S.PROG_PAGE) { const n = (m[1] << 8) | m[2]; for (let i = 0; i < n; i++) flash[addr + i] = m[4 + i]; put(S.INSYNC, S.OK); } else if (c === S.READ_PAGE) { const n = (m[1] << 8) | m[2]; put(S.INSYNC, ...flash.subarray(addr, addr + n), S.OK); } } });
    port.signals = (s, clear) => { if (s.dataTerminalReady) { boot = true; inq = []; clear(); } }; port.flash = flash; return port;
  };
  window.__real = navigator.serial; window.__mk = { mega, caterina, leonardo, uno };
  window.__use = serial => Object.defineProperty(navigator, "serial", { configurable: true, value: serial });
  window.__used = f => { let n = 0; for (let i = 0; i < f.length; i++) if (f[i] !== 0xff && f[i] !== 0) n = i + 1; return n; };
});

// --- the Mega 2560 ------------------------------------------------------------------------------------------
{
  await board("mega", SKETCH);
  if (!(await pane()).open) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-build"));
  await cad.evaluate(() => { const p = window.__mega = window.__mk.mega(); p.getInfo = () => ({ usbVendorId: 0x2341, usbProductId: 0x0042 }); window.__use({ requestPort: async () => p }); });
  await press();
  const u = await settled(), sz = await size();
  check("the upload says which board was on the port: its USB name and its chip", /On the port: Arduino Mega 2560 R3 \(USB 2341:0042\), ATmega2560/.test(u.up), u.up);
  const f = await cad.evaluate(() => ({ used: window.__used(window.__mega.flash), baud: window.__mega.baud, first: [window.__mega.flash[0], window.__mega.flash[1]] }));
  check("a Mega 2560 on the port is written through its own bootloader at 115200 baud and read back", /Built for the Mega 2560/.test(u.status) && /Uploaded and read back: [\d,]+ bytes/.test(u.up) && f.baud === 115200 && Math.abs(f.used - sz) <= 4 && ((f.first[1] & 0xf0) === 0xc0 || (f.first[0] === 0x0c && f.first[1] === 0x94)), `${u.up} | ${JSON.stringify(f)} size ${sz}`);
}

// --- the Leonardo: the first upload asks for the bootloader's port, the next ones know it ----------------------
{
  await board("leonardo", SKETCH);
  await cad.evaluate(() => { const L = window.__leo = window.__mk.leonardo(); window.__use(L.serial); });
  await press();
  await cad.waitForFunction(() => /Choose bootloader port/.test(document.getElementById("btn-cd-bd-up").textContent), null, { timeout: 120000 });
  const ask = await pane();
  check("a Leonardo is restarted into its bootloader; the button asks for the bootloader's port and the status says why", /Choose bootloader port/.test(ask.btn) && /in its bootloader for 8 seconds, on another port/.test(ask.up) && /warn/.test(ask.cls) && ask.busy === "true", `${ask.btn} | ${ask.up}`);
  const focus = await cad.evaluate(() => { const b = document.getElementById("btn-cd-bd-up"); b.focus(); return document.activeElement === b && !b.disabled; });
  await cad.keyboard.press("Enter");
  const u = await settled(), sz = await size();
  const f = await cad.evaluate(() => { const L = window.__leo; return { touch: L.sketch.opens, boot: L.boot.opens, used: window.__used(L.boot.flash), left: !!L.boot.left, asks: L.asks }; });
  check("with the port chosen from the keyboard the program is written at the bootloader's port, read back, and the sketch started", focus && /Uploaded and read back: [\d,]+ bytes/.test(u.up) && /^Upload…$/.test(u.btn) && f.touch.join() === "1200" && f.boot.join() === "57600" && Math.abs(f.used - sz) <= 1 && f.left && f.asks === 1, `${u.up} | ${u.btn} | ${JSON.stringify(f)} size ${sz}`);

  // the same board again: the browser knows the bootloader's port now
  await cad.evaluate(() => { const L = window.__leo2 = window.__mk.leonardo(); L.known = true; window.__use(L.serial); window.__sawPick = false; const b = document.getElementById("btn-cd-bd-up"); window.__obs = new MutationObserver(() => { if (/Choose/.test(b.textContent)) window.__sawPick = true; }); window.__obs.observe(b, { childList: true, characterData: true, subtree: true }); });
  await press();
  await cad.waitForFunction(() => window.__leo2.boot.left, null, { timeout: 60000 });
  const u2 = await settled();
  const f2 = await cad.evaluate(() => { window.__obs.disconnect(); return { asks: window.__leo2.asks, saw: window.__sawPick }; });
  check("the next upload goes through without any question: the browser knows both ports", /Uploaded and read back/.test(u2.up) && f2.asks === 0 && !f2.saw, `${u2.up} | ${JSON.stringify(f2)}`);

  // a board whose sketch does not listen for the touch
  await cad.evaluate(() => { const L = window.__mk.leonardo({ listens: false }); L.serial.requestPort = async () => L.sketch; window.__use(L.serial); });
  await press();
  const u3 = await settled();
  check("a Leonardo that does not go to its bootloader: the two presses of reset are named", /did not go to its bootloader\. Press its reset button twice quickly, then Upload within 8 seconds/.test(u3.up) && /bad/.test(u3.cls) && u3.busy === "false", u3.up);
}

// --- which board is on the port: another one than the sheet's is named before anything is written ---------------
{
  const said = async () => { await cad.waitForFunction(() => { const s = document.getElementById("cd-bd-up-status"); return !s.hidden && /Nothing was written|Uploaded|does not answer/.test(s.textContent); }, null, { timeout: 180000 }); return pane(); };
  await board("uno", SKETCH);
  if (!(await pane()).open) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-build"));
  // a Mega with its own USB chip: the port's USB ids say so, and the bootloader is not even asked
  await cad.evaluate(() => { const p = window.__mega = window.__mk.mega(); p.getInfo = () => ({ usbVendorId: 0x2341, usbProductId: 0x0042 }); window.__use({ requestPort: async () => p }); });
  await press();
  let u = await said();
  const opens1 = await cad.evaluate(() => window.__mega.opens.length);
  check("a Mega 2560 on the port with a UNO on the sheet: named by its USB ids, nothing written, the port not opened", /On this port is the Arduino Mega 2560 R3 \(USB 2341:0042\), and the board on the sheet is the UNO R3\. Nothing was written\. To write to this port anyway, press Upload… again; for another port, use the port button beside it Set the sheet's board to the Mega 2560$/.test(u.up) && /bad/.test(u.cls) && opens1 === 0, `${u.up} | opens ${opens1}`);
  // a clone: the bridge says nothing of the board, so the bootloaders are asked
  await cad.evaluate(() => { const p = window.__mega = window.__mk.mega(); p.getInfo = () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }); window.__use({ requestPort: async () => p }); });
  await press();
  u = await said();
  const f = await cad.evaluate(() => window.__used(window.__mega.flash));
  check("a Mega clone behind a CH340 with a UNO on the sheet: its bootloader is asked, the chip read, the board named", /The board on the port has an ATmega2560 \(1e 98 01\): the Mega 2560, and the board on the sheet is the UNO R3 \(ATmega328P\)\. Nothing was written/.test(u.up) && f === 0, `${u.up} | used ${f}`);
  // the way out is in the message: one press sets the sheet's board
  const fix = await cad.evaluate(() => { const b = document.querySelector("#cd-bd-up-status [data-fix-board]"); return b ? b.textContent : ""; });
  await cad.click("#cd-bd-up-status [data-fix-board]"); await cad.waitForTimeout(400);
  const after = await cad.evaluate(() => ({ board: TubeCAD.state.comps.find(c => c.type === "mcu").params.board, note: document.getElementById("cd-bd-up-status").textContent, head: document.getElementById("cd-bd-board").textContent }));
  check("the message carries a button that sets the sheet's board to the one plugged in", fix === "Set the sheet's board to the Mega 2560" && after.board === "mega" && /The board on the sheet is the Mega 2560 now\. Press Upload… to write the sketch to it/.test(after.note) && /Mega 2560/.test(after.head), `${fix} | ${JSON.stringify(after)}`);
  await press();
  u = await cad.waitForFunction(() => /Uploaded and read back/.test(document.getElementById("cd-bd-up-status").textContent), null, { timeout: 180000 }).then(() => pane());
  check("and the next Upload… writes the Mega", /Uploaded and read back/.test(u.up) && /ATmega2560/.test(u.up), u.up);
  // a Nano with the old bootloader: found by asking, the tick set, the upload repeated by itself
  await board("nano", SKETCH);
  await cad.evaluate(() => { const o = document.getElementById("cd-bd-old"); if (o.checked) o.click(); const p = window.__nano = window.__mk.uno(), on = p.signals; p.signals = (s, clear) => { if (p.baud === 57600) on(s, clear); }; p.getInfo = () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }); window.__use({ requestPort: async () => p }); });
  await press();
  u = await cad.waitForFunction(() => /Uploaded and read back|does not answer|Nothing was written/.test(document.getElementById("cd-bd-up-status").textContent), null, { timeout: 180000 }).then(() => pane());
  const nn = await cad.evaluate(() => ({ tick: document.getElementById("cd-bd-old").checked, used: window.__used(window.__nano.flash), opens: window.__nano.opens }));
  check("a Nano with the old bootloader is found by asking it: the tick is set and the upload goes again by itself", /Uploaded and read back/.test(u.up) && nn.tick && nn.used > 100 && nn.opens[nn.opens.length - 1] === 57600, `${u.up} | ${JSON.stringify(nn)}`);
  await cad.evaluate(() => { const o = document.getElementById("cd-bd-old"); if (o.checked) o.click(); });
}

// --- the board on a port the browser knows is named beside Upload…, before any press ---------------------------
{
  const label = () => cad.evaluate(async () => { await new Promise(r => setTimeout(r, 250)); const b = document.getElementById("btn-cd-port"); return { hidden: b.hidden, text: b.textContent, warn: b.classList.contains("warn"), title: b.title }; });
  await board("uno", SKETCH);
  await cad.evaluate(() => { window.__use({ getPorts: async () => [], requestPort: async () => { throw new DOMException("x", "NotFoundError"); } }); });
  await board("uno", SKETCH);
  let l = await label();
  check("with no port known the button beside Upload… offers to choose one", !l.hidden && l.text === "Port…" && /browser remembers it/.test(l.title), JSON.stringify(l));
  await cad.evaluate(() => { const p = window.__uno = window.__mk.uno(); p.getInfo = () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }); window.__asked = 0; window.__use({ getPorts: async () => [p], requestPort: async () => { window.__asked++; return p; } }); });
  await board("uno", SKETCH);
  l = await label();
  check("a UNO the browser knows is named there before anything is pressed", l.text === "On USB: Arduino UNO R3" && !l.warn && /USB 2341:0043/.test(l.title), JSON.stringify(l));
  await board("mega", SKETCH);
  l = await label();
  check("with a Mega on the sheet the same port is marked: another board is plugged in", l.warn && l.text === "On USB: Arduino UNO R3 (the sheet has the Mega 2560)", JSON.stringify(l));
  await board("uno", SKETCH);
  if (!(await pane()).open) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-build"));
  await press();
  const u = await settled();
  const r = await cad.evaluate(() => ({ asked: window.__asked, used: window.__used(window.__uno.flash) }));
  l = await label();
  check("Upload… writes to the known port without the browser's port list, and the chip joins the name", /Uploaded and read back/.test(u.up) && r.asked === 0 && r.used > 100 && l.text === "On USB: Arduino UNO R3, ATmega328P", `${u.up} | ${JSON.stringify(r)} | ${l.text}`);
  // a clone: the bridge alone, until its chip was read
  await cad.evaluate(() => { const p = window.__uno = window.__mk.uno(); p.getInfo = () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }); window.__use({ getPorts: async () => [p], requestPort: async () => p }); });
  await board("uno", SKETCH);
  l = await label();
  check("a clone's bridge is named as a bridge, and the hint says the first upload reads the chip", l.text === "On USB: CH340 USB-serial bridge" && /first upload reads the chip/.test(l.title), JSON.stringify(l));
  await cad.evaluate(() => window.__use({ requestPort: async () => window.__mk.mega() }));
}

// --- Upload… above the editor: opens Build and starts the upload; the panel's own window asks for the port --------
{
  await board("mega", SKETCH);
  await cad.evaluate(() => { const p = window.__mega = window.__mk.mega(); window.__use({ requestPort: async () => p }); });
  if ((await pane()).open) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-build"));
  const shut = !(await pane()).open;
  await cad.evaluate(() => { document.getElementById("cd-bd-up-status").textContent = ""; });
  await cad.click("#btn-cd-upload");
  await cad.waitForFunction(() => /Uploaded and read back/.test(document.getElementById("cd-up-chip").textContent), null, { timeout: 180000 });
  const u = await cad.evaluate(() => { const c = document.getElementById("cd-up-chip"); return { open: !document.getElementById("cd-build").hidden, chip: c.textContent, cls: c.className, title: c.title, serial: !document.getElementById("cd-ser-box").hidden, used: window.__used(window.__mega.flash) }; });
  check("Upload… above the editor builds and writes with the Build panel shut: the progress and the result are beside the button, the serial monitor stays", shut && !u.open && u.serial && /^Uploaded and read back: [\d,]+ bytes$/.test(u.chip) && /ok/.test(u.cls) && /The board runs the sketch now/.test(u.title) && u.used > 100, JSON.stringify(u));
  // what needs the user opens Build with the whole message
  await cad.evaluate(() => window.__use({ requestPort: async () => { throw new DOMException("closed", "NotFoundError"); } }));
  await cad.click("#btn-cd-upload");
  await cad.waitForFunction(() => /No port was chosen/.test(document.getElementById("cd-bd-up-status").textContent) && !document.getElementById("cd-build").hidden, null, { timeout: 30000 }).catch(() => {});
  const n = await cad.evaluate(() => ({ open: !document.getElementById("cd-build").hidden, st: document.getElementById("cd-bd-up-status").textContent, chip: document.getElementById("cd-up-chip").textContent }));
  check("when the upload needs the user, Build opens with the message and the button's line points there", n.open && /No port was chosen: nothing was written/.test(n.st) && /see Build/.test(n.chip), JSON.stringify(n));
  await cad.evaluate(() => { const p = window.__mega = window.__mk.mega(); window.__use({ requestPort: async () => p }); });

  const [pop] = await Promise.all([cad.context().waitForEvent("page"), cad.click("#btn-dock-pop")]);
  await pop.waitForSelector("#btn-cd-upload");
  await pop.evaluate(() => { window.__asks = 0; const p = window.opener.__mega = window.opener.__mk.mega(); Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: async () => { window.__asks++; return p; } } }); });
  await cad.evaluate(() => window.__use({ requestPort: async () => { window.__wrong = true; throw new DOMException("no gesture here", "SecurityError"); } }));
  await pop.evaluate(() => { document.getElementById("cd-bd-up-status").textContent = ""; });
  await pop.click("#btn-cd-upload");
  await pop.waitForFunction(() => { const s = document.getElementById("cd-bd-up-status"); return !s.hidden && /Uploaded|No port|Press Upload again|could not|did not/.test(s.textContent); }, null, { timeout: 180000 });
  const r = await pop.evaluate(() => ({ asks: window.__asks, wrong: !!window.opener.__wrong, up: document.getElementById("cd-bd-up-status").innerText, shown: !!document.getElementById("btn-cd-upload").offsetWidth }));
  check("in the panel's own window Upload… shows and that window asks for the port", r.shown && r.asks === 1 && !r.wrong && /Uploaded and read back/.test(r.up), JSON.stringify(r));
  await cad.evaluate(() => TubeCAD.dock && TubeCAD.dock.dockBack ? TubeCAD.dock.dockBack(true) : document.getElementById("btn-dock-back").click());
  await cad.waitForTimeout(300);
}

await cad.evaluate(() => window.__use(window.__real));
check("nothing in the page threw", !pageErrors.length, pageErrors.join(" | "));
