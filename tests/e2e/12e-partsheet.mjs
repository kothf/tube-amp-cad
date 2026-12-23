// AI ▾ → Part from a datasheet…: the datasheet sent to the provider, which says what the part is and then
// gives the numbers its model needs; the card with the symbol, the footprint, the 3D body and the fit; the
// part saved to My library, placed on the sheet and on the board. A transistor, then a dual comparator
// (a stand-in for the provider, with what Claude read in the real datasheets: no network, no real key)
import { readFileSync } from "node:fs";
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const sent = [], ANSWERS = JSON.parse(readFileSync(new URL("../fixtures/ai-part/answers.json", import.meta.url), "utf8")); let now = null;
  await cad.route("https://api.anthropic.com/**", async route => {
    const q = JSON.parse(route.request().postData() || "{}"); sent.push(q);
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text: JSON.stringify(q.messages.length === 1 ? now.id : now.numbers) }], stop_reason: "end_turn" }) });
  });
  await cad.route("https://gitlab.com/**", r => r.abort());
  await cad.evaluate(() => localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })));
  const read = async (name, file) => {
    now = ANSWERS.find(a => a.id.name === name); sent.length = 0; const n = await cad.evaluate(() => TubeCAD.state.partsheet.found.length);
    await cad.click("#btn-ai"); await cad.click("#menu-ai-partsheet"); await cad.waitForSelector("#psheet-modal:not([hidden])");
    await cad.setInputFiles("#psheet-file", { name: file, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% a stand-in\n%%EOF\n") });
    await cad.fill("#psheet-name", name); await cad.click("#btn-psheet-go");
    await cad.waitForFunction(k => !TubeCAD.state.partsheet.busy && TubeCAD.state.partsheet.found.length > k, n, { timeout: 60000 });
    return cad.evaluate(() => { const a = [...document.querySelectorAll("#ai-log .ai-msg.answer")].pop(), r = TubeCAD.state.partsheet.found.slice(-1)[0]; return { text: a.innerText, charts: a.querySelectorAll(".sf-chart").length, pics: [...a.querySelectorAll(".ps-figs figure")].map(f => f.querySelector("figcaption").textContent.trim().split(/\s/)[0].replace(/^(Footprint).*/, "$1") + (f.querySelector("img") ? f.querySelector("img").src.length > 500 : !!f.querySelector("svg rect, svg ellipse"))), q: r.fit && r.fit.quality, model: r.model.text }; });
  };
  const put = async (dx, dy) => {
    await cad.evaluate(() => [...document.querySelectorAll("#ai-log [data-act=ps-save]")].pop().click());
    const box = await cad.locator("#cad").boundingBox(); await cad.mouse.click(box.x + box.width * dx, box.y + box.height * dy); await cad.keyboard.press("Escape");
  };
  check(await cad.evaluate(() => !document.getElementById("menu-ai-semi") && !document.getElementById("menu-ai-datasheet") && document.getElementById("psheet-kind").options.length > 20), "one command reads any part's datasheet, its kind found by itself or picked");

  const t = await read("2N3904", "2n3903-d.pdf"), msg = sent[0].messages[0].content;
  check(sent.length === 2 && msg.some(x => x.type === "document" && x.source.media_type === "application/pdf" && x.cache_control) && /The part is the 2N3904/.test(JSON.stringify(msg)) && /what this part is/.test(JSON.stringify(msg)) && /normalized/.test(JSON.stringify(sent[1].messages.slice(-1))) && sent[1].messages.length === 3,
    "the datasheet goes to the provider once, as a PDF: first what the part is, then the numbers a transistor's model needs");
  check(/2N3904 · NPN transistor/.test(t.text) && /VCEO 40\s?V/.test(t.text) && t.charts === 2 && t.q !== "poor" && /\.MODEL 2N3904 NPN\(IS=/.test(t.model), `the kind is found and a Gummel-Poon model fitted, its curves on the card (${t.q})`);
  check(t.pics.join() === "Symboltrue,Footprinttrue,3Dtrue" && /TO-92-EBC/.test(t.text) && /1 EMITTER/.test(t.text), `the card shows the symbol, the footprint and the 3D body (${t.pics})`);
  const n0 = await cad.evaluate(() => TubeCAD.state.comps.length);
  await put(0.5, 0.33);
  const c = await cad.evaluate(() => { const c = TubeCAD.state.comps.slice(-1)[0]; return { n: TubeCAD.state.comps.length, type: c.type, label: c.label[0], lib: TubeCAD.library.get().parts.some(p => p.id === c.params.lib), model: /\.MODEL 2N3904 NPN/.test(c.params.text), map: c.params.map.join(), fp: c.params.fp.name, ptot: c.params.ptot }; });
  check(c.n === n0 + 1 && c.type === "part" && c.label === "Q" && c.lib && c.model && c.map === "3,2,1" && c.fp === "TO-92-EBC" && c.ptot === 0.625, `Save puts it in My library and on the sheet with its model, footprint and ratings (${JSON.stringify(c)})`);

  const k = await read("LM393", "lm393-d.pdf");
  check(/LM393 · Comparator/.test(k.text) && /3 units/.test(k.text) && /Output low\s+150\s?mV\s+150\s?mV/.test(k.text) && /SOIC-8/.test(k.text) && /DIP-8/.test(k.text), "a dual comparator: two triangles and its supply, a model measured against the datasheet, every package");
  await cad.evaluate(() => { const r = [...document.querySelectorAll("#ai-log [data-ps-pkg]")].find(e => /DIP|N \(/.test(e.closest("tr").innerText) && !/SOIC/.test(e.closest("tr").innerText)); r.click(); });
  check(await cad.evaluate(() => /DIP-8/.test([...document.querySelectorAll("#ai-log .ai-msg.answer")].pop().querySelector(".ps-figs").innerText)), "another package picked on the card: its footprint is shown");
  await put(0.3, 0.3);
  const u = await cad.evaluate(() => { const l = TubeCAD.state.comps.filter(q => /LM393/.test(q.params.name || "")), nl = TubeCAD.boardNetlist(), b = nl.parts.filter(q => l.some(z => z.id === q.id || z.label === q.label)); const g = BoardCore.physicalParts({ parts: b }); return { units: l.map(q => q.label.replace(/^U\d+/, "U")).join(), fp: l[0].params.fp.name, bodies: g.length }; });
  check(u.units === "U.1,U.2,U.3" && u.fp === "DIP-8" && u.bodies === 1, `its three units go on the sheet together and are one package on the board (${JSON.stringify(u)})`);

  await cad.evaluate(() => { localStorage.removeItem("tubecad_ai"); TubeCAD.library.clear(); });
  await cad.unrouteAll({ behavior: "ignoreErrors" });
  // the parts after this one start from example 06, simulated
  cad.once("dialog", d => d.accept().catch(() => {}));
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^06-/.test(x.file))));
  await cad.waitForFunction(() => TubeCAD.state.comps.some(k => k.label === "LS1") && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && TubeCAD.state.sim.topo === TubeCAD.state.topo, null, { timeout: 60000 });
}
