// Bill of materials; transistors, zener, LED and current stickers
import { cad, check, toScreen } from "./harness.mjs";
import { readFile } from "node:fs/promises";

// --- Bill of materials -------------------------------------------------------
{
  await cad.evaluate(() => {
    const S = TubeCAD.state, C = TubeCAD, f = C.frames()[0];
    f.params.title = "BOM test"; f.params.docno = "TA-001";
    S.comps = S.comps.filter(c => c.type === "frame"); S.wires = [];
    const add = (t, p, x, y, label) => { const c = C.makeComp(t, p, f.x + x, f.y + y, 0); if (label) c.label = label; S.comps.push(c); return c; };
    ["R1", "R2", "R3", "R4"].forEach((l, i) => add("resistor", { r: 100e3 }, 200 + 80 * i, 200, l));
    add("resistor", { r: 1500, w: "0.5" }, 200, 300, "R5"); add("resistor", { r: 1500, w: "0.5" }, 280, 300, "R7");
    add("capacitor", { c: 22e-9 }, 200, 400, "C1"); add("electrolytic", { c: 100e-6 }, 280, 400, "C2");
    add("tube", { tube: "12AX7" }, 500, 300, "VL1.1"); add("tube", { tube: "12AX7" }, 650, 300, "VL1.2"); add("tube", { tube: "EL84", connection: "pentode" }, 800, 300, "VL2");
    add("opt_cat", { model: "125ESE", tap: "GRN" }, 950, 300, "T1"); add("ground", {}, 200, 500); add("vdc", { v: 300 }, 300, 500, "G1");
    C.commit();
  });
  const bom = await cad.evaluate(() => TubeCAD.bomData());
  const line = v => bom.rows.find(r => r.value === v);
  check(line("100kΩ") && line("100kΩ").qty === 4 && line("100kΩ").refs === "R1-R4", `equal parts share one line with a designator range (${line("100kΩ") && line("100kΩ").refs})`);
  check(line("1.5kΩ") && line("1.5kΩ").refs === "R5, R7" && line("1.5kΩ").rating === "0.5 W", "the power rating goes in the Rating column");
  check(line("12AX7") && line("12AX7").qty === 1 && line("12AX7").refs === "VL1", "both sections of a dual triode (VL1.1, VL1.2) count as one tube");
  check(!bom.rows.some(r => /DC supply|Ground/.test(r.desc)), "sources and ground are left out by default");
  const sock = bom.rows.filter(r => r.desc === "Tube socket");
  check(sock.length === 1 && sock[0].value === "Noval B9A" && sock[0].qty === 2, `tube sockets are counted per base (${sock.map(r => r.qty + " × " + r.value).join(", ")})`);
  check(bom.rows.map(r => r.item).join() === bom.rows.map((_, i) => i + 1).join() && bom.rows[0].refs.startsWith("C"), "lines are numbered in designator order");
  {
    // a dual triode's sections sit in one socket: picked in one, the other shows and takes it
    const pickIn = async (label, v) => {
      await cad.evaluate(l => { const S = TubeCAD.state; S.sel.comps = new Set([S.comps.find(c => c.label === l).id]); TubeCAD.updateInspector(); }, label);
      const sel = cad.locator("#inspector select").filter({ has: cad.locator('option[value="GZC9-Y"]') });
      if (v) await sel.selectOption(v);
      return sel.inputValue();
    };
    await pickIn("VL1.1", "GZS9-F");
    const shown = await pickIn("VL1.2"), socks = await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^VL1\./.test(c.label)).map(c => c.params.sock).join());
    check(shown === "GZS9-F" && socks === "GZS9-F,GZS9-F", `a socket picked for VL1.1 goes to VL1.2 too (${socks})`);
    await pickIn("VL1.2", "GZC9-Y");
    const back = await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^VL1\./.test(c.label)).map(c => c.params.sock).join());
    check(back === "GZC9-Y,GZC9-Y" && (await cad.evaluate(() => TubeCAD.state.comps.find(c => c.label === "VL2").params.sock || "")) === "", `and back from VL1.2, leaving VL2 alone (${back})`);
    await cad.evaluate(() => { TubeCAD.state.comps.forEach(c => { delete c.params.sock; }); TubeCAD.state.sel.comps = new Set(); TubeCAD.commit(); TubeCAD.updateInspector(); });
  }

  await cad.keyboard.press("Escape"); await cad.locator("#cad").focus(); await cad.keyboard.press("b");
  check(await cad.isVisible("#bom") && (await cad.locator("#bom-table tbody tr").count()) === bom.rows.length, "B opens the BOM panel under the schematic with every line");
  const inp = cad.locator("#bom-table tr", { hasText: "R1-R4" }).locator("td.bom-pn input");
  await inp.fill("Vishay MRS25 100K"); await inp.press("Enter");
  const pn = await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.params.partno === "Vishay MRS25 100K").map(c => c.label).sort().join());
  check(pn === "R1,R2,R3,R4", `a part number typed in the BOM is stored on each part of the line (${pn})`);
  // the shops' numbers have columns of their own (3.417); ▸ opens the line's details
  await cad.locator("#bom-table tr", { hasText: "R1-R4" }).first().locator(".bom-exp").click();
  check(await cad.locator("#bom-table tr.bom-detail").count() === 1 && await cad.locator("#bom-table tr", { hasText: "R1-R4" }).first().locator(".bom-exp").getAttribute("aria-expanded") === "true", "▸ opens the line's details under it");
  check(await cad.evaluate(() => ["DigiKey #", "Mouser #", "LCSC #"].every(t => [...document.querySelectorAll("#bom-table th")].some(th => th.textContent.includes(t)))), "the table has a DigiKey #, a Mouser # and an LCSC # column");
  check(await cad.evaluate(() => [...document.querySelectorAll("#bom-table th")].every(th => !th.title)), "the column headers have one tooltip each (the app's hint, no title)");
  const mo = cad.locator("#bom-table tr[data-i]", { hasText: "R1-R4" }).locator("input.bom-mouser");
  // (on a panel this narrow the Mouser column steps aside: typed in through the page)
  await mo.evaluate(el => { el.value = "71-ccf07100kjkr36"; el.dispatchEvent(new Event("change")); });
  check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.params.mouser === "71-CCF07100KJKR36").length === 4), "a Mouser number typed in its column is stored on each part of the line");
  const csvM = await cad.evaluate(() => BomLib.toOrderCsv(TubeCAD.bomData(), "mouser").csv), csvD = await cad.evaluate(() => BomLib.toOrderCsv(TubeCAD.bomData(), "digikey").csv);
  check(/^Mouser Part Number,Manufacturer Part Number,Manufacturer,Quantity/.test(csvM) && csvM.includes("71-CCF07100KJKR36") && !csvD.includes("71-CCF07100KJKR36"), "the Mouser order file carries Mouser's number; the DigiKey file does not");
  // a column's width: drag its header's right edge; remembered, and Reset column widths sets it back
  const hd = cad.locator('#bom-table th.c-part .bom-rs'); await hd.scrollIntoViewIfNeeded();
  const bx = await hd.boundingBox(), w0 = await cad.locator("#bom-table th.c-part").evaluate(th => th.getBoundingClientRect().width);
  await cad.mouse.move(bx.x + 3, bx.y + bx.height / 2); await cad.mouse.down(); await cad.mouse.move(bx.x + 63, bx.y + bx.height / 2, { steps: 5 }); await cad.mouse.up();
  await cad.waitForFunction(() => (JSON.parse(localStorage.getItem("tubecad_bom")).widths || {}).part > 0, null, { timeout: 3000 }).catch(() => {});
  await cad.waitForFunction(() => { const th = document.querySelector("#bom-table th.c-part"); return th && th.getBoundingClientRect().width > 0; }, null, { timeout: 3000 }).catch(() => {});
  const dbg = await cad.evaluate(() => { const th = document.querySelector("#bom-table th.c-part"), b = document.getElementById("bom"); return JSON.stringify({ n: document.querySelectorAll("#bom-table th.c-part").length, disp: th && getComputedStyle(th).display, bomHidden: b && b.hidden, bomW: b && b.getBoundingClientRect().width, tab: JSON.parse(localStorage.getItem("tubecad_bom")).tab, win: document.querySelector("#bom-widths") && document.querySelector("#bom-widths").textContent.slice(0, 120), act: document.activeElement && document.activeElement.className, up: (() => { const o = []; for (let e = th; e && e.id !== "bom"; e = e.parentElement) { const r = e.getBoundingClientRect(); o.push(`${e.tagName}.${e.className}#${e.id}:${getComputedStyle(e).display}:${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.x)},${Math.round(r.y)}`); } return o; })(), cols: [...document.querySelectorAll("#bom-table thead th")].map(t => t.className.split(" ")[0] + ":" + Math.round(t.getBoundingClientRect().width)).join(" ") }); });
  const redraws = await cad.evaluate(() => new Promise(res => { let n = 0; const mo = new MutationObserver(() => n++); mo.observe(document.getElementById("bom-table"), { childList: true }); setTimeout(() => { mo.disconnect(); res(n); }, 1000); }));
  const w1 = await cad.evaluate(() => document.querySelector("#bom-table th.c-part").getBoundingClientRect().width), kept = await cad.evaluate(() => (JSON.parse(localStorage.getItem("tubecad_bom")).widths || {}).part);
  check(w1 > w0 + 40 && kept > 0, `dragging a header's edge widens its column, and the width is kept (${Math.round(w0)} → ${Math.round(w1)} px, kept ${kept}, handle at ${Math.round(bx.x)},${Math.round(bx.y)}, redraws in 1 s ${redraws}, ${dbg})`);
  await cad.click("#btn-bom-opts"); await cad.click("#btn-bom-widths");
  check(await cad.evaluate(() => !Object.keys(JSON.parse(localStorage.getItem("tubecad_bom")).widths || {}).length), "Reset column widths sets them back");
  await cad.evaluate(() => { TubeCAD.state.comps.forEach(c => { delete c.params.mouser; }); TubeCAD.commit(); });
  const lc = cad.locator("#bom-table tr[data-i]", { hasText: "R1-R4" }).locator("input.bom-lcsc");
  await lc.fill("c25803"); await lc.press("Enter");
  const lcsc = await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.params.lcsc === "C25803").map(c => c.label).sort().join());
  check(lcsc === "R1,R2,R3,R4" && await cad.evaluate(() => BomLib.COLUMNS.some(c => c.key === "lcsc")), `the BOM's LCSC # cell stores JLCPCB's number on each part of the line, in capitals (${lcsc})`);
  {
    // a maker's number the app knows: the Package column says what it is, amber where it disagrees
    const typeNo = async (hasText, v) => { const i = cad.locator("#bom-table tr", { hasText }).locator("td.bom-pn input"); await i.fill(v); await i.press("Enter"); };
    await typeNo("100µF", "UKW1H101MPD"); await typeNo("R5, R7", "MFR-25FBF52-1K5");
    await cad.locator("#bom-table tr.open .bom-exp").click();
    const cell = t => cad.locator("#bom-table tr", { hasText: t }).first().locator("td.bom-pn");
    const r5 = await cell("R5, R7").textContent(), warn = await cell("R5, R7").evaluate(td => !!td.querySelector(".bom-meta .warn"));
    check(/rated 1\/4 W/.test(r5) && warn, `the Package column reads the part number (R5: "${r5.slice(0, 50)}…", amber)`);
    check(/Look up/.test(await cell("100µF").textContent()), "a number with no size in it offers Look up");
    // Look up asks DigiKey (here a stand-in on the same address): the key first, then the part
    const asked = [];
    await cad.route("https://api.digikey.com/**", async route => {
      const u = route.request().url(); asked.push(u);
      const json = b => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(b) });
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST" } });
      if (u.endsWith("/v1/oauth2/token")) return json({ access_token: "tok", expires_in: 599 });
      if (/UKW1H101MPD\/productdetails$/.test(u)) return json({ Product: { ManufacturerProductNumber: "UKW1H101MPD", Manufacturer: { Name: "Nichicon" }, Series: { Name: "UKW" }, ProductUrl: "https://www.digikey.com/en/products/detail/nichicon/UKW1H101MPD/589426",
        Parameters: [["Package / Case", "Radial, Can"], ["Size / Dimension", '0.315" Dia (8.00mm)'], ["Height - Seated (Max)", '0.492" (12.50mm)'], ["Lead Spacing", '0.138" (3.50mm)'], ["Voltage - Rated", "50 V"], ["Capacitance", "100 µF"]].map(([ParameterText, ValueText]) => ({ ParameterText, ValueText })) } });
      return route.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" }, body: "" });
    });
    await cell("100µF").locator("[data-look]").click();
    check(await cad.isVisible("#dk-modal"), "the first Look up asks for the DigiKey key");
    await cad.fill("#dk-id", "my-id"); await cad.fill("#dk-secret", "my-secret"); await cad.click("#btn-dk-save");
    await cad.waitForFunction(() => [...document.querySelectorAll("#bom-table td.k-dk a")].some(a => /digikey\.com/.test(a.href)), null, { timeout: 5000 }).catch(() => {});
    const c2 = await cell("100µF").textContent(), saved = await cad.evaluate(() => TubeCAD.state.comps.find(c => c.params.partno === "UKW1H101MPD").params.part);
    check(/Nichicon UKW · radial Ø8 × 12\.5 mm/.test(c2) && await cad.locator("#bom-table tr", { hasText: "100µF" }).first().locator("td.k-dk a[href*='digikey.com']").count() === 1 && saved && saved.source === "DigiKey" && saved.fp === "RADIAL-D8-P3.5" && !JSON.stringify(saved).includes("my-secret"),
      `Look up finds the part on DigiKey and saves it with the part, not the key (C2: "${c2}")`);
    check(await cad.evaluate(() => JSON.parse(localStorage.getItem("tubecad_digikey")).clientId) === "my-id", "the key stays in this browser");
    await cad.unroute("https://api.digikey.com/**");
    check(/^MRS25|not recognised/.test(await cell("R1-R4").textContent()), "a number it does not know says so in grey");
    check((await cad.evaluate(() => BomLib.toCsv(TubeCAD.bomData()))).includes("Nichicon UKW"), "the CSV carries the Package column");
  }
  await cad.locator("#bom-table tr", { hasText: "125ESE" }).locator("td.bom-refs").click();
  check(await cad.evaluate(() => [...TubeCAD.state.sel.comps].map(id => TubeCAD.state.comps.find(c => c.id === id).label).join()) === "T1", "clicking a BOM line selects its parts on the sheet");
  {
    // a part clicked on the sheet brings its line into view in a short, scrolled-away list
    // about 85 px of list under the dock's head, however many lines its tabs and tools wrap to
    await cad.evaluate(() => { const bom = document.getElementById("bom"); bom.style.setProperty("--bom-h", (bom.querySelector(".bom-head").offsetHeight + 110) + "px"); TubeCAD.fitView(); });
    // the dock's new height resizes the canvas a frame or two later and the view follows it:
    // wait until the canvas and the view hold still, or the click lands beside T1
    await cad.waitForFunction(() => new Promise(res => {
      const snap = () => { const v = TubeCAD.state.view, r = document.getElementById("cad").getBoundingClientRect(); return [v.scale, v.ox, v.oy, r.x, r.y, r.width, r.height].join(); };
      const a = snap(); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => res(snap() === a), 50)));
    }), null, { timeout: 5000, polling: 100 }).catch(() => {});
    await cad.evaluate(() => { document.querySelector("#bom .bom-scroll").scrollTop = 0; });
    const t1 = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(c => c.label === "T1"); return { x: c.x, y: c.y + 10 }; });
    const [px, py] = await toScreen(t1.x, t1.y);
    // the toolbar may have wrapped since the start, so measure the canvas again
    const cb = await cad.locator("#cad").boundingBox();
    const [sx, sy] = await cad.evaluate(([x, y]) => { const v = TubeCAD.state.view; return [x * v.scale + v.ox, y * v.scale + v.oy]; }, [t1.x, t1.y]);
    await cad.mouse.click(cb.x + sx, cb.y + sy);
    const vis = await cad.evaluate(() => {
      const box = document.querySelector("#bom .bom-scroll"), tr = document.querySelector("#bom-table tbody tr.sel"), b = box.getBoundingClientRect(), r = tr && tr.getBoundingClientRect();
      return { text: tr ? tr.textContent : "", scrolled: box.scrollTop > 0, inView: !!r && r.top >= b.top + document.querySelector("#bom-table thead").offsetHeight - 1 && r.bottom <= b.bottom + 1,
        why: `list ${Math.round(b.height)} px high under a ${document.querySelector("#bom .bom-head").offsetHeight} px header, scrolled ${Math.round(box.scrollTop)}, line ${r ? Math.round(r.top - b.top) + "…" + Math.round(r.bottom - b.top) : "none"}, selected ${[...TubeCAD.state.sel.comps].map(id => TubeCAD.state.comps.find(c => c.id === id).label).join() || "nothing"}` };
    });
    check(/125ESE/.test(vis.text) && vis.scrolled && vis.inView, `selecting T1 on the sheet scrolls the BOM to its highlighted line (${vis.why})`);
    await cad.evaluate(() => document.getElementById("bom").style.removeProperty("--bom-h"));
  }
  {
    // an own unit price, the boards count, the total in the head and the order files
    const pr = cad.locator("#bom-table tr", { hasText: "R1-R4" }).locator("input.bom-price");
    await pr.fill("0,25"); await pr.press("Enter");
    await cad.fill("#bom-boards", "3"); await cad.press("#bom-boards", "Enter");
    const own = await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.params.price === 0.25).length);
    const head = await cad.locator("#bom-count").textContent(), line = await cad.locator("#bom-table tr", { hasText: "R1-R4" }).locator("td").last().textContent();
    check(own === 4 && /\$3\.00 for 3 boards/.test(head) && line.trim() === "$3.00", `a unit price typed in the BOM is kept on the parts; 4 × 3 boards × $0.25 in the line and the head (${head} | ${line})`);
    await cad.click("#btn-bom-export");
    const [dl] = await Promise.all([cad.waitForEvent("download"), cad.click('#bom [data-order="digikey"]')]);
    const order = (await readFile(await dl.path())).toString("utf8");
    check(dl.suggestedFilename() === "TA-001-order-DigiKey.csv" && order.startsWith("Quantity,Digi-Key Part Number,Manufacturer Part Number") && order.includes("12,,Vishay MRS25 100K,") && order.includes("6,,MFR-25FBF52-1K5,"), `DigiKey order file: the quantities for 3 boards by part number (${order.split("\r\n").slice(0, 4).join(" | ")})`);
    await cad.click("#btn-bom-export");
    const [dl2] = await Promise.all([cad.waitForEvent("download"), cad.click('#bom [data-order="lcsc"]')]);
    const lo = (await readFile(await dl2.path())).toString("utf8");
    check(/^12,C25803,Vishay MRS25 100K,/m.test(lo), "LCSC order file: the LCSC number with the quantity");
    await pr.fill(""); await pr.press("Enter");
    await cad.fill("#bom-boards", "1"); await cad.press("#bom-boards", "Enter");
  }
  await cad.click("#btn-bom-opts"); await cad.check("#bom-bench");
  check(await cad.locator("#bom-table tr", { hasText: "DC supply" }).count() === 1, "Sources & instruments (in the BOM's options menu) adds the bench supply");
  await cad.uncheck("#bom-bench"); await cad.keyboard.press("Escape");

  const files = {};
  for (const fmt of ["txt", "csv", "xlsx", "pdf"]) {
    await cad.click("#btn-bom-export");
    const [dl] = await Promise.all([cad.waitForEvent("download"), cad.click(`#bom [data-bom="${fmt}"]`)]);
    const path = await dl.path(); files[fmt] = { name: dl.suggestedFilename(), data: await readFile(path) };
  }
  const txt = files.txt.data.toString("utf8"), csv = files.csv.data.toString("utf8");
  check(files.txt.name === "TA-001-BOM.txt" && /BILL OF MATERIALS/.test(txt) && /R1-R4\s+Resistor\s+100kΩ/.test(txt) && /Vishay MRS25 100K/.test(txt), "TXT export: aligned table with the part numbers");
  check(csv.startsWith("﻿Item,Qty,Designators") && csv.includes('"R5, R7"') && csv.split("\r\n").filter(Boolean).length === bom.rows.length + 1, "CSV export: header, one row per line, quoted lists, UTF-8 mark");
  const x = files.xlsx.data, entries = [];
  for (let o = 0; o + 30 < x.length && x.readUInt32LE(o) === 0x04034b50;) {
    const n = x.readUInt16LE(o + 26), size = x.readUInt32LE(o + 18), name = x.toString("utf8", o + 30, o + 30 + n), body = x.subarray(o + 30 + n, o + 30 + n + size);
    entries.push({ name, crcOk: (await cad.evaluate(a => BomLib.crc32(new Uint8Array(a)), [...body])) === x.readUInt32LE(o + 14), body: body.toString("utf8") });
    o += 30 + n + size;
  }
  const sheet = (entries.find(e => e.name === "xl/worksheets/sheet1.xml") || {}).body || "";
  check(files.xlsx.name.endsWith(".xlsx") && entries.length === 7 && entries.every(e => e.crcOk) && sheet.includes("R1-R4") && sheet.includes("<autoFilter"), `XLSX export: a valid zip of ${entries.length} parts with the table`);
  const pdfs = files.pdf.data.toString("latin1");
  check(pdfs.startsWith("%PDF-1.4") && /\(BILL OF MATERIALS\) Tj/.test(pdfs) && /\(R1-R4\) Tj/.test(pdfs) && /page 1 of 1/.test(pdfs), "PDF export: a page with the title and the table");
  {
    // Find part numbers: a line with no number searched on DigiKey (here its real answer for
    // "RES 100K OHM 1/4W AXIAL", tests/fixtures/digikey), the parts that fit offered, Use all best, Undo
    const fx = JSON.parse(await readFile(new URL("../fixtures/digikey/res-100k-axial.json", import.meta.url), "utf8"));
    await cad.evaluate(() => { TubeCAD.state.comps.forEach(c => { if (/^R[1-4]$/.test(c.label)) { c.params.partno = ""; delete c.params.part; delete c.params.lcsc; } }); TubeCAD.commit(); });
    const asked = [];
    await cad.route("https://api.digikey.com/**", async route => {
      const u = route.request().url(), H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: H });
      const json = b => route.fulfill({ status: 200, contentType: "application/json", headers: H, body: JSON.stringify(b) });
      if (u.endsWith("/v1/oauth2/token")) return json({ access_token: "tok", expires_in: 599 });
      if (u.endsWith("/products/v4/search/keyword")) { const k = JSON.parse(route.request().postData()); asked.push(k); return json(/^RES 100K OHM/.test(k.Keywords) ? fx : { Products: [], ExactMatches: [] }); }
      return route.fulfill({ status: 404, headers: H, body: "" });
    });
    // LCSC (JLCPCB's stock) through jlcsearch: its real answer for "100k Through Hole Resistors" (tests/fixtures/jlcsearch)
    const jx = JSON.parse(await readFile(new URL("../fixtures/jlcsearch/res-100k-tht.json", import.meta.url), "utf8")), jasked = [];
    await cad.route("https://jlcsearch.tscircuit.com/**", async route => {
      const u = new URL(route.request().url()), q = u.searchParams.get("q") || "";
      jasked.push(q || u.pathname);
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(/^100k Through Hole/.test(q) ? jx : { components: [] }) });
    });
    const chip = await cad.locator("#bom-chips [data-f=nopn]").textContent();
    check(/No part number\s*\d/.test(chip), `a filter chip counts the lines with no part number (${chip.trim()})`);
    await cad.click("#bom-chips [data-f=nopn]");
    const shown = await cad.locator("#bom-table tbody tr[data-i]").count();
    check(shown >= 1 && (await cad.locator("#bom-table tbody tr[data-i]", { hasText: "Vishay" }).count()) === 0, `the chip shows only those lines (${shown})`);
    await cad.click("#bom-chips [data-f=all]");
    check(await cad.locator('#bom-chips [data-f="nolcsc"]').count() === 0, "no No LCSC # chip before any LCSC number is in use or searched for");
    await cad.click("#btn-bom-find");
    await cad.waitForFunction(() => !/Searching/.test(document.getElementById("bom-findbar").textContent) && !document.getElementById("btn-bom-find").disabled, null, { timeout: 15000 }).catch(() => {});
    const rk = asked.find(k => /^RES 100K OHM/.test(k.Keywords));
    check(!!rk && rk.FilterOptionsRequest && rk.FilterOptionsRequest.SearchOptions.includes("InStock"), `Find searches DigiKey by value, rating and mounting, in stock first (${rk ? rk.Keywords : asked.map(k => k.Keywords).join(" | ")})`);
    const row = cad.locator("#bom-table tbody tr[data-i]", { hasText: "R1-R4" });
    const txt = await row.locator("td.bom-pn").textContent();
    check(!jasked.includes("MFR-25FRF52-100K") && jasked.includes("100k Through Hole Resistors"), `Find asks LCSC by the line's own value, rating and mounting, not by DigiKey's suggestion (${jasked.slice(0, 4).join(" | ")})`);
    check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => !c.params.partno && !c.params.lcsc)), "Find fills no number by itself: only Use does");
    const nolc = cad.locator('#bom-chips [data-f="nolcsc"]');
    check(await nolc.count() === 1 && /No LCSC #\s*\d+/.test(await nolc.textContent()), `after the search the No LCSC # chip counts the lines without one (${await nolc.count() ? await nolc.textContent() : "none"})`);

    const lct = await row.locator("td.k-lcsc").textContent();
    check(/C2903229/.test(lct), `the LCSC # column offers a number in stock at JLCPCB (${lct.replace(/\s+/g, " ").trim().slice(0, 120)})`);
    check(/suggested/.test(txt) && /MFR-25FRF52-100K/.test(txt), `the line offers the best part that fits: Active, in stock, 100 kΩ ¼ W through-hole (${txt.replace(/\s+/g, " ").trim().slice(0, 80)})`);
    await row.locator(".bom-exp").click();
    const cands = await cad.locator("#bom-table tr.bom-detail .bom-cand").count(), why = await cad.locator("#bom-table tr.bom-detail .bom-cand").first().textContent();
    check(cands >= 3 && /in stock/.test(why) && /Active/.test(why), `its details list the candidates with the reasons (${cands})`);
    const lcc = await cad.locator("#bom-table tr.bom-detail .bom-lccands .bom-cand").count();
    check(lcc === 2 && /C2903229/.test(await cad.locator("#bom-table tr.bom-detail .bom-lccands").textContent()), `and LCSC's parts that fit, best first (${lcc})`);
    await row.locator(".bom-exp").click();
    await cad.click("#btn-bom-useall");
    const got = await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).map(c => `${c.params.partno}/${c.params.part && c.params.part.source}/${c.params.part && c.params.part.status}/${c.params.lcsc}`));
    check(got.length === 4 && got.every(g => g === "MFR-25FRF52-100K/DigiKey/Active/C2903229"), `Use all best puts the part, its DigiKey record, lifecycle and LCSC number on every part of the line (${got[0]})`);
    check(/in stock/.test(await row.locator("td.k-dk").textContent()), "the line then shows its DigiKey stock in the DigiKey # column");
    // the shops side by side (3.421): a line's details compare each shop's number, stock and price; Buy here picks one
    const rowR = () => cad.locator("#bom-table tbody tr[data-i]", { hasText: "R1-R4" }).first();
    await rowR().locator(".bom-exp").click();
    const cmp = cad.locator("#bom-table tr.bom-detail .bom-cmp-t");
    const cmpTxt = await cmp.count() ? (await cmp.textContent()).replace(/\s+/g, " ") : "none";
    check(await cmp.count() === 1 && /DigiKey/.test(cmpTxt) && /LCSC/.test(cmpTxt) && /lowest/.test(cmpTxt), `the line's details put the shops side by side, the lowest marked (${cmpTxt.slice(0, 120)})`);
    const buy = cad.locator("#bom-table tr.bom-detail .bom-cmp-t [data-buy]").first();
    if (await buy.count()) {
      const k = await buy.getAttribute("data-shop");
      await buy.evaluate(el => el.click());
      check(await cad.evaluate(k => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => c.params.shop === k), k), `Buy here buys the line at ${k}`);
      await cad.evaluate(() => TubeCAD.undo());
    }
    if (await cad.locator("#bom-table tr.bom-detail").count()) await rowR().locator(".bom-exp").click();
    // Choose shops (3.420): each choice's total first, then Apply picks every line's shop; one Undo takes it back
    await cad.locator("#bom-table tfoot [data-choose]").evaluate(el => el.click());
    await cad.waitForSelector("#shops-modal:not([hidden])", { timeout: 3000 }).catch(() => {});
    const plansTxt = (await cad.locator("#shops-plans").textContent()).replace(/\s+/g, " ");
    check(await cad.locator("#shops-plans tr").count() === 5 && /Cheapest per line/.test(plansTxt) && /LCSC only/.test(plansTxt), `Choose shops lists the choices with their totals (${plansTxt.trim().slice(0, 140)})`);
    await cad.locator("#shops-p-lcsc").evaluate(el => { el.checked = true; el.dispatchEvent(new Event("change")); });
    check(/Apply: \$/.test(await cad.locator("#btn-shops-apply").textContent()), "Apply says what the picked choice costs");
    await cad.click("#btn-shops-apply");
    check(await cad.locator("#shops-modal").isHidden() && await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => c.params.shop === "lcsc")), "LCSC only buys the line at LCSC");
    await cad.evaluate(() => TubeCAD.undo());
    check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => !c.params.shop)), "one Undo takes the choice back");
    // Best part: what "best" means reorders what was found, without searching again
    await cad.evaluate(() => { const el = document.querySelector('input[name="bom-prefer"][value="stock"]'); el.checked = true; el.dispatchEvent(new Event("change")); });
    check(/deepest stock/.test(await cad.evaluate(() => document.getElementById("status-sim").textContent)) && JSON.parse(await cad.evaluate(() => localStorage.getItem("tubecad_bom"))).prefer === "stock", "Best part → Most stock is kept and said");
    await cad.evaluate(() => { const el = document.querySelector('input[name="bom-prefer"][value="balanced"]'); el.checked = true; el.dispatchEvent(new Event("change")); });
    // the shop a line is bought from (3.418): one shop's price per line, a total row per shop
    const rowNow = () => cad.locator("#bom-table tbody tr[data-i]").filter({ hasText: "R1-R4" });
    const line = () => cad.evaluate(() => { const r = TubeCAD.bomData().rows.find(x => x.refs === "R1-R4"); return { shop: r.shop, picked: r.shopPicked, src: r.priceSrc, cost: r.lineCost }; });
    const before = await line();
    check(before.shop === "dk" && !before.picked && before.src === "DigiKey", `not picked, a line is bought from the first shop with a price (${JSON.stringify(before)})`);
    await rowNow().locator('input.bom-pick[data-pick="lcsc"]').evaluate(el => el.click());
    const lcLine = await line();
    check(lcLine.shop === "lcsc" && lcLine.picked && (lcLine.src === "LCSC" || lcLine.cost === null) && await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => c.params.shop === "lcsc")),
      `picking LCSC's circle buys every part of the line there, at LCSC's price only (${JSON.stringify(lcLine)})`);
    const foot = (await cad.locator("#bom-table tfoot").textContent()).replace(/\s+/g, " ");
    check(/Total/.test(foot) && /1 line/.test(foot), `the total row adds up each shop's lines and the bill (${foot.trim().slice(0, 80)})`);
    const ord = await cad.evaluate(() => [BomLib.toOrderCsv(TubeCAD.bomData(), "lcsc").csv, BomLib.toOrderCsv(TubeCAD.bomData(), "digikey").csv]);
    check(ord[0].includes("C2903229") && !ord[1].includes("MFR-25FRF52-100K"), "the line goes in LCSC's order file only");
    await rowNow().locator('input.bom-pick[data-pick="lcsc"]').evaluate(el => el.click());
    check((await line()).picked === false, "its circle clicked again lets the BOM choose");
    await cad.evaluate(() => { TubeCAD.undo(); TubeCAD.undo(); });
    await cad.evaluate(() => TubeCAD.undo());
    check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => !c.params.partno && !c.params.lcsc)), "one Undo takes them back");
    // a line with its own number JLCPCB does not stock (3.418.1): Search LCSC in its cell offers another maker's part of the same value
    await cad.evaluate(() => { TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).forEach(c => { c.params.partno = "RNF14FTD100K"; }); TubeCAD.commit(); });
    const lcCell = () => cad.locator("#bom-table tbody tr[data-i]").filter({ hasText: "R1-R4" }).locator("td.k-lcsc");
    // (Find has searched this line before: the cell offers the part at once; else Search LCSC asks)
    if (await lcCell().locator("[data-find]").count()) await lcCell().locator("[data-find]").evaluate(el => el.click());
    await cad.waitForFunction(() => { const tr = [...document.querySelectorAll("#bom-table tbody tr[data-i]")].find(t => t.textContent.includes("R1-R4")); return tr && /another maker/.test(tr.querySelector("td.k-lcsc").textContent); }, null, { timeout: 8000 }).catch(() => {});
    const alt = (await lcCell().textContent()).replace(/\s+/g, " ");
    check(/≈ .+, another maker/.test(alt) && /C2903229/.test(alt) && await lcCell().locator("[data-uselc]").count() === 1, `JLCPCB without the very part: the LCSC cell offers another maker's part of the same value (${alt.trim().slice(0, 90)})`);
    await lcCell().locator("[data-uselc]").evaluate(el => el.click());
    check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).every(c => c.params.lcsc === "C2903229" && c.params.partno === "RNF14FTD100K")), "Use puts its LCSC # on the line and keeps the part number");
    await cad.evaluate(() => { TubeCAD.undo(); TubeCAD.undo(); });
    // clearing search results (3.419): ✕ on a line, Clear results for the table; the numbers on the parts stay
    const clr = cad.locator("#bom-table tbody tr[data-i]").filter({ hasText: "R1-R4" }).locator("[data-clear]");
    check(await clr.count() === 1, "a searched line has its own ✕ to clear its search results");
    const pnBefore = await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).map(c => c.params.partno || "").join());
    await clr.evaluate(el => el.click());
    check(!/another maker/.test(await lcCell().textContent()) && await cad.locator("#bom-table tbody tr[data-i]").filter({ hasText: "R1-R4" }).locator("[data-clear]").count() === 0, "✕ clears that line's results");
    check(await cad.evaluate(() => TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).map(c => c.params.partno || "").join()) === pnBefore, "and leaves the parts as they were");
    await cad.click("#btn-bom-clear");
    check(await cad.locator("#bom-table tbody [data-clear]").count() === 0 && await cad.locator("#btn-bom-clear").count() === 0, "Clear results empties every line's results");
    await cad.evaluate(() => { TubeCAD.state.comps.filter(c => /^R[1-4]$/.test(c.label)).forEach(c => { delete c.params.partno; }); TubeCAD.commit(); });
    // the search box and sorting
    await cad.fill("#bom-search", "125ESE");
    check(await cad.locator("#bom-table tbody tr[data-i]").count() === 1, "typing in the filter box keeps the matching lines");
    await cad.fill("#bom-search", "zzz");
    check(/No lines match/.test(await cad.locator("#bom-table").textContent()), "no match says so, with a way back");
    await cad.click("#btn-bom-reset");
    await cad.click('#bom-table [data-sort="qty"]');
    const sorted = await cad.evaluate(() => ({ s: document.querySelector('#bom-table th[aria-sort="ascending"]') ? document.querySelector('#bom-table th[aria-sort="ascending"]').textContent : "", q: [...document.querySelectorAll("#bom-table tbody tr[data-i] td:nth-child(3)")].map(td => +td.textContent) }));
    check(/Qty/.test(sorted.s) && sorted.q.every((q, i) => !i || q >= sorted.q[i - 1]), `a column header sorts the lines and says so (${sorted.q.join()})`);
    await cad.click('#bom-table [data-sort="refs"]');
    await cad.unroute("https://api.digikey.com/**");
    await cad.unroute("https://jlcsearch.tscircuit.com/**");
  }
  await cad.keyboard.press("b");
  check(!(await cad.isVisible("#bom")), "B closes the panel again");
}

