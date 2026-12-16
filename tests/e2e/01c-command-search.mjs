// Command search (Ctrl+K): every menu item, toolbar button and gallery example by name; Enter runs
// it, the last line hands the words to the parts search, Esc closes and gives the focus back
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(() => { if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); localStorage.removeItem("tubecad_cmd_recent"); document.activeElement && document.activeElement.blur(); });
  await cad.mouse.click(700, 450);
  await cad.keyboard.press("Control+k");
  const opened = await cad.evaluate(() => ({ open: !document.getElementById("cmd-search").hidden, focus: document.activeElement.id, n: document.querySelectorAll("#cmd-search-list .cs-item").length }));
  check(opened.open && opened.focus === "cmd-search-input" && opened.n > 60, `Ctrl+K opens the command search with the focus in it (${opened.n} commands)`);
  await cad.keyboard.type("bill of");
  const hit = await cad.evaluate(() => [...document.querySelectorAll("#cmd-search-list .cs-item")].map(e => e.innerText.replace(/\s+/g, " ")));
  check(/^Bill of materials View B$/.test(hit[0]) && /Find “bill of” in the parts/.test(hit[hit.length - 1]), `"bill of" finds View → Bill of materials with its key first (${hit[0]})`);
  const before = await cad.evaluate(() => document.getElementById("btn-bom").classList.contains("active"));
  await cad.keyboard.press("Enter");
  const after = await cad.evaluate(() => ({ bom: document.getElementById("btn-bom").classList.contains("active"), open: !document.getElementById("cmd-search").hidden }));
  check(after.bom !== before && !after.open, "Enter runs it (the bill of materials toggles) and closes the box");
  await cad.keyboard.press("Control+k");
  const rec = await cad.evaluate(() => document.querySelector("#cmd-search-list .cs-item").innerText.replace(/\s+/g, " "));
  check(/Bill of materials recently used/.test(rec), `opened empty, the last command used comes first (${rec})`);
  await cad.keyboard.type("kicad");
  const kc = await cad.evaluate(() => [...document.querySelectorAll("#cmd-search-list .cs-label")].map(e => e.textContent));
  check(kc.includes("Open KiCad project…") && kc.includes("Export KiCad project"), `"kicad" finds the KiCad import and export (${kc.slice(0, 4).join("; ")})`);
  await cad.fill("#cmd-search-input", "2a3 single");
  const ex = await cad.evaluate(() => [...document.querySelectorAll("#cmd-search-list .cs-item")].map(e => e.innerText.replace(/\s+/g, " ")));
  check(/^Single-ended 2A3, Hammond 1627SEA Gallery$/.test(ex[0]), `an example is found by its title (${ex[0]})`);
  await cad.fill("#cmd-search-input", "zzqx");
  check(await cad.evaluate(() => document.querySelectorAll("#cmd-search-list .cs-item").length === 1), "words nothing has leave only the parts-search line");
  await cad.fill("#cmd-search-input", "EL84");
  await cad.keyboard.press("ArrowUp"); await cad.keyboard.press("Enter");
  const pal = await cad.evaluate(() => ({ v: document.getElementById("pal-search").value, f: document.activeElement.id, open: !document.getElementById("cmd-search").hidden }));
  check(pal.v === "EL84" && pal.f === "pal-search" && !pal.open, `the last line puts the words in the parts search (${JSON.stringify(pal)})`);
  await cad.evaluate(() => { const s = document.getElementById("pal-search"); s.value = ""; s.dispatchEvent(new Event("input")); s.blur(); });
  await cad.keyboard.press("Control+k"); await cad.keyboard.press("Escape");
  check(await cad.evaluate(() => document.getElementById("cmd-search").hidden), "Esc closes it");
  // the Help menu has it too
  await cad.click("#btn-help"); await cad.click("#menu-cmd-search");
  check(await cad.evaluate(() => !document.getElementById("cmd-search").hidden), "? → Command search… opens it");
  await cad.keyboard.press("Escape");
  await cad.evaluate(() => { if (document.getElementById("btn-bom").classList.contains("active")) document.getElementById("btn-bom").click(); });
}
