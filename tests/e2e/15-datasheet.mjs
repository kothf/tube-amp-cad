// AI ▾ → Part from a datasheet with a tube, against a stand-in provider: the PDF goes as a document, the
// answer is reviewed with the fitted model against its points, and Add puts the tube in the library
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const sent = [];
  await cad.route("https://api.anthropic.com/**", async route => {
    sent.push(JSON.parse(route.request().postData() || "{}"));
    if (sent.length === 1) { await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ kind: "triode", why: "a grid and an anode", name: "6ZZ1", packages: [] }) }], stop_reason: "end_turn" }) }); return; }
    const pts = await cad.evaluate(() => { const m = { mu: 40, kg: 800, kp: 300, kvb: 300, x: 1.35 }, out = [];
      [0, -1, -2, -3].forEach(vg => [50, 100, 150, 200, 250].forEach(va => out.push({ vg, va, ia: +(TubeSimEngine.Koren.triodeIa(va, vg, m) * 1000).toFixed(2) }))); return out; });
    const ans = { name: "6ZZ1", kind: "triode", socket: "Noval B9A", heater: { v: 6.3, a: 0.3 }, ratings: { vaMax: 330, paMax: 2.5 }, similar: "12AU7",
      pinout: [{ pin: 1, sym: "A" }, { pin: 2, sym: "G" }, { pin: 3, sym: "K" }, { pin: 4, sym: "H" }, { pin: 5, sym: "H" }], curves: { points: pts } };
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text: "```json\n" + JSON.stringify(ans) + "\n```" }], stop_reason: "end_turn" }) });
  });
  await cad.evaluate(() => { localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })); TubeCAD.ai.render(); });

  await cad.click("#btn-ai"); await cad.click("#menu-ai-partsheet");
  check(await cad.evaluate(() => !document.getElementById("psheet-modal").hidden), "Part from a datasheet opens its dialog");
  await cad.setInputFiles("#psheet-file", { name: "6ZZ1.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 stand-in") });
  await cad.click("#btn-psheet-go");
  await cad.waitForFunction(() => !TubeCAD.state.partsheet.busy && TubeCAD.state.partsheet.found.some(r => r.tube), null, { timeout: 60000 });
  const doc = sent[0].messages[0].content.find(c => c.type === "document");
  check(doc && doc.source.media_type === "application/pdf" && Buffer.from(doc.source.data, "base64").toString() === "%PDF-1.4 stand-in" && sent.length === 2 && /plate \(anode\) characteristic/.test(JSON.stringify(sent[1].messages.slice(-1))), "the PDF goes to the model as a document; told it is a triode, the app asks for a tube's curves");
  const card = await cad.evaluate(() => { const a = [...document.querySelectorAll(".ai-msg.answer")].pop(); return { text: a.innerText, lines: a.querySelectorAll(".ds-chart polyline").length, dots: a.querySelectorAll(".ds-chart circle").length }; });
  check(/6ZZ1 · Triode/.test(card.text) && /Va 330 V · Pa 2\.5 W/.test(card.text) && /1 A · 2 G · 3 K/.test(card.text) && /R² 0\.99\d\d.*\(good\)/.test(card.text), "the review lists ratings, pinout and the fit (R² ≥ 0.99)");
  check(card.lines === 4 && card.dots === 20, `with the model's curves over the datasheet's points (${card.lines} curves, ${card.dots} points)`);
  await cad.locator('[data-act="ps-save"]').last().click(); await cad.keyboard.press("Escape");
  const added = await cad.evaluate(() => { const t = TUBE_DATABASE.find(x => x.commonName === "6ZZ1"); return { ok: !!t && SpiceModel.isCustom(t), kind: t && CadLib.tubeKind(t), stored: (localStorage.getItem(SpiceModel.STORE) || "").includes("6ZZ1"), btn: /Place it again/.test([...document.querySelectorAll('[data-act="ps-save"]')].pop().textContent) }; });
  check(added.ok && added.kind === "triode" && added.stored && added.btn, `Add puts 6ZZ1 in the tube library, kept in this browser (${JSON.stringify(added)})`);
  await cad.evaluate(() => { SpiceModel.remove("6ZZ1"); localStorage.removeItem("tubecad_ai"); TubeCAD.ai.render(); });
  await cad.unrouteAll({ behavior: "ignoreErrors" });
}