// --- Transistors, zener, LED; current stickers ------------------------------------
{
  // groups fold: Semiconductors starts closed, a click opens it and the browser remembers
  check(await cad.getByRole("button", { name: /^NPN transistor/ }).count() === 0, "palette: the Semiconductors group starts folded");
  await cad.locator(".pal-group", { hasText: "Semiconductors" }).click();
  check(await cad.evaluate(() => JSON.parse(localStorage.getItem("tubecad_palette")).closed.Semiconductors) === false, "palette: an opened group is remembered");
  // one search box for parts, part numbers, tubes and values
  const search = cad.locator("#pal-search");
  await search.fill("2n2222");
  const hit = await cad.locator("#palette .pal-item").allTextContents();
  {
    // germanium in the CAD: the Temperature field reaches the model, the leakage shows in the inspector and goes to SPICE
    const ge = await cad.evaluate(() => {
      const C = TubeCAD, L = CadLib.LIB, c = C.makeComp("pnp", { model: "AC128", temp: 45 }, 0, 0, 0), els = [];
      L.pnp.build(c, p => ({ C: 1, B: 2, E: 0 })[p], null, els);
      const q = els.find(e => e.kind === "BJT").model, f = L.pnp.fields.find(x => x.key === "temp");
      return { icbo: q.icbo, t: q.t, field: !!f, info: L.pnp.info(c) };
    });
    check(ge.field && ge.t === 45 && Math.abs(ge.icbo / 4e-6 - 4) < 1e-6 && /leakage ICBO 16µA \(4µA at 25 °C/.test(ge.info), `germanium AC128 at 45 °C: ICBO ${(ge.icbo * 1e6).toFixed(1)} µA (4 µA at 25 °C, doubling every 10 °C)`);
  }
  // germanium: by the Latin name, by the Cyrillic one (МП39Б), and by "germanium"
  await search.fill("мп39"); const ge1 = await cad.locator("#palette .pal-item").allTextContents();
  await search.fill("ac128"); const ge2 = await cad.locator("#palette .pal-item").allTextContents();
  await search.fill("germanium"); const ge3 = (await cad.locator("#palette .pal-item").allTextContents()).filter(t => /NPN|PNP/.test(t)).length;   // the germanium diodes match too
  check(ge1.length === 1 && /MP39B/.test(ge1[0]) && ge2.some(t => /PNP · AC128/.test(t)) && ge3 === 41, `the search finds the germanium transistors: "мп39" → ${ge1.join("")}, "ac128" → AC128, "germanium" → ${ge3} transistors`);
  await search.fill("el84"); const tubes = await cad.locator("#palette .pal-item").allTextContents();
  await search.fill("47k"); const val = await cad.locator("#palette .pal-item").first().textContent();
  await search.press("Enter");
  const placing = await cad.evaluate(() => TubeCAD.state.placing);
  await cad.keyboard.press("Escape"); await search.fill(""); await cad.keyboard.press("Escape");
  check(hit.length <= 2 && /NPN · 2N2222A/.test(hit[0]) && tubes.some(t => /^EL84/.test(t)) && /Resistor\s*47kΩ/.test(val) && placing && placing.type === "resistor" && placing.params.r === 47000,
    `palette search finds part numbers (${hit.join(" | ")}; PN2222A names the 2N2222A die too), tubes (EL84) and values ("47k" → ${val && val.replace(/\s+/g, " ")}; Enter picks it)`);
  {
    // the parts panel: every row shows its symbol, ↓ + Enter picks from the search, right-click
    // adds to Favorites (kept after a reload), a picked part goes to Recent, a part dragged onto the sheet is placed there
    // the rows in view (symbols are drawn as rows come near the view: none drawn far below it), then again scrolled to the end
    const inView = () => cad.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 100)));
      const L = document.querySelector("#palette .pal-list"), lr = L.getBoundingClientRect(), rows = [...L.querySelectorAll(".pal-item")].filter(el => el.offsetParent);
      const shown = rows.filter(el => { const r = el.getBoundingClientRect(); return r.bottom > lr.top && r.top < lr.bottom; });
      const ok = el => { const s = el.querySelector("img.pal-thumb").src; return s.startsWith("data:image/png") && s.length > 300; };
      return { n: shown.length, ok: shown.every(ok), drawn: rows.filter(ok).length, rows: rows.length };
    });
    const atTop = await inView();
    await cad.evaluate(() => { const L = document.querySelector("#palette .pal-list"); L.scrollTop = L.scrollHeight; });
    const end = await inView();
    await cad.evaluate(() => { document.querySelector("#palette .pal-list").scrollTop = 0; });
    check(atTop.n > 2 && atTop.ok && end.n > 2 && end.ok && atTop.drawn < atTop.rows, `palette: every part in view shows a picture of its symbol, at the top (${atTop.n} rows) and scrolled to the end (${end.n}); the rest wait to be drawn (${atTop.drawn} of ${atTop.rows} drawn at first)`);
    await search.fill("ecc83"); await search.press("ArrowDown"); await search.press("ArrowDown");
    const kb = await cad.evaluate(() => ({ marked: document.querySelector("#palette .pal-item.kb")?.textContent, preview: document.querySelector("#pal-preview .pal-pname b")?.textContent }));
    await search.press("Enter");
    const kbPick = await cad.evaluate(() => TubeCAD.state.placing);
    await cad.keyboard.press("Escape"); await search.fill(""); await cad.keyboard.press("Escape");
    check(kb.marked && kb.preview && kb.marked.startsWith(kb.preview) && kbPick && kbPick.type === "tube" && kb.marked.startsWith(kbPick.params.tube), `palette: ↓ marks a found part, the preview shows it, Enter picks it (${kb.preview})`);
    await cad.locator("#palette .pal-item", { hasText: "Zener diode" }).first().click({ button: "right" });
    const favs = await cad.evaluate(() => JSON.parse(localStorage.getItem("tubecad_palette")).fav.map(f => f.type));
    await cad.locator("#palette .pal-item", { hasText: "Zener diode" }).first().hover();
    const star = await cad.evaluate(() => document.querySelector("#pal-preview .pal-fav").classList.contains("on"));
    const before = await cad.evaluate(() => TubeCAD.state.comps.length);
    await cad.locator("#palette .pal-item", { hasText: "Zener diode" }).first().dragTo(cad.locator("#cad"), { targetPosition: { x: 420, y: 260 } });
    const dropped = await cad.evaluate(n => ({ n: TubeCAD.state.comps.length - n, last: TubeCAD.state.comps[TubeCAD.state.comps.length - 1].type, placing: !!TubeCAD.state.placing }), before);
    const top = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-group")].slice(0, 2).map(g => g.dataset.group));
    check(favs.includes("zener") && star && dropped.n === 1 && dropped.last === "zener" && !dropped.placing,
      `palette: right-click adds a part to Favorites (★ in the preview); dragging it onto the sheet places one (${JSON.stringify(dropped)})`);
    await cad.evaluate(() => TubeCAD.undo());
    check(top[0] === "Favorites", `palette: Favorites come first (${top.join(", ")})`);
  }
  for (const name of ["NPN transistor", "PNP transistor", "NPN, high voltage", "N-MOSFET, depletion", "P-MOSFET", "PNP, Fuzz Face", "NPN, AC128 pair", "PNP, small signal", "PNP, power", "Zener diode", "LED"])
    check(await cad.getByRole("button", { name: new RegExp("^" + name.replace(/[()]/g, "\\$&")) }).count() > 0, `palette offers "${name}" under Semiconductors`);
  {
    // Sources: DC supplies, then AC sources; ground and sheet connectors under their own group
    const pal = await cad.evaluate(() => {
      const out = {}; let g = null, sub = null;
      document.querySelectorAll("#palette .pal-group, #palette .pal-sub, #palette .pal-item").forEach(el => {
        if (el.classList.contains("pal-group")) { g = el.dataset.group; sub = null; out[g] = []; }
        else if (el.classList.contains("pal-sub")) sub = el.textContent;
        else if (g && el.offsetParent !== null) out[g].push((sub ? sub + ": " : "") + el.querySelector("span").textContent);
      });
      return out;
    });
    const src = (pal.Sources || []).join(" | "), gc = (pal["Ground & connectors"] || []).join(" | ");
    check(src === "DC supplies: DC supply | DC supplies: Power rail | DC supplies: Current source | DC supplies: Battery 9 V (PP3) | DC supplies: Battery 12 V (8 × AA) | DC supplies: Li-ion cell 18650 | DC supplies: LiPo pack 3S 2200 mAh | Chargers, protection and DC-DC modules: Li-ion charger TP4056 module | Chargers, protection and DC-DC modules: Protection board 1S (DW01A) | Chargers, protection and DC-DC modules: Protection board 2S 10 A | Chargers, protection and DC-DC modules: Protection board 3S 20 A, balancing | Chargers, protection and DC-DC modules: Protection board 4S 40 A, balancing | Chargers, protection and DC-DC modules: Li-ion charger MCP73831 | Chargers, protection and DC-DC modules: Power bank module IP5306 | Chargers, protection and DC-DC modules: Buck module LM2596 | Chargers, protection and DC-DC modules: Mini buck module MP1584 | Chargers, protection and DC-DC modules: Buck module XL4015, 5 A | Chargers, protection and DC-DC modules: Boost module MT3608 | Chargers, protection and DC-DC modules: Buck-boost module XL6009 | Chargers, protection and DC-DC modules: Isolated DC-DC B0505S, 5 V to 5 V | Chargers, protection and DC-DC modules: AC-DC module HLK-PM01, 5 V | Chargers, protection and DC-DC modules: AC-DC module IRM-05-5, 5 V 1 A | Chargers, protection and DC-DC modules: AC-DC module IRM-05-12, 12 V | Chargers, protection and DC-DC modules: AC-DC module IRM-10-5, 5 V 2 A | Chargers, protection and DC-DC modules: AC-DC module IRM-10-12, 12 V | AC sources: Signal generator | AC sources: AC mains | RF: RF port 1 (50 Ω) | RF: RF port 2 (50 Ω load) | RF: S-parameter block (Touchstone) | Logic: Clock or bit pattern | Instruments and records: Guitar pickup, single coil | Instruments and records: Guitar pickup, humbucker | Instruments and records: Phono cartridge, moving magnet | Instruments and records: Phono cartridge, moving coil | Controlled sources: Voltage-controlled voltage (E) | Controlled sources: Voltage-controlled current (G)"
      && gc === "Ground | Net label | Sheet connector | Hierarchical sheet | Sheet port (hierarchy) | Connectors: Jack, 6.35 mm switched | Connectors: RCA socket | Connectors: XLR female (input) | Connectors: XLR male (output) | Connectors: speakON NL4 | Connectors: Binding posts (speaker) | Connectors: Banana sockets 4 mm | Connectors: DC socket 2.1 mm (pedal) | Connectors: IEC mains inlet | Connectors: Terminal block | Connectors: Pin header | Connectors: Faston tab | RF connectors: SMA jack, edge launch | RF connectors: SMA jack, vertical | RF connectors: BNC jack, right angle | RF connectors: F jack (75 Ω) | RF connectors: U.FL socket (SMD) | Power connectors (XT): XT30 male, PCB | Power connectors (XT): XT30 female, PCB | Power connectors (XT): XT60 male, PCB | Power connectors (XT): XT60 female, PCB | Power connectors (XT): XT90 male, PCB | Power connectors (XT): XT90 female, PCB | Power connectors (XT): XT90-S female, anti-spark | Molex connectors: Molex KK 254 (2.54 mm) | Molex connectors: Molex Mini-Fit Jr. (4.2 mm) | Molex connectors: Molex Micro-Fit 3.0 (3 mm) | Molex connectors: Molex KK 396 (3.96 mm) | Molex connectors: Molex PicoBlade (1.25 mm) | Molex connectors: Molex SL (2.54 mm, latched) | Molex connectors: Molex Mega-Fit (5.7 mm) | Molex connectors: Molex Ultra-Fit (3.5 mm) | Molex connectors: Molex Milli-Grid (2 mm) | Molex connectors: Molex C-Grid III (2.54 mm)", `palette: Sources split into DC supplies and AC sources (${src}); Ground & connectors apart (${gc})`);
    // every germanium transistor has a row, under its own heading at the bottom of Semiconductors
    {
      const semi = pal.Semiconductors || [], ge = semi.filter(t => t.startsWith("Germanium transistors: "));
      const want = await cad.evaluate(() => Object.values(CadLib.BJTS).filter(m => m.ge).length);
      check(ge.length === want && want === 41 && semi.slice(-ge.length).every(t => ge.includes(t)) && !semi.some(t => /^Transistors: .*germanium/i.test(t)),
        `palette: Semiconductors › Germanium transistors lists all ${want} germanium BJTs at the bottom (${ge.length} rows)`);
    }
    // the current source: 2 mA from ground up into 10 kΩ gives 20 V; the inspector reads it
    await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, id) => C.compPins(c).find(p => p.id === id);
      const wire = (a, b, hFirst) => C.lRoute(a.x, a.y, b.x, b.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const I = add("isrc", { i: 2e-3 }, 200, 300), R = add("resistor", { r: 10e3 }, 320, 300, 1), g = add("ground", {}, 260, 400);
      wire(pin(I, "+"), pin(R, "1")); wire(pin(I, "-"), pin(g, "G")); wire(pin(R, "2"), pin(g, "G"));
      S.sel.comps.add(I.id); C.commit();
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Voltage across \(\+ to -\)\s*-?[\d.]+V/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const live = (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    const vI = +((/Voltage across \(\+ to -\)\s*([\d.]+)V/.exec(live) || [])[1]);
    check(Math.abs(vI - 20 * 10e6 / (10e6 + 10e3)) < 0.02 && /drives current uphill/.test(live), `current source: 2 mA into 10 kΩ reads 20 V across it (10 kΩ ∥ its 10 MΩ output resistance: ${vI} V) and warns it delivers power`);
    // one DC supply for B+ and bias: Polarity flips the sign, the Voltage field shows its size and keeps the sign
    {
      const id = await cad.evaluate(() => { const C = TubeCAD, S = C.state, b = C.makeComp("vdc", {}, 600, 300, 0); S.comps.push(b); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(b.id); C.commit(); return b.id; });
      const vOf = () => cad.evaluate(i => TubeCAD.state.comps.find(c => c.id === i).params.v, id);
      const v0 = await vOf();
      await cad.locator("#inspector .row", { hasText: "Polarity" }).locator("select").selectOption("-");
      const v1 = await vOf(), shown = await cad.locator("#inspector .row", { hasText: "Voltage" }).locator("input").inputValue();
      const volt = cad.locator("#inspector .row", { hasText: "Voltage" }).locator("input:not(.bom-lcsc)");
      await volt.fill("20"); await volt.press("Enter");
      const v2 = await vOf();
      await cad.locator("#inspector .row", { hasText: "Polarity" }).locator("select").selectOption("+");
      const v3 = await vOf();
      check(v0 === 300 && v1 === -300 && shown === "300" && v2 === -20 && v3 === 20, `DC supply polarity: ${v0} V → Negative ${v1} V (shown as ${shown}) → typed 20: ${v2} V → Positive ${v3} V`);
      await cad.evaluate(i => { const S = TubeCAD.state; S.comps = S.comps.filter(c => c.id !== i); S.sel.comps.clear(); TubeCAD.commit(); }, id);
    }
    // the signal generator's fields stand under Signal, Level and Output
    await cad.evaluate(() => { const C = TubeCAD, S = C.state, g = C.makeComp("siggen", {}, 600, 300, 0); S.comps.push(g); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(g.id); C.commit(); });
    const heads = await cad.evaluate(() => [...document.querySelectorAll("#inspector .insp-sub")].map(h => h.textContent).slice(0, 3).join(" / "));
    check(heads === "Signal / Level / Output", `signal generator inspector in sections (${heads})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // the transistor's Type list sorts the parts under Germanium and the Silicon headings (small signal, drivers, power)
    const groups = await cad.evaluate(() => {
      const f = CadLib.LIB.pnp.fields.find(x => x.key === "model"), opts = f.options({ params: {} }), by = {};
      opts.forEach(([k, , g]) => (by[g] = by[g] || []).push(k));
      return { ge: by.Germanium || [], si: Object.keys(by).filter(g => /^Silicon/.test(g)).flatMap(g => by[g]), groups: Object.keys(by), none: opts.filter(o => !o[2]).length };
    });
    check(groups.none === 0 && groups.ge.includes("AC128") && groups.ge.includes("MP39B") && !groups.ge.includes("BC557B") && groups.si.includes("BC557B") && groups.groups.includes("Silicon, small signal") && groups.groups.includes("Silicon, power"),
      `the PNP Type list puts ${groups.ge.length} germanium parts under Germanium and ${groups.si.length} under Silicon`);
  }
  {
    // op-amps: the palette's Integrated circuits group; a TL072 inverting ×−10 on ±15 V through the editor,
    // its inspector reading the gain and the clipping, the SPICE export, and the package's pin numbers
    const ics = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-group")].find(g => /Integrated circuits/.test(g.textContent)) ? [...document.querySelectorAll("#palette .pal-item")].filter(el => /TL07|LM741|LM301|LM324/.test(el.textContent)).length : 0);
    check(ics === 6, `palette: Integrated circuits offers the six op-amps (${ics})`);
    const build = amp => cad.evaluate(a => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot, label) => { const c = C.makeComp(type, params, x, y, rot || 0); if (label) c.label = label; S.comps.push(c); return c; };
      const pin = (c, id) => C.compPins(c).find(p => p.id === id);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const U = add("opamp", { model: "TL072" }, 400, 300, 0, "DA1.2"), G = add("siggen", { amp: a, freq: 1000, rs: 0 }, 200, 340);
      const Ri = add("resistor", { r: 10e3 }, 300, 260, 0), Rf = add("resistor", { r: 100e3 }, 400, 200, 0), RL = add("resistor", { r: 10e3 }, 500, 360, 1);
      const P = add("vdc", { v: 15 }, 600, 140), N = add("vdc", { v: 15 }, 600, 460), g1 = add("ground", {}, 200, 420), g2 = add("ground", {}, 340, 420), g3 = add("ground", {}, 600, 200), g4 = add("ground", {}, 660, 440), g5 = add("ground", {}, 500, 420);
      wire(pin(G, "+"), pin(Ri, "1"), false); wire(pin(Ri, "2"), pin(U, "-")); wire(pin(G, "-"), pin(g1, "G"));
      wire(pin(U, "+"), pin(g2, "G")); wire(pin(Rf, "1"), pin(Ri, "2"), false); wire(pin(Rf, "2"), pin(U, "OUT"), false);
      wire(pin(U, "OUT"), pin(RL, "1")); wire(pin(RL, "2"), pin(g5, "G"));
      wire(pin(U, "V+"), pin(P, "+"), false); wire(pin(P, "-"), pin(g3, "G")); wire(pin(U, "V-"), pin(N, "-"), false); wire(pin(N, "+"), pin(g4, "G"));
      S.sel.comps.add(U.id); C.commit();
    }, amp);
    const readOut = async () => {
      await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Output swing/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
      return (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    };
    await build(0.5);
    let live = await readOut();
    const pp = +((/Output swing\s*([\d.]+)Vpp/.exec(live) || [])[1]);
    const info = (await cad.textContent("#inspector")).replace(/\s+/g, " ");
    check(Math.abs(pp - 10) < 0.02 && !/clips/.test(live) && /Amplifier 2 of 2 in a DIP-8: pins 5 \(\+\), 6 \(−\), 7 \(out\)/.test(info), `op-amp: TL072 (DA1.2) inverting ×−10 gives ${pp} Vpp from 1 Vpp, on pins 5, 6, 7 of its DIP-8`);
    await build(2);
    live = await readOut();
    check(/clips/.test(live) && /Output swing\s*2[67][\d.]*Vpp/.test(live), `op-amp: 4 Vpp in clips at the TL072's swing (${(/Output swing\s*([\d.]+Vpp)/.exec(live) || [])[1]})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist ? TubeCAD.spiceNetlist() : "");
    check((/\.subckt OPAMP_TL072 INP INN OUT VP VN N1 N2/.test(sp) && /^X\S+ (\S+ ){7}OPAMP_TL072$/m.test(sp)), "SPICE export: the TL072 as a subcircuit");
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // power rails: two VCC arrows and a VCC sheet connector are one 9 V net fed by one ideal source;
    // a rail of another voltage on that net shows in Checks
    const pal = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-item")].some(el => /Power rail/.test(el.textContent)));
    const r = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, id) => C.compPins(c).find(p => p.id === id);
      const wire = (p, q) => C.lRoute(p.x, p.y, q.x, q.y, true).forEach(s => C.addSegment(...s));
      const V1 = add("rail", { name: "VCC", v: 9 }, 200, 200), V2 = add("rail", { name: "vcc", v: 9 }, 400, 200, 1), X = add("offsheet", { name: "VCC" }, 600, 200);
      const R1 = add("resistor", { r: 10e3 }, 200, 300, 1), R2 = add("resistor", { r: 10e3 }, 200, 420, 1), R3 = add("resistor", { r: 10e3 }, 400, 300, 1), R4 = add("resistor", { r: 10e3 }, 600, 300, 1);
      const g1 = add("ground", {}, 200, 500), g2 = add("ground", {}, 400, 400), g3 = add("ground", {}, 600, 400);
      wire(pin(V1, "1"), pin(R1, "1")); wire(pin(R1, "2"), pin(R2, "1")); wire(pin(R2, "2"), pin(g1, "G"));
      wire(pin(V2, "1"), pin(R3, "1")); wire(pin(R3, "2"), pin(g2, "G")); wire(pin(X, "1"), pin(R4, "1")); wire(pin(R4, "2"), pin(g3, "G"));
      S.sel.comps.add(V2.id); C.commit();
      return { mid: C.compPins(R1).find(p => p.id === "2"), v2: V2.id };
    });
    await cad.waitForFunction(() => { const S = TubeCAD.state; return !S.sim.busy && S.sim.result && S.sim.topo === TubeCAD.topo() && /Current supplied\s*[\d.]+\s*mA/.test(document.getElementById("insp-live").textContent); }, null, { timeout: 30000 });
    const live = (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    const got = await cad.evaluate(() => { const C = TubeCAD, S = C.state, T = C.topo(), R1 = S.comps.find(c => c.type === "resistor"), R4 = S.comps.filter(c => c.type === "resistor")[3];
      return { vMid: S.sim.result.dc.nodes[T.pinNet.get(R1.id + ":2")], vX: S.sim.result.dc.nodes[T.pinNet.get(R4.id + ":1")], sources: C.buildNetlist().elements.filter(e => e.kind === "V").length }; });
    const cur = (/Current supplied\s*([\d.]+)\s*mA/.exec(live) || [])[1];
    check(pal && got.sources === 1 && Math.abs(got.vMid - 4.5) < 1e-3 && Math.abs(got.vX - 9) < 1e-3 && Math.abs(+cur - 2.25) < 0.06,
      `power rail: two VCC rails and a VCC connector are one 9 V net from one source (${got.sources}), divider ${got.vMid && got.vMid.toFixed(3)} V, rail supplies ${cur} mA`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps.find(c => c.type === "rail" && c.params.name === "vcc").params.v = 5; TubeCAD.commit(); });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy, null, { timeout: 30000 });
    const issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(/Power rails on one net with different voltages: VCC 9V, vcc 5V/.test(issues), `power rail: Checks reports VCC 9 V against vcc 5 V on one net (${issues})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // regulators and JFETs: an LM317 set to 5 V by 240 Ω / 720 Ω from 12 V feeding a 2SK170 stage and
    // a TL431 at 10 V; the palette, the inspector, Checks, the BOM and the SPICE export
    const pal = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-item")].map(el => el.textContent.trim()));
    check(["LM317 adjustable", "79xx fixed, negative", "TL431 shunt reference", "N-JFET", "N-JFET, low noise", "P-JFET"].every(n => pal.some(t => t.includes(n))), "palette: regulators, the TL431 and JFETs");
    const ids = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, id) => C.compPins(c).find(p => p.id === id);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const P = add("vdc", { v: 12 }, 160, 300), U = add("reg", { model: "LM317" }, 300, 200), R1 = add("resistor", { r: 240 }, 380, 260, 1), R2 = add("resistor", { r: 720 }, 380, 380, 1);
      const RD = add("resistor", { r: 2.2e3 }, 520, 260, 1), J = add("njf", { model: "2SK170" }, 510, 360), RG = add("resistor", { r: 1e6 }, 440, 470, 1), RS = add("resistor", { r: 220 }, 520, 470, 1);
      const RK = add("resistor", { r: 1e3 }, 660, 260, 1), K = add("tl431", {}, 660, 400), RA = add("resistor", { r: 30e3 }, 760, 330, 1), RB = add("resistor", { r: 10e3 }, 760, 460, 1);
      const g = [160, 380, 440, 520, 660, 760].map(x => add("ground", {}, x, 560));
      wire(pin(P, "+"), pin(U, "I"), false); wire(pin(P, "-"), pin(g[0], "G"));
      wire(pin(U, "O"), pin(R1, "1")); wire(pin(R1, "2"), pin(U, "A")); wire(pin(R1, "2"), pin(R2, "1")); wire(pin(R2, "2"), pin(g[1], "G"));
      wire(pin(U, "O"), pin(RD, "1")); wire(pin(RD, "2"), pin(J, "D")); wire(pin(J, "G"), pin(RG, "1")); wire(pin(RG, "2"), pin(g[2], "G")); wire(pin(J, "S"), pin(RS, "1")); wire(pin(RS, "2"), pin(g[3], "G"));
      wire(pin(P, "+"), pin(RK, "1")); wire(pin(RK, "2"), pin(K, "K")); wire(pin(K, "A"), pin(g[4], "G"));
      wire(pin(RK, "2"), pin(RA, "1")); wire(pin(RA, "2"), pin(K, "R")); wire(pin(RA, "2"), pin(RB, "1")); wire(pin(RB, "2"), pin(g[5], "G"));
      S.sel.comps.add(U.id); C.commit();
      return { U: U.id, J: J.id, K: K.id };
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Headroom/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const live = (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    const got = await cad.evaluate(i => { const C = TubeCAD, S = C.state, T = C.topo(), v = (id, p) => S.sim.result.dc.nodes[T.pinNet.get(id + ":" + p)];
      return { out: v(i.U, "O"), vs: v(i.J, "S"), ka: v(i.K, "K"), issues: C.circuitIssues().join(" | ") }; }, ids);
    check(Math.abs(got.out - (1.25 * 4 + 50e-6 * 720)) < 0.02 && /Output \(OUT − ADJ\)\s*1\.2[45]/.test(live) && /Headroom \(IN − OUT\)\s*6\.9/.test(live),
      `LM317: 12 V in, ${got.out && got.out.toFixed(3)} V out (1.25 V × 4 + 50 µA × 720 Ω), the inspector reads ${(/Output \(OUT − ADJ\)\s*\S+/.exec(live) || [])[0]}`);
    check(got.vs > 0.3 && got.vs < 0.6 && Math.abs(got.ka - (2.495 * 4 + 2e-6 * 30e3)) < 0.03, `2SK170 self-bias ${got.vs && got.vs.toFixed(3)} V on 220 Ω, TL431 ${got.ka && got.ka.toFixed(3)} V (2.495 V × 4 + Iref·R1)`);
    check(!/LM317|TL431|2SK170/.test(got.issues), `Checks: nothing to report on the regulator, JFET and TL431 (${got.issues})`);
    // the regulator in dropout: 6 V in
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps.find(c => c.type === "vdc").params.v = 6; TubeCAD.commit(); });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && /dropout/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    const drop = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(/is in dropout/.test(drop), `Checks: an LM317 fed 6 V for 5 V out is in dropout (${drop})`);
    const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value}`).join(" | "));
    check(/Voltage regulator, adjustable LM317/.test(bom) && /JFET, N-channel 2SK170/.test(bom) && /Shunt voltage reference TL431/.test(bom), `BOM: the regulator, the JFET and the TL431 (${bom})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check(/\.subckt REG_LM317 IN OUT REF/.test(sp) && /\.subckt SHUNT_TL431 K A REF/.test(sp) && /\.model JN_2SK170 NJF\(VTO=-0\.82 BETA=0\.0134/.test(sp) && /^J\S+ \S+ \S+ \S+ JN_2SK170$/m.test(sp),
      "SPICE export: the LM317 and TL431 as subcircuits, the 2SK170 as SPICE's own JFET");
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // a bridge rectifier on a 420 V peak: a 400 V DF04M is over its VRRM, a DF10M is not; the inspector,
    // Checks, the BOM and the SPICE export (four diodes with their stored charge)
    const pal = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-item")].map(el => el.textContent.trim()));
    check(["Bridge rectifier", "Diode, ultrafast", "Diode, Schottky", "Diode, SiC Schottky"].every(n => pal.some(t => t.includes(n))), "palette: bridge rectifier, fast, Schottky and SiC diodes");
    const id = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const G = add("siggen", { amp: 420, freq: 50, rs: 1 }, 200, 300), BR = add("bridge", { model: "DF04M" }, 400, 300);
      const CR = add("electrolytic", { c: 47e-6 }, 560, 360, 1), RL = add("resistor", { r: 20e3, w: "10" }, 660, 360, 1), g = [400, 560, 660].map(x => add("ground", {}, x, 460));
      wire(pin(G, "+"), pin(BR, "AC1")); wire(pin(G, "-"), pin(BR, "AC2")); wire(pin(BR, "-"), pin(g[0], "G"));
      wire(pin(BR, "+"), pin(CR, "+")); wire(pin(CR, "-"), pin(g[1], "G")); wire(pin(BR, "+"), pin(RL, "1")); wire(pin(RL, "2"), pin(g[2], "G"));
      S.sel.comps.add(BR.id); C.commit();
      return BR.id;
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Peak reverse/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const live = (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    const out = await cad.evaluate(i => { const C = TubeCAD, T = C.topo(), w = C.state.sim.result.tran.nodes[T.pinNet.get(i + ":+")]; return w.reduce((a, b) => a + b, 0) / w.length; }, id);
    let issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(out > 395 && out < 418 && /Peak reverse voltage\s*4[01]\d/.test(live) && /DF04M\) sees 4[01]\d V in reverse, more than its 400 V rating/.test(issues),
      `bridge: ${out && out.toFixed(1)} V average from a 420 V peak, ${(/Peak reverse voltage\s*[\d.]+\s*V/.exec(live) || [])[0]}; Checks: ${issues}`);
    await cad.evaluate(i => { const S = TubeCAD.state; S.comps.find(c => c.id === i).params.model = "DF10M"; TubeCAD.commit(); }, id);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && !/DF04M/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(!/in reverse|average/.test(issues), `Checks: a 1000 V DF10M is fine there (${issues})`);
    const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value}`).join(" | "));
    check(/Bridge rectifier DF10M/.test(bom), `BOM: the bridge (${bom})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check((sp.match(/^\.model DMOD_\S+ D\(Is=7e-9 N=1\.8 TT=0\.0000043\)$/gm) || []).length === 4, "SPICE export: the bridge's four diodes with TT");
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // XT power connectors: a male XT60 on the board and an XT90-S female on a lead get XP1 and XS1, the
    // BOM their Amass order codes; the inspector offers every model and shows the code as the part number
    const got = await cad.evaluate(async () => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const a = C.makeComp("xt", { model: "XT60PW-M" }, 300, 300, 0), b = C.makeComp("xt", { model: "XT90S-F" }, 500, 300, 0); S.comps.push(a, b);
      S.sel.comps.add(a.id); C.commit(); C.updateInspector && C.updateInspector();
      await new Promise(r => setTimeout(r, 200));
      const sel = [...document.querySelectorAll("#inspector select")].find(el => [...el.options].some(o => o.value === "XT90S-F"));
      const pn = [...document.querySelectorAll("#inspector input[type=text]")].find(el => el.placeholder === "XT60PW-M30.G.Y");
      return { labels: S.comps.map(c => c.label).join(" "), options: sel ? sel.options.length : 0, pn: !!pn, bom: C.bomData().rows.map(r => `${r.refs} ${r.partno} ${r.rating}`).join(" | ") };
    });
    check(got.labels === "XP1 XS1", `XT: a male is XP, a female XS (${got.labels})`);
    check(got.options === 15 && got.pn, `XT: the Model list has all 15 models (${got.options}); the order code shows in Part number (${got.pn})`);
    check(/XP1 XT60PW-M30\.G\.Y 35 A, 500 V DC/.test(got.bom) && /XS1 XT90S-F\.G\.Y 45 A/.test(got.bom), `XT: BOM order codes and ratings (${got.bom})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // Molex headers: a Mini-Fit Jr. with its Pins set to 8 and a right-angle KK 254; the Pins list follows the family
    // and the mount, the Molex number shows as the part number and goes to the BOM with the rating
    const got = await cad.evaluate(async () => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const a = C.makeComp("molex", { family: "minifit", pins: 8 }, 300, 300, 0); S.comps.push(a);
      const b = C.makeComp("molex", { family: "kk254", pins: 3, mount: "ra" }, 500, 300, 0); S.comps.push(b);
      S.sel.comps.add(a.id); C.commit(); C.updateInspector && C.updateInspector();
      await new Promise(r => setTimeout(r, 200));
      const sels = [...document.querySelectorAll("#inspector select")];
      const fam = sels.find(el => [...el.options].some(o => o.value === "picoblade")), pins = sels.find(el => [...el.options].some(o => o.value === "24"));
      const pn = [...document.querySelectorAll("#inspector input[type=text]")].find(el => el.placeholder === "0039281083");
      return { labels: S.comps.map(c => c.label).join(" "), fam: fam ? fam.options.length : 0, counts: pins ? [...pins.options].map(o => o.value).join(",") : "", pn: !!pn,
        bom: C.bomData().rows.map(r => `${r.refs} ${r.partno} ${r.rating}`).join(" | ") };
    });
    check(got.labels === "XP1 XP2", `Molex: designators XP (${got.labels})`);
    check(got.fam === 10 && got.counts === "2,4,6,8,10,12,14,16,18,20,22,24" && got.pn, `Molex: ten families, the Mini-Fit's pin counts (${got.counts}), its number in Part number (${got.pn})`);
    check(/XP1 0039281083 7 A, 600 V/.test(got.bom) && /XP2 0022053031 4 A, 250 V/.test(got.bom), `Molex: BOM numbers and ratings (8-pin Mini-Fit derated to 7 A) (${got.bom})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }

  {
    // a mains input: IEC inlet, T1A fuse, varistor, inrush limiter, KBU8K bridge into a 350 V reservoir and
    // a 1 kΩ load. The fuse runs above 75 % of its rating and the capacitor above 80 % (Checks); the NTC
    // settles hot; a 2 A fuse clears the warning. The BOM and the SPICE export carry the new parts.
    const pal = await cad.evaluate(() => [...document.querySelectorAll("#palette .pal-item")].map(el => el.textContent.trim()));
    check(["Fuse", "Inrush limiter (NTC)", "Varistor (MOV)", "IEC mains inlet", "Terminal block", "Pin header", "Faston tab", "Jack, 6.35 mm switched", "RCA socket"].every(n => pal.some(t => t.includes(n))),
      "palette: fuse, NTC, MOV and the connectors");
    const ids = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const G = add("siggen", { amp: 325, freq: 50, rs: 0.5 }, 150, 300), X = add("iec", {}, 300, 300), F = add("fuse", { a: 1 }, 420, 200), N = add("ntc", { model: "SL22 10005" }, 540, 200);
      const M = add("mov", { model: "S10K275" }, 480, 300, 1), BR = add("bridge", { model: "KBU8K" }, 660, 300), CR = add("electrolytic", { c: 100e-6, v: "350" }, 760, 330, 1), RL = add("resistor", { r: 1000, w: "20" }, 840, 330, 1);
      const g = [[240, 340], [600, 310], [760, 370], [840, 380]].map(([x, y]) => add("ground", {}, x, y));
      wire(pin(G, "+"), pin(X, "L")); wire(pin(G, "-"), pin(X, "N"), false); wire(pin(X, "PE"), pin(g[0], "G"));
      wire(pin(X, "L"), pin(F, "1"), false); wire(pin(F, "2"), pin(N, "1")); wire(pin(F, "2"), pin(M, "1")); wire(pin(M, "2"), pin(X, "N"), false);
      wire(pin(N, "2"), pin(BR, "AC1")); wire(pin(BR, "AC2"), pin(M, "2")); wire(pin(BR, "-"), pin(g[1], "G"));
      wire(pin(BR, "+"), pin(CR, "+")); wire(pin(CR, "-"), pin(g[2], "G")); wire(pin(BR, "+"), pin(RL, "1")); wire(pin(RL, "2"), pin(g[3], "G"));
      S.sel.comps.add(N.id); C.commit();
      return { F: F.id, N: N.id };
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Resistance, hot/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const live = (await cad.textContent("#insp-live")).replace(/\s+/g, " ");
    let issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    const hot = await cad.evaluate(i => TubeCAD.state.sim.result.ntc[i], ids.N);
    check(hot && hot.r > 1 && hot.r < 3 && hot.i > 0.6 && hot.i < 1 && /Resistance, hot\s*[12][.,]\d/.test(live), `NTC: ${hot && hot.r.toFixed(2)} Ω hot at ${hot && hot.i.toFixed(2)} A rms (${(/Resistance, hot\s*\S+\s*\S*/.exec(live) || [])[0]})`);
    check(/FU1 \(T1A\) runs at [89]\d % of its rating/.test(issues) && /C1 runs at 9\d % of its 350 V rating/.test(issues) && !/RU1|RK1|Unconnected|Shorted/.test(issues), `Checks: the fuse and the capacitor near their ratings, the MOV and NTC fine (${issues})`);
    await cad.evaluate(i => { const S = TubeCAD.state; S.comps.find(c => c.id === i).params.a = "2"; TubeCAD.commit(); }, ids.F);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && !/FU1/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(!/FU1/.test(issues), `Checks: a T2A fuse is fine there (${issues})`);
    const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value} ${r.rating}`).join(" | "));
    check(/FU1 Fuse, time-lag, 5 × 20 mm T2\s?A 250 V/.test(bom) && /RK1 Inrush current limiter \(NTC\) SL22 10005/.test(bom) && /RU1 Varistor \(MOV\) S10K275/.test(bom) && /XP1 IEC mains inlet/.test(bom) && /C1 Capacitor, electrolytic 100\s?µF 350 V/.test(bom),
      `BOM: fuse, NTC, MOV, inlet and the rated capacitor (${bom})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check(/^\* \S+: NTC inrush limiter, self-heated as simulated \(10 ohm at 25 C\)\nR\S+ \S+ \S+ [12]\.\d+$/m.test(sp) && (sp.match(/^\.model DMOD_\S+ D\(Is=\S+ N=475\.2\d+\)$/gm) || []).length === 2,
      "SPICE export: the NTC at its hot resistance, the varistor's two junctions");
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // an 0A2 fed from 300 V through 10 kΩ: lit at about 151 V, 15 mA (no warnings); through 47 kΩ
    // it has 3 mA, under the 5 mA it needs (Checks). The BOM names its socket; SPICE gets a breakdown diode
    const ids = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const G = add("vdc", { v: 300 }, 200, 300), R = add("resistor", { r: 10e3, w: "5" }, 330, 200), V = add("gasreg", { model: "0A2" }, 450, 300);
      const g = [[200, 340], [450, 360]].map(([x, y]) => add("ground", {}, x, y));
      wire(pin(G, "+"), pin(R, "1"), false); wire(pin(R, "2"), pin(V, "A")); wire(pin(G, "-"), pin(g[0], "G")); wire(pin(V, "K"), pin(g[1], "G"));
      S.sel.comps.add(V.id); C.commit();
      return { R: R.id, V: V.id };
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /lit \(regulating\)/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const d = await cad.evaluate(i => TubeCAD.state.sim.result.dc.devices[i].main, ids.V);
    let issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(d.q === 1 && d.vd > 150.5 && d.vd < 152.5 && d.i > 0.014 && d.i < 0.0152 && !/VL1/.test(issues), `0A2: lit at ${d.vd.toFixed(1)} V, ${(d.i * 1000).toFixed(1)} mA, no warnings (${issues})`);
    await cad.evaluate(i => { const S = TubeCAD.state; S.comps.find(c => c.id === i).params.r = 47e3; TubeCAD.commit(); }, ids.R);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && /VL1/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(/VL1 \(0A2\) carries 3[.,]\d+\s?mA, less than the 5 mA it needs to regulate/.test(issues), `Checks: an 0A2 starved of current (${issues})`);
    const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value} ${r.rating}`).join(" | "));
    check(/VL1 Gas voltage regulator tube 0A2 150 V, 5–30 mA, B7G socket/.test(bom), `BOM: the regulator (${bom})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check(/^B\S+ \S+ \S+ I=V\(\S+\)\/1e10\+0\.000625\*\(max\(\(V\(\S+\)-150\)\/0\.05,0\)\+ln\(1\+exp\(-abs\(/m.test(sp), "SPICE export: the lit regulator as a B source, 150 V and 80 Ω");
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  {
    // a G5LE-1 relay with its 12 V coil on a 12 V supply: pulled in, its NO contact feeding a 1 kΩ load
    // from a second supply; the BOM row, and SPICE switches. Then a vactrol's LED through 1 kΩ from 12 V
    // (about 10 mA: the cell near 1 kΩ), and through 150 Ω (over its 40 mA: Checks)
    const ids = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const G = add("vdc", { v: 12 }, 200, 300), K = add("relay", { model: "G5LE-1", v: "12" }, 450, 300), G2 = add("vdc", { v: 5 }, 600, 400), R = add("resistor", { r: 1e3 }, 600, 200);
      const g = [[200, 360], [430, 380], [600, 460], [680, 260]].map(([x, y]) => add("ground", {}, x, y));
      wire(pin(G, "+"), pin(K, "A1")); wire(pin(G, "-"), pin(g[0], "G")); wire(pin(K, "A2"), pin(g[1], "G"));
      wire(pin(K, "11"), pin(G2, "+")); wire(pin(G2, "-"), pin(g[2], "G")); wire(pin(K, "14"), pin(R, "1"), false); wire(pin(R, "2"), pin(g[3], "G"));
      S.sel.comps.add(K.id); C.commit();
      return { K: K.id, R: R.id };
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /pulled in \(COM to NO\)/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const vr = await cad.evaluate(i => { const C = TubeCAD, c = C.state.comps.find(k => k.id === i); return C.state.sim.result.dc.nodes[C.topo().pinNet.get(c.id + ":1")]; }, ids.R);
    check(Math.abs(vr - 5) < 0.01, `relay: pulled in, its NO contact feeds the load ${vr.toFixed(3)} V`);
    const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value} ${r.rating}`).join(" | "));
    check(/K1 Relay, SPDT Omron G5LE-1 DC12 SPDT power relay/.test(bom), `BOM: the relay (${bom})`);
    const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check(/^\.model SNO_\S+ SW\(VT=5\.1 VH=3\.9 RON=0\.1 ROFF=10000000000\)$/m.test(sp) && /^S\S+_1NC /m.test(sp), "SPICE export: the relay's contacts as switches with its hysteresis");
    // the coil switched by a transistor with nothing across it: Checks asks for a diode. Then 12 V rms
    // 5 Hz straight on the 12 V DC coil: it chatters (pulled in part of each cycle, its current below
    // must-release longer than the armature's release time), the inspector and Checks say so, and under
    // Animate the contacts open and close. At 50 Hz it holds, and Checks says it buzzes
    const build = ac => cad.evaluate(ac => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const pin = (c, p) => C.compPins(c).find(q => q.id === p), wire = (p, q, h) => C.lRoute(p.x, p.y, q.x, q.y, h).forEach(s => C.addSegment(...s));
      const at = (type, params, rot, pid, to, dx, dy) => { const c = C.makeComp(type, params, 0, 0, rot); const p = pin(c, pid); c.x = to.x + dx - p.x; c.y = to.y + dy - p.y; S.comps.push(c); wire(to, pin(c, pid), dx !== 0); return c; };
      const rail = (to, dy) => at("rail", { name: "+12V", v: 12 }, 0, "1", to, 0, dy), gnd = (to, dx, dy) => at("ground", {}, 0, "G", to, dx, dy);
      const K = C.makeComp("relay", { model: "G5LE-1", v: "12" }, 400, 300, 0); S.comps.push(K);
      rail(pin(K, "11"), 40);
      let R = at("resistor", { r: 1e3 }, 1, "1", pin(K, "14"), 0, -40); if (pin(R, "2").y > pin(R, "1").y) { S.comps.pop(); S.wires.pop(); R = at("resistor", { r: 1e3 }, 3, "1", pin(K, "14"), 0, -40); }
      gnd(pin(R, "2"), 0, -20);
      if (ac) { const G = at("siggen", { wave: "sine", freq: ac, amp: 12 * Math.SQRT2, rs: 0.1 }, 0, "+", pin(K, "A1"), -60, -20); gnd(pin(G, "-"), 0, 20); gnd(pin(K, "A2"), 0, 20); }
      else { rail(pin(K, "A1"), -20); const Q = at("npn", {}, 0, "C", pin(K, "A2"), 0, 40); gnd(pin(Q, "E"), 0, 20); const RB = at("resistor", { r: 4700 }, 0, "2", pin(Q, "B"), -20, 0); rail(pin(RB, "1"), -20); }
      S.sel.comps.add(K.id); C.commit(); return K.id;
    }, ac);
    await build(false);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /pulled in/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    check((await cad.evaluate(() => TubeCAD.circuitIssues())).some(t => /K1 \(G5LE-1\) is switched by VT1 with nothing across its coil: .*Put a diode across the coil/.test(t)), "Checks: a transistor switching the coil with nothing across it");
    await build(50);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /AC rms/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const hold = await cad.evaluate(() => ({ insp: document.getElementById("insp-live").textContent.replace(/\s+/g, " "), issues: TubeCAD.circuitIssues() }));
    check(/pulled in \(COM to NO\)/.test(hold.insp) && /armature holds through the zero crossings/.test(hold.insp) && hold.issues.some(t => /K1 \(G5LE-1\) has AC across its DC coil: it holds through the zero crossings, but its armature buzzes/.test(t)), `12 V rms 50 Hz on the coil: it holds (its release time spans the zero crossings), the inspector and Checks say it buzzes (${hold.insp.slice(0, 160)})`);
    const kid = await build(5);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /of the time/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 });
    const ch = await cad.evaluate(() => ({ insp: document.getElementById("insp-live").textContent.replace(/\s+/g, " "), issues: TubeCAD.circuitIssues() }));
    const share = +((/pulled in (\d+) % of the time/.exec(ch.insp) || [])[1] || 0);
    check(share > 30 && share < 90 && /Coil voltage \(AC rms\)\s*1[12]\.\d+V/.test(ch.insp) && /contacts chatter/.test(ch.insp), `a DC coil on AC: pulled in ${share} % of the time, its AC rms shown, chatter noted (${ch.insp.slice(0, 220)})`);
    check(ch.issues.some(t => /K1 \(G5LE-1\) has AC across its DC coil and chatters/.test(t)), `Checks: the chattering relay (${ch.issues.join(" / ")})`);
    await cad.evaluate(() => TubeCAD.setAnim(true));
    const states = new Set();
    for (let i = 0; i < 30 && states.size < 2; i++) { states.add(await cad.evaluate(id => TubeCAD.relayOn(TubeCAD.state.comps.find(c => c.id === id)), kid)); await cad.waitForTimeout(40); }
    await cad.evaluate(() => TubeCAD.setAnim(false));
    check(states.has(true) && states.has(false), "Animate: the chattering relay's contacts open and close with the cycle");
    const v = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const G = add("vdc", { v: 12 }, 200, 300), R = add("resistor", { r: 1e3 }, 300, 200), U = add("vactrol", {}, 450, 300);
      const g = [[200, 360], [400, 380]].map(([x, y]) => add("ground", {}, x, y));
      wire(pin(G, "+"), pin(R, "1"), false); wire(pin(R, "2"), pin(U, "A")); wire(pin(G, "-"), pin(g[0], "G")); wire(pin(U, "K"), pin(g[1], "G"));
      S.sel.comps.add(U.id); C.commit();
      return { R: R.id, U: U.id };
    });
    await cad.waitForFunction(i => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && TubeCAD.state.sim.result.dc.devices[i] && /Cell resistance\s*\d/.test(document.getElementById("insp-live").textContent), v.U, { timeout: 30000 });
    const d = await cad.evaluate(i => TubeCAD.state.sim.result.dc.devices[i].main, v.U);
    let issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(d.r > 900 && d.r < 1200 && d.light > 0.009 && d.light < 0.011 && !/U1 \(/.test(issues), `vactrol: ${(d.light * 1000).toFixed(1)} mA in its LED, the cell ${d.r.toFixed(0)} Ω (${issues})`);
    check(await cad.evaluate(i => TubeCAD.ledLevel(TubeCAD.state.comps.find(c => c.id === i)) > 0.9, v.U), "vactrol: its LED lit by its current");
    await cad.evaluate(i => { const S = TubeCAD.state; S.comps.find(c => c.id === i).params.r = 150; TubeCAD.commit(); }, v.R);
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && /U1 \(VTL5C3\)/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    check(/U1 \(VTL5C3\) has 6\d[.,]\d+\s?mA in its LED, more than the 40 mA/.test(issues), `Checks: a vactrol's LED over its current (${issues})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
    // a neon on the mains through 330 kΩ: lit on both half-cycles, so it glows settled and under
    // Animate; a magic eye with −4 V on its grid: the shadow about half open, read in the inspector
    // and drawn; an LM3886 without its mute resistor: Checks says it is muted; the BOM and SPICE
    const n = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const M = add("mains", {}, 200, 300), R = add("resistor", { r: 330e3 }, 330, 270), N = add("neon", {}, 450, 330, 1), g = add("ground", {}, 300, 440);
      wire(pin(M, "L"), pin(R, "1")); wire(pin(R, "2"), pin(N, "A")); wire(pin(N, "K"), pin(g, "G"), false); wire(pin(M, "N"), pin(g, "G"), false);
      S.sel.comps.add(N.id); C.commit();
      return N.id;
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Lit over the settled cycle/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 }).catch(() => {});
    check(/Lit over the settled cycle/.test(await cad.textContent("#insp-live")) && await cad.evaluate(i => TubeCAD.ledLevel(TubeCAD.state.comps.find(c => c.id === i)) > 0.5, n), "neon on the mains: lit, glowing settled");
    await cad.evaluate(() => TubeCAD.setAnim(true));
    // its level at 100 moments of the animated cycle (set directly: the page may not be drawing frames)
    const lv = await cad.evaluate(i => { const S = TubeCAD.state, c = S.comps.find(k => k.id === i), out = []; for (let k = 0; k < 100; k++) { S.anim.phase = k / 100; out.push(TubeCAD.ledLevel(c)); } return out; }, n);
    await cad.evaluate(() => TubeCAD.setAnim(false));
    check(Math.max(...lv) > 0.8 && lv.filter(v => v < 0.3).length >= 4, `neon under Animate: dark at the zero crossings, bright between (${lv.map(v => v.toFixed(2)).join(" ")})`);
    const e = await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      const B = add("vdc", { v: 250 }, 200, 300), R = add("resistor", { r: 1e6 }, 640, 270), E = add("eye", {}, 500, 330), G = add("vdc", { v: 4 }, 380, 450, 2), g = add("ground", {}, 380, 560);
      wire(pin(B, "+"), pin(E, "T")); wire(pin(B, "+"), pin(R, "1")); wire(pin(R, "2"), pin(E, "P"), false); wire(pin(G, "-"), pin(E, "G"), false); wire(pin(G, "+"), pin(g, "G"), false); wire(pin(E, "K"), pin(g, "G"), false); wire(pin(B, "-"), pin(g, "G"), false);
      S.sel.comps.add(E.id); C.commit();
      return E.id;
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /Shadow\s*\d+°/.test(document.getElementById("insp-live").textContent), null, { timeout: 30000 }).catch(() => {});
    const sh = +((/Shadow\s*(\d+)°/.exec(await cad.textContent("#insp-live")) || [])[1]);
    const el = await cad.evaluate(i => TubeCAD.eyeLevel(TubeCAD.state.comps.find(c => c.id === i)), e);
    check(sh >= 30 && sh <= 50 && el && Math.abs(90 * el.shadow - sh) < 1 && el.glow > 0.9, `magic eye: 6E5 at −4 V on its grid, the shadow ${sh}° (inspector) and drawn so, the target lit`);
    const sp7 = await cad.evaluate(() => TubeCAD.spiceNetlist());
    check(/^\.subckt TRIODE_6E5 A G K$/m.test(sp7) && /^B\S*target /m.test(sp7), "SPICE export: the eye's triode and its target");
    await cad.evaluate(() => {
      const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.sel.comps.clear(); S.sel.wires.clear();
      const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
      const pin = (c, p) => C.compPins(c).find(q => q.id === p);
      const wire = (p, q, hFirst) => C.lRoute(p.x, p.y, q.x, q.y, hFirst !== false).forEach(s => C.addSegment(...s));
      // ±28 V (the negative one turned over: + at the bottom, to ground); the mute pin left open
      const P = add("vdc", { v: 28 }, 150, 250), Q = add("vdc", { v: 28 }, 200, 500, 2), U = add("chipamp", { model: "LM3886" }, 500, 350), g = add("ground", {}, 300, 600), g2 = add("ground", {}, 420, 380), g3 = add("ground", {}, 440, 440);
      wire(pin(P, "+"), pin(U, "V+")); wire(pin(Q, "-"), pin(U, "V-")); wire(pin(P, "-"), pin(g, "G"), false); wire(pin(Q, "+"), pin(g, "G"), false);
      wire(pin(U, "+"), pin(g2, "G")); wire(pin(U, "-"), pin(U, "OUT")); wire(pin(U, "GND"), pin(g3, "G"), false);
      C.commit();
    });
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && /muted/.test(TubeCAD.circuitIssues().join(" ")), null, { timeout: 30000 }).catch(() => {});
    issues = await cad.evaluate(() => TubeCAD.circuitIssues().join(" | "));
    const bom7 = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => `${r.refs} ${r.desc} ${r.value} ${r.rating}`).join(" | "));
    check(/DA1 \(LM3886\) is muted/.test(issues) && /DA1 Power amplifier IC LM3886 TO-220-11/.test(bom7), `LM3886: Checks warns it is muted without its mute resistor; the BOM row (${issues} · ${bom7})`);
    await cad.evaluate(() => { const S = TubeCAD.state; S.comps = []; S.wires = []; S.sel.comps.clear(); TubeCAD.commit(); });
  }
  // 12AX7 with red-LED cathode bias, MJE340 follower on its anode, 1N4742A shunt regulator from B+
  await cad.evaluate(() => {
    const S = TubeCAD.state, C = TubeCAD; S.comps = []; S.wires = [];
    const add = (t, p, x, y, rot, label) => { const c = C.makeComp(t, p, x, y, rot || 0); if (label) c.label = label; S.comps.push(c); return c; };
    const poly = (...pts) => { for (let i = 0; i + 3 < pts.length; i += 2) S.wires.push({ id: "s" + S.wires.length, x1: pts[i], y1: pts[i + 1], x2: pts[i + 2], y2: pts[i + 3] }); };
    add("vdc", { v: 300 }, 200, 300, 0, "G1"); add("ground", {}, 200, 330);
    add("resistor", { r: 47000 }, 400, 200, 1, "R1"); add("tube", { tube: "12AX7" }, 400, 320, 0, "VL1");
    add("led", { color: "red" }, 400, 400, 1, "HL1"); add("ground", {}, 400, 420);
    add("resistor", { r: 1e6 }, 300, 360, 1, "R2"); add("ground", {}, 300, 390);
    add("npn", { model: "MJE340" }, 550, 300, 0, "VT1"); add("resistor", { r: 33000, w: "2" }, 560, 380, 1, "R3"); add("ground", {}, 560, 410);
    add("zener", { model: "1N4742A" }, 700, 380, 3, "VD1"); add("resistor", { r: 15000, w: "10" }, 700, 200, 1, "R4"); add("ground", {}, 700, 400);
    poly(200, 270, 200, 150, 400, 150, 400, 170); poly(400, 230, 400, 270); poly(400, 370, 400, 380);
    poly(350, 320, 300, 320, 300, 330); poly(400, 250, 520, 250, 520, 300);
    poly(560, 270, 560, 150, 400, 150); poly(560, 330, 560, 350);
    poly(560, 150, 700, 150, 700, 170); poly(700, 230, 700, 360);
    C.commit(); C.runSim("full");
  });
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.sim.result && !S.sim.busy; }, null, { timeout: 30000 });
  const r = await cad.evaluate(() => {
    const S = TubeCAD.state, C = TubeCAD, g = l => S.comps.find(c => c.label === l), dev = l => (S.sim.result.dc.devices[g(l).id] || {}).main, v = n => S.sim.result.dc.nodes[n];
    const net = (l, p) => C.topo().pinNet.get(g(l).id + ":" + p), wc = C.wireCurrents().currents, pins = C.pinCurrents();
    const seg = (x1, y1, x2, y2) => { const w = S.wires.find(w => (w.x1 === x1 && w.y1 === y1 && w.x2 === x2 && w.y2 === y2) || (w.x1 === x2 && w.y1 === y2 && w.x2 === x1 && w.y2 === y1)); return w ? (w.x1 === x1 && w.y1 === y1 ? 1 : -1) * wc.get(w.id) : null; };
    return { err: S.sim.error, vz: v(net("VD1", "K")), vled: v(net("HL1", "A")), q: dev("VT1"), ia: dev("VL1").ia, supply: -dev("G1").i,
      rail: seg(200, 150, 400, 150), r1: seg(400, 230, 400, 250), base: seg(400, 250, 520, 250), anode: seg(400, 250, 400, 270), emitter: seg(560, 330, 560, 350),
      zener: seg(700, 230, 700, 360), pinR4: pins.get(g("R4").id + ":1"), checks: document.getElementById("inspector").textContent };
  });
  check(!r.err && Math.abs(r.vz - 12) < 0.3, `the 1N4742A holds ${r.vz.toFixed(2)} V (12 V zener at ~19 mA)`);
  // red LED: 1.8 V at 10 mA (the 5 Ω's 50 mV in it), 2·Vt per e-fold below, so ~1.66 V at the 12AX7's 1.4 mA
  const vled = 2 * 0.025852 * Math.log(r.ia / (0.01 / Math.exp(1.75 / (2 * 0.025852)))) + 5 * r.ia;
  check(Math.abs(r.vled - vled) < 0.005, `the red LED biases the 12AX7 cathode at ${r.vled.toFixed(3)} V (expected ${vled.toFixed(3)} V at ${(r.ia * 1e3).toFixed(2)} mA)`);
  check(r.q && r.q.vbe > 0.55 && r.q.vbe < 0.75 && r.q.ic > 5e-3 && r.q.ic < 9e-3 && r.q.pd > 0.3 && r.q.pd < 0.7, `MJE340 follower: Vbe ${r.q.vbe.toFixed(3)} V, Ic ${(r.q.ic * 1e3).toFixed(2)} mA, ${r.q.pd.toFixed(2)} W`);
  check(Math.abs(Math.abs(r.rail) - Math.abs(r.supply)) < 1e-6, `the B+ rail wire carries the supply current (${(r.rail * 1e3).toFixed(2)} mA)`);
  check(Math.abs(r.r1 - (r.base + r.anode)) < 1e-8 && Math.abs(r.anode - r.ia) < 1e-6 && Math.abs(r.base - r.q.ib) < 1e-6, `R1's current splits at the junction into the anode (${(r.anode * 1e3).toFixed(3)} mA) and the base (${(r.base * 1e6).toFixed(1)} µA)`);
  check(Math.abs(r.emitter - (r.q.ic + r.q.ib)) < 1e-6, `the emitter wire carries Ic + Ib (${(r.emitter * 1e3).toFixed(3)} mA)`);
  check(Math.abs(r.zener - r.pinR4) < 1e-6 && r.zener > 0.018, `the zener branch carries R4's current down (${(r.zener * 1e3).toFixed(2)} mA)`);
  await cad.evaluate(() => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(S.comps.find(c => c.label === "VT1").id); TubeCAD.commit(); });
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.sim.result && !S.sim.busy; }, null, { timeout: 30000 });
  const insp = await cad.textContent("#inspector");
  check(/NPN transistor/.test(insp) && /hFE \(Ic\/Ib\)\d+/.test(insp) && /Dissipation.*of 20 W/.test(insp), "the inspector shows Vce, Vbe, Ic, Ib, hFE and dissipation against the rating");
  const spice = await cad.evaluate(() => TubeCAD.spiceNetlist());
  check(/^QVT|^Q\S+ N\d+ N\d+ N\d+ QN_MJE340$/m.test(spice) && /\.model QN_MJE340 NPN\(IS=/.test(spice), "SPICE export writes the transistor as a Q element with its .model");
  {
    // a germanium part at 45 °C: SPICE's temperature terms on the model, temp= on the instance, the leakage as a B source
    const sp = await cad.evaluate(() => { const S = TubeCAD.state, q = S.comps.find(c => c.label === "VT1"); Object.assign(q.params, { model: "AC127", temp: 45 }); const t = TubeCAD.spiceNetlist(); Object.assign(q.params, { model: "MJE340", temp: 25 }); return t; });
    check(/^Q\S+ N\d+ N\d+ N\d+ QN_AC127 temp=47\.13$/m.test(sp) && /\.model QN_AC127 NPN\(IS=4e-7 .*EG=0\.67 XTI=3 XTB=1\.5 TNOM=27\)/.test(sp) && /^B\S+_LK N\d+ N\d+ I=1\.200e-5\*\(V\(N\d+,N\d+\)<0 \? 1-exp\(V\(N\d+,N\d+\)\/0\.027586\)/m.test(sp),
      "SPICE export of a germanium transistor at 45 °C: EG 0.67 with the temperature terms, temp=47.13 (on SPICE's 27 °C scale), and its leakage (12 µA) as a B source");
  }
  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(r => [r.refs, r.desc, r.value, r.rating, r.sim].join("|")));
  check(bom.some(l => l.startsWith("VT1|Transistor, NPN|MJE340|300 V, 0.5 A, 20 W, TO-126|")) && bom.some(l => /^VD1\|Zener diode\|1N4742A\|12 V, 1 W\|/.test(l)) && bom.some(l => /^HL1\|LED, red\|/.test(l)), `the BOM lists the transistor, zener and LED with their ratings`);
  // nothing selected: the inspector sums up where the power goes
  await cad.evaluate(() => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.wires.clear(); TubeCAD.commit(); });
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.sim.result && !S.sim.busy; }, null, { timeout: 30000 });
  await cad.waitForTimeout(150);
  const ins = await cad.textContent("#inspector");
  const sup = +((/From DC supplies([\d.]+)W/.exec(ins) || [])[1]);
  check(/Power/.test(ins) && /Transistors[\d.]+m?W/.test(ins) && /Resistors[\d.]+W/.test(ins) && sup > 8 && sup < 9, `with nothing selected the inspector shows the power summary (DC supplies ${sup} W = 300 V × 27.6 mA)`);
  // help: F1 opens the window with the shortcut list, Esc closes it; the toolbar mirrors too
  await cad.locator("#cad").focus(); await cad.keyboard.press("F1");
  const help = await cad.isVisible("#help-modal") && /Ctrl\+Enter/.test(await cad.textContent("#help-modal"));
  await cad.keyboard.press("Escape");
  check(help && !(await cad.isVisible("#help-modal")), "F1 opens the help with every keyboard shortcut; Esc closes it");
  const mb = await cad.evaluate(() => { const S = TubeCAD.state, q = S.comps.find(c => c.label === "VT1"); S.sel.comps.clear(); S.sel.comps.add(q.id); document.getElementById("btn-mirror").click(); const f = q.params.flip; TubeCAD.undo(); return f; });
  check(mb === "yes", "the toolbar's Mirror button mirrors the selection");
  check(await cad.evaluate(() => [...document.querySelectorAll("select")].every(s => getComputedStyle(s).appearance === "none" || getComputedStyle(s).webkitAppearance === "none")), "every dropdown is drawn by the page (dark in Safari too)");
  // stickers keep clear of every text and of each other
  await cad.evaluate(() => TubeCAD.fitView()); await cad.waitForTimeout(150);
  const sr = await cad.evaluate(() => TubeCAD.stickerReport());
  check(sr.volts >= 6 && sr.amps >= 8 && !sr.onText.length && !sr.onOther.length, `voltage and current stickers cover no text and no other sticker (${sr.volts} voltages, ${sr.amps} currents${sr.hidden.length ? `, ${sr.hidden.length} left out for want of room` : ""})`);
  // a designation sitting right where a sticker would go moves the sticker, not onto the text
  const moved = await cad.evaluate(async () => {
    const S = TubeCAD.state, C = TubeCAD, rail = S.wires.find(w => w.y1 === 150 && w.y2 === 150 && Math.min(w.x1, w.x2) === 200);
    const before = TubeCAD.stickerReport().list.find(t => t.kind === "v" && t.txt === "300V");
    const n = C.makeComp("note", { text: "NOTE OVER THE RAIL STICKER", size: "12" }, Math.round(before.x1 / 10) * 10 - 20, Math.round(before.y2 / 10) * 10, 0); S.comps.push(n); C.commit();
    await new Promise(r => setTimeout(r, 150));
    const rep = TubeCAD.stickerReport(), after = rep.list.find(t => t.kind === "v" && t.txt === "300V");
    S.comps = S.comps.filter(c => c !== n); C.commit();
    return { before, after, onText: rep.onText, rail: !!rail };
  });
  check(moved.after && (moved.after.x1 !== moved.before.x1 || moved.after.y1 !== moved.before.y1) && !moved.onText.length, `a text placed over a sticker pushes the sticker to a free spot (300V moved from ${Math.round(moved.before.x1)},${Math.round(moved.before.y1)} to ${moved.after && Math.round(moved.after.x1)},${moved.after && Math.round(moved.after.y1)})`);
  // Mirror (M): the transistor takes its base from the other side
  const mir = await cad.evaluate(() => { const S = TubeCAD.state, q = S.comps.find(c => c.label === "VT1"), pin = id => TubeCAD.compPins(q).find(p => p.id === id); const b0 = pin("B").x - q.x; S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(q.id); TubeCAD.mirrorSelection(); const r = { b0, b1: pin("B").x - q.x, c1: pin("C").y - q.y, flip: q.params.flip }; TubeCAD.undo(); return r; });
  check(mir.b0 === -30 && mir.b1 === 30 && mir.c1 === -30 && mir.flip === "yes", "Mirror (M) flips a transistor left to right: the base moves to the other side, the collector stays on top");
  // Mirror works for every part that rotates, new ones included, and the oscilloscope; not for the frame or notes
  const mall = await cad.evaluate(() => {
    const C = TubeCAD, L = CadLib.LIB, bad = [], skip = [];
    for (const type of Object.keys(L)) {
      const c = C.makeComp(type, {}, 5000, 5000, 0);
      if (L[type].noRotate && !L[type].mirror) { c.params.flip = "yes"; if (C.compPins(c).some((p, i) => p.x !== C.compPins(Object.assign({}, c, { params: { ...c.params, flip: "no" } }))[i].x)) bad.push(type + " (should not mirror)"); skip.push(type); continue; }
      const a = C.compPins(c); c.params.flip = "yes"; const b = C.compPins(c);
      if (a.some((p, i) => b[i].x - 5000 !== -(p.x - 5000) || b[i].y !== p.y)) bad.push(type);
    }
    return { bad, skip };
  });
  check(!mall.bad.length && mall.skip.sort().join() === "bus,frame,irremote,note,sheetsym", `Mirror flips the pins of every rotatable part, and the oscilloscope, left to right (${mall.bad.length ? "wrong: " + mall.bad.join(", ") : "all " + (await cad.evaluate(() => Object.keys(CadLib.LIB).length)) + " types checked"}; frame, notes, sheet symbols, buses and the remote control handset stay put)`);
  // the oscilloscope mirrored: its inputs on the right, the Mirror field in its inspector, the screen still upright (no rotation)
  const scm = await cad.evaluate(() => {
    const C = TubeCAD, S = C.state, c = C.makeComp("scope", {}, 5000, 5000, 0); S.comps.push(c);
    S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id); C.updateInspector();
    const field = [...document.querySelectorAll("#inspector .row")].some(r => /Mirror/.test(r.textContent));
    C.mirrorSelection(); const pins = C.compPins(c).map(p => p.x - 5000), rot0 = c.rot;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "r", code: "KeyR", bubbles: true }));
    const out = { field, flip: c.params.flip, pins, rot: c.rot, rot0 };
    S.comps = S.comps.filter(k => k !== c); C.commit(); return out;
  });
  check(scm.field && scm.flip === "yes" && scm.pins.every(x => x === 80) && scm.rot === 0, `the oscilloscope mirrors: its CH1, CH2 and COM inputs move to the right (${scm.pins.join(", ")}); it still does not rotate`);
  const mins = await cad.evaluate(async () => {
    const S = TubeCAD.state, cap = S.comps.find(c => c.type === "zener"); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(cap.id); TubeCAD.commit();
    await new Promise(r => setTimeout(r, 50));
    const row = [...document.querySelectorAll("#inspector .row")].find(r => /Mirror/.test(r.textContent)), btn = [...document.querySelectorAll("#inspector button")].find(b => /Mirror/.test(b.textContent));
    return { row: !!row, btn: !!btn && !btn.disabled };
  });
  check(mins.row && mins.btn, "the inspector of any part (here a zener) has the Mirror field and button");
  // stickers: drawn when Currents is on (the canvas changes when it is turned off)
  const shot = () => cad.locator("#cad").screenshot();
  const amps = async () => { await cad.click("#btn-view"); await cad.click("#btn-amps"); await cad.keyboard.press("Escape"); };
  const on = await shot(); await amps(); const off = await shot(); await amps();
  check(!on.equals(off) && await cad.evaluate(() => TubeCAD.state.showAmps), "Currents toggles the current stickers on the wires");
  // hovering a wire reports its current too
  const cb = await cad.locator("#cad").boundingBox();
  const [hx, hy] = await cad.evaluate(() => { const v = TubeCAD.state.view; return [300 * v.scale + v.ox, 150 * v.scale + v.oy]; });
  await cad.mouse.move(cb.x + hx, cb.y + hy);
  const hov = await cad.textContent("#status-hover");
  check(/I →\d/.test(hov) && /mA DC/.test(hov), `hovering the rail shows its current ("${hov.trim()}")`);
}
