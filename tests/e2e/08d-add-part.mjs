// Add part…: a part by its maker's part number: the model is found and downloaded, the package chosen, the part placed
import { cad, check, clickAt, state } from "./harness.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

{
  const fx = n => fileURLToPath(new URL(`../fixtures/${n}`, import.meta.url));
  // the list of models and the models' files come from the tests' own fixtures, not from the network
  const index = { source: "test", commit: "0".repeat(40), files: ["Models/Maker/Test/testamp.lib", "Models/Transistor/devices.lib", "Models/Maker/Test/oddparts.lib", "Models/Transistor/ktest.lib"],
    names: "TESTAMP\t0\tX5\nQTEST\t1\tN\nQTESTP\t1\tP\nDTEST\t1\tD\nGONE\t1\tN\nTST7805\t2\tX3\nTST317\t2\tX3\nOPTOTEST\t2\tX4\nTST393\t2\tX5\nBZXTEST\t2\tD\nTSTNET\t2\tX3\nTST311\t2\tX6\nTSTOPTP\t2\tX4\nTSTBOX6\t2\tX6\nKTEST\t3\tN\n" };
  // KiCad's own libraries: a test index, the files from tests/fixtures/kicad
  const kindex = { source: "test", symbols: { project: "kicad/libraries/kicad-symbols", commit: "1".repeat(40), libs: ["Test_BJT"], names: "KTEST\t0\tTest NPN transistor in KT-3\nKBASE\t0\tTest base" },
    footprints: { project: "kicad/libraries/kicad-footprints", commit: "2".repeat(40), libs: ["Test_Pkg"], names: "0\tKT-3_Inline\n0\tKTW-3_Wide\n0\tKT-4_Inline" } };
  await cad.route(/kicad-index\.json/, r => r.fulfill({ contentType: "application/json", body: JSON.stringify(kindex) }));
  let asked = [];
  await cad.route(/spice-index\.json/, r => r.fulfill({ contentType: "application/json", body: JSON.stringify(index) }));
  await cad.route(/raw\.githubusercontent\.com/, async r => { const name = decodeURIComponent(r.request().url().split("/").pop()); asked.push(name); r.fulfill({ contentType: "text/plain", body: await readFile(fx(name)) }); });
  await cad.evaluate(() => { SpiceFind.reset(); KicadOnline.reset(); TubeCAD.newCircuit(); return TubeCAD.library.ready.then(() => TubeCAD.library.clear()); });
  const pending = () => cad.waitForFunction(() => { const s = TubeCAD.addPart.state(); return s && (s.model || /⚠|No model/.test(document.getElementById("addpart-msg").textContent)); });

  check(await cad.evaluate(() => !!document.getElementById("pal-add")), "the parts panel has + Add part… in My library");
  await cad.click("#pal-add");
  check(await cad.evaluate(() => !document.getElementById("addpart-modal").hidden && document.activeElement.id === "addpart-pn" && document.getElementById("addpart-ok").disabled), "it opens a dialog that asks for the part number");

  // a transistor: found, drawn as an NPN, the usual case and pin order offered
  await cad.fill("#addpart-pn", "qtest"); await cad.press("#addpart-pn", "Enter"); await pending();
  const q = await cad.evaluate(() => { const s = TubeCAD.addPart.state(); return { sym: s.sym, pkg: document.getElementById("addpart-pkg").value, order: document.getElementById("addpart-order").value, pic: document.getElementById("addpart-pic").src.length > 100, cand: document.querySelectorAll("#addpart-cands input[type=radio]").length, text: document.getElementById("addpart-body").textContent }; });
  check(q.sym === "npn" && q.pkg === "TO-92" && q.order === "EBC" && q.pic && /NPN/i.test(q.text) && asked.join() === "devices.lib", `the model is downloaded and the part shown: an NPN in ${q.pkg}, pins ${q.order}`);
  check(q.cand === 2, "the other models the number may mean are listed");
  await cad.selectOption("#addpart-pkg", "TO-220");
  check(await cad.evaluate(() => document.getElementById("addpart-order").value) === "BCE", "another case brings its own usual pin order");
  await cad.selectOption("#addpart-pkg", "TO-92"); await cad.selectOption("#addpart-order", "CBE");
  const jl = await cad.evaluate(() => (document.getElementById("addpart-junction") || {}).textContent || "");
  check(/Rθjc 83 °C\/W, Tjmax 150 °C \(typical for TO-92\)/.test(jl), `the junction for the thermal map is shown, typical for the case without a DigiKey key (${jl})`);
  await cad.click("#addpart-ok");
  await clickAt(300, 200); await cad.keyboard.press("Escape");
  let s = await state(); const t = s.comps.find(c => c.type === "spice");
  check(!!t && t.params.partno === "qtest" && t.params.part.fp === "TO-92-CBE" && t.params.sub.toUpperCase() === "QTEST" && t.params.part.text === "TO-92" && /QTEST/.test(t.params.text) && !/DTEST/.test(t.params.text), "Place on the sheet puts it there with its model, part number and package");
  check(t.params.rjc === 83 && t.params.tjmax === 150 && t.params.ptot === 0.625 && /typical for TO-92/.test(t.params.tsrc), "and with its junction (Ptot, Rθjc, Tjmax) for the thermal map");
  const g = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).find(x => x.type === "spice").defaultFp);
  check(g === "TO-92-CBE", `the board takes the chosen package (${g})`);

  // an op-amp with its ordering letters; as a dual it becomes a part of the library, all units placed together
  await cad.evaluate(() => TubeCAD.addPart.open("TESTAMP-CP")); await pending();
  const a = await cad.evaluate(() => ({ sym: TubeCAD.addPart.state().sym, amps: document.getElementById("addpart-amps").value, pkg: document.getElementById("addpart-pkg").value, near: /the nearest to TESTAMP-CP/.test(document.getElementById("addpart-body").textContent) }));
  check(a.sym === "opamp" && a.amps === "1" && a.pkg === "DIP-8" && a.near, "TESTAMP-CP finds TESTAMP, an op-amp in a DIP-8");
  await cad.selectOption("#addpart-amps", "2"); await cad.selectOption("#addpart-pkg", "SOIC-8");
  check(await cad.evaluate(() => document.getElementById("addpart-ok").hidden && !document.getElementById("addpart-save").disabled), "a dual is saved to My library, not placed alone");
  await cad.click("#addpart-save");
  await clickAt(500, 200); await cad.keyboard.press("Escape");
  s = await state(); const units = s.comps.filter(c => c.type === "part").map(c => c.label).sort();
  const lib = await cad.evaluate(() => { const p = TubeCAD.library.get().parts[0]; return { n: TubeCAD.library.get().parts.length, name: p && p.name, fp: p && p.fp, model: !!(p && p.spice), pal: [...document.querySelectorAll("#palette .pal-item")].some(el => /TESTAMP/.test(el.textContent)) }; });
  check(units.length === 3 && /\.1$/.test(units[0]) && /\.3$/.test(units[2]) && units.every(u => u.split(".")[0] === units[0].split(".")[0]), `a dual: both amplifiers and the supply unit are placed together (${units.join(", ")})`);
  check(lib.n === 1 && lib.name === "TESTAMP" && lib.fp === "SOIC-8" && lib.model && lib.pal, "and the part is in My library with its footprint and model");
  const pk = await cad.evaluate(() => { const g = BoardCore.physicalParts(TubeCAD.boardNetlist()).find(x => x.type === "part"); return { fp: g.defaultFp, members: g.members.length }; });
  check(s.comps.filter(c => c.type === "part").every(c => c.params.rjc === 40 && c.params.tjmax === 150), "every unit of the package carries its junction (typical for SOIC-8)");
  check(pk.fp === "LIB:SOIC-8" && pk.members === 3, `one package on the board for its units (${pk.fp})`);

  // a number the app has a part of its own for: that part is offered first
  await cad.evaluate(() => TubeCAD.addPart.open("2N3904BU")); await pending();
  const own = await cad.evaluate(() => ({ own: !!TubeCAD.addPart.state().model.own, note: !!document.getElementById("addpart-own"), text: document.getElementById("addpart-body").textContent, pkg: !!document.getElementById("addpart-pkg") }));
  check(own.own && own.note && /2N3904/.test(own.text) && /Built in/.test(own.text) && !own.pkg, "2N3904BU: the app's own 2N3904 is offered, built in");
  await cad.click("#addpart-ok");
  await clickAt(700, 200); await cad.keyboard.press("Escape");
  s = await state(); const bi = s.comps.find(c => c.type === "npn");
  check(!!bi && bi.params.model === "2N3904" && bi.params.partno === "2N3904BU", "and placed as the built-in transistor, with the number typed");

  // a regulator whose model numbers its pins: drawn as a regulator, its pins found in a test circuit, its usual case and pin order offered
  await cad.evaluate(() => TubeCAD.addPart.open("TST7805")); await pending();
  const rg = await cad.evaluate(() => { const st = TubeCAD.addPart.state(), g = id => document.getElementById(id); return { sym: st.sym, how: st.how, map: st.map.join(""), pkg: g("addpart-pkg").value, order: g("addpart-order").value, text: g("addpart-body").textContent, open: g("addpart-pins").open, rows: document.querySelectorAll(".addpart-pin-s").length }; });
  check(rg.sym === "reg" && rg.how === "probe" && rg.map === "IGO" && /Voltage regulator/.test(rg.text) && /test circuit/.test(rg.text), `TST7805 is drawn as a regulator, its pins found in a test circuit (${rg.map})`);
  check(rg.pkg === "TO-220" && rg.order === "IGO" && !rg.open && rg.rows === 3, `in a ${rg.pkg}, pins ${rg.order}; the model's pins can be looked at`);
  // the pins can be set by hand: one given twice is refused until put right
  await cad.locator(".addpart-pin-s").nth(0).selectOption("O");
  check(await cad.evaluate(() => document.getElementById("addpart-ok").disabled && document.getElementById("addpart-save").disabled && !!document.getElementById("addpart-pinbad")), "a pin given to two pins of the model is said, and the part is not placed");
  await cad.locator(".addpart-pin-s").nth(0).selectOption("I");
  check(await cad.evaluate(() => !document.getElementById("addpart-ok").disabled && !document.getElementById("addpart-pinbad")), "put right, it can be placed");
  await cad.click("#addpart-ok");
  await clickAt(300, 420); await cad.keyboard.press("Escape");
  s = await state(); const reg = s.comps.find(c => c.type === "spice" && c.params.sym === "reg");
  check(!!reg && reg.params.map.join("") === "IGO" && reg.params.part.fp === "TO-220-IGO" && /^DA/.test(reg.label), `placed as ${reg && reg.label} with its package`);
  const rsim = await cad.evaluate(c => {
    // 12 V in, 500 Ω on the output: about 5 V out
    const els = [{ id: "v", kind: "V", nodes: [1, 0], v: 12 }, { id: "l", kind: "R", nodes: [2, 0], r: 500 }]; let n = 3;
    CadLib.LIB.spice.build(c, pin => ({ I: 1, O: 2 }[pin] || 0), () => n++, els);
    const dc = TubeSimEngine.dcOperatingPoint(TubeSimEngine.buildCircuit({ nodeCount: n, elements: els })); return dc.ok ? dc.x[1] : NaN;
  }, reg);
  check(Math.abs(rsim - 5) < 0.2, `and it regulates: ${rsim.toFixed(2)} V from 12 V`);
  // an adjustable one says ADJ; an optocoupler, a comparator (a dual by its number) and a zener take their drawings
  await cad.evaluate(() => TubeCAD.addPart.open("TST317")); await pending();
  check(await cad.evaluate(() => { const st = TubeCAD.addPart.state(); return st.sym === "reg" && st.adj && st.how === "names" && TubeCAD.addPart.params().adj === true && document.getElementById("addpart-order").value === "GOI"; }), "TST317: an adjustable regulator, its pins read from the model's note (ADJ OUT IN)");
  await cad.evaluate(() => TubeCAD.addPart.open("OPTOTEST")); await pending();
  const op = await cad.evaluate(() => ({ sym: TubeCAD.addPart.state().sym, map: TubeCAD.addPart.state().map.join(""), pkg: document.getElementById("addpart-pkg").value }));
  check(op.sym === "opto" && op.map === "AKEC" && op.pkg === "DIP-4", `OPTOTEST: an optocoupler in a ${op.pkg}, LED and transistor found (${op.map})`);
  await cad.click("#addpart-ok"); await clickAt(450, 420); await cad.keyboard.press("Escape");
  s = await state(); const opt = s.comps.find(c => c.type === "spice" && c.params.sym === "opto");
  check(!!opt && /^U/.test(opt.label) && opt.params.part.fp === "DIP-4", `placed as ${opt && opt.label}`);
  await cad.evaluate(() => TubeCAD.addPart.open("TST393")); await pending();
  const cm = await cad.evaluate(() => ({ sym: TubeCAD.addPart.state().sym, amps: document.getElementById("addpart-amps").value, text: document.getElementById("addpart-body").textContent }));
  check(cm.sym === "comp" && cm.amps === "2" && /open collector/.test(cm.text) && /Comparators in the package/.test(cm.text), "TST393: a comparator, a dual by its number, with the word on its open collector");
  await cad.click("#addpart-save"); await clickAt(600, 420); await cad.keyboard.press("Escape");
  const cl = await cad.evaluate(() => { const p = TubeCAD.library.get().parts.find(x => x.name === "TST393"); return p && { desc: p.desc, units: p.units.length, model: !!p.spice }; });
  check(!!cl && cl.desc === "Dual comparator" && cl.units === 3 && cl.model, "the dual goes to My library as a dual comparator with its model");
  await cad.evaluate(() => TubeCAD.addPart.open("BZXTEST")); await pending();
  check(await cad.evaluate(() => TubeCAD.addPart.state().sym === "zener" && /Zener/.test(document.getElementById("addpart-body").textContent)), "BZXTEST: a zener diode");
  await cad.evaluate(() => TubeCAD.addPart.open("TSTNET")); await pending();
  check(await cad.evaluate(() => TubeCAD.addPart.state().sym === "box" && !document.querySelector(".addpart-pin-s")), "what is none of these stays a box with the model's pins");
  await cad.click("#addpart-cancel");

  // not in the library: said plainly, with the way on
  await cad.evaluate(() => TubeCAD.addPart.open("ZZZ99999")); await pending();
  check(await cad.evaluate(() => /No model of ZZZ99999/.test(document.getElementById("addpart-msg").textContent) && document.getElementById("addpart-ok").disabled && !!document.getElementById("addpart-paste")), "a number the library does not have: said so, with “I have the model file…”");
  await cad.click("#addpart-paste");
  check(await cad.evaluate(() => document.getElementById("addpart-modal").hidden && !document.getElementById("sppart-modal").hidden), "which opens the SPICE model dialog");
  await cad.click("#sppart-cancel");
  // a model the list names but its file has not
  await cad.evaluate(() => TubeCAD.addPart.open("GONE")); await pending();
  check(await cad.evaluate(() => /⚠ GONE/.test(document.getElementById("addpart-msg").textContent) && document.getElementById("addpart-ok").disabled), "a model that cannot be read is said, nothing is placed");
  await cad.click("#addpart-cancel");

  // searching the panel for a number it does not know offers to add it
  await cad.fill("#pal-search", "QTEST-1");
  await cad.waitForSelector("#pal-add-found");
  await cad.click("#pal-add-found"); await pending();
  const f = await cad.evaluate(() => ({ pn: document.getElementById("addpart-pn").value, sym: TubeCAD.addPart.state().sym }));
  check(f.pn === "QTEST-1" && f.sym === "npn", "the search's “Add … by its part number” opens it with the number");
  await cad.fill("#addpart-pn", "DTEST"); await cad.click("#addpart-find"); await pending();
  const d = await cad.evaluate(() => ({ sym: TubeCAD.addPart.state().sym, pkg: document.getElementById("addpart-pkg").selectedOptions[0].textContent }));
  check(d.sym === "diode" && /DO-41/.test(d.pkg), `a diode is offered in its usual case (${d.pkg})`);
  await cad.keyboard.press("Escape");
  check(await cad.evaluate(() => document.getElementById("addpart-modal").hidden), "Esc closes the dialog");
  // the field test of 2026-12-06: a slip of the keys, a comparator noted Intusoft's way, a value LTspice's symbol sets, a box's pads
  await cad.evaluate(() => TubeCAD.addPart.open("QTFST")); await pending();
  check(await cad.evaluate(() => /No model of QTFST/.test(document.getElementById("addpart-msg").textContent) && [...document.querySelectorAll(".addpart-nearbtn")].map(b => b.textContent).includes("QTEST")), "a number with a slip in it offers the names close to it (Did you mean QTEST)");
  await cad.click(".addpart-nearbtn"); await pending();
  check(await cad.evaluate(() => document.getElementById("addpart-pn").value === "QTEST" && TubeCAD.addPart.state().sym === "npn"), "and one press looks that one up");
  await cad.evaluate(() => TubeCAD.addPart.open("TST311")); await pending();
  check(await cad.evaluate(() => { const s = TubeCAD.addPart.state(); return s.sym === "comp6" && s.how === "names" && s.map.join(" ") === "+ - OUT E V+ V-"; }), "TST311: the comparator's pins are read from its note (+ IN −  + OUT −  + SUP −)");
  await cad.evaluate(() => TubeCAD.addPart.open("TSTOPTP"));
  await cad.waitForSelector("#addpart-need");
  check(await cad.evaluate(() => /Igain/.test(document.getElementById("addpart-need").textContent) && document.getElementById("addpart-ok").disabled && document.activeElement.id === "addpart-needval"), "a model that leaves {Igain} to LTspice's symbol asks for its value");
  await cad.fill("#addpart-needval", "x"); await cad.press("#addpart-needval", "Enter");
  check(await cad.evaluate(() => /Type a number for Igain/.test(document.getElementById("addpart-msg").textContent)), "a value that is no number is refused");
  await cad.fill("#addpart-needval", "1m"); await cad.press("#addpart-needval", "Enter"); await pending();
  check(await cad.evaluate(() => { const s = TubeCAD.addPart.state(); return s.sym === "opto" && /\.param Igain=1m/.test(TubeCAD.addPart.params().text); }), "given it, the model is read: an optocoupler, the value kept in its text");
  await cad.evaluate(() => TubeCAD.addPart.open("TSTBOX6")); await pending();
  const bx = await cad.evaluate(() => ({ sym: TubeCAD.addPart.state().sym, pkg: document.getElementById("addpart-pkg").value, rows: document.querySelectorAll(".addpart-pad-s").length, first: [...document.querySelectorAll(".addpart-pad-s")].map(s => s.value).join("") }));
  check(bx.sym === "box" && bx.pkg === "DIP-8" && bx.rows === 6 && bx.first === "123456", `a box in a ${bx.pkg}: a pad for each pin of the model, pad 1 up to start with`);
  await cad.locator(".addpart-pad-s").nth(0).selectOption("2");
  check(await cad.evaluate(() => /Pad 2 is given to two pins/.test((document.getElementById("addpart-padbad") || {}).textContent || "") && document.getElementById("addpart-ok").disabled), "a pad given twice is said, and the part is not placed");
  for (const [i, v] of [[0, "8"], [1, "7"]]) await cad.locator(".addpart-pad-s").nth(i).selectOption(v);
  check(await cad.evaluate(() => JSON.stringify(TubeCAD.addPart.params().pads) === JSON.stringify(["8", "7", "3", "4", "5", "6"]) && !document.getElementById("addpart-ok").disabled), "the pads chosen go with the part");
  await cad.keyboard.press("Escape");
  check(await cad.evaluate(() => document.getElementById("addpart-modal").hidden), "Esc closes it");

  // the UX pass of 2026-12-06: a way in from Edit ▾ and Shift+A, a spinner while it looks up, the datasheet beside the pin order
  await cad.click("#cad"); await cad.keyboard.press("Shift+A");
  check(await cad.evaluate(() => !document.getElementById("addpart-modal").hidden && document.activeElement.id === "addpart-pn"), "Shift+A over the sheet opens Add part");
  await cad.keyboard.press("Escape");
  await cad.click("#btn-edit"); await cad.click("#edit-menu .menu-item:has-text('Add part by number')");
  check(await cad.evaluate(() => !document.getElementById("addpart-modal").hidden && /Shift\+A/.test([...document.querySelectorAll("#edit-menu .menu-item")].map(b => b.textContent).join())), "Edit ▾ → Add part by number… (Shift+A) opens it too");
  await cad.evaluate(() => SpiceFind.reset());
  const slow = async r => { await new Promise(k => setTimeout(k, 800)); r.fallback(); };
  await cad.route(/raw\.githubusercontent\.com/, slow);
  await cad.fill("#addpart-pn", "QTEST"); await cad.click("#addpart-find");
  await cad.waitForFunction(() => document.getElementById("addpart-msg").classList.contains("busy"));
  check(await cad.evaluate(() => document.getElementById("addpart-find").disabled && /Looking it up|Downloading the model of QTEST/.test(document.getElementById("addpart-msg").textContent)), "while it downloads, a spinner turns and Find waits");
  await cad.type("#addpart-pn", "X");
  check(await cad.evaluate(() => !document.getElementById("addpart-find").disabled), "typing another number makes Find ready for it");
  await cad.fill("#addpart-pn", "QTEST"); await pending();
  await cad.unroute(/raw\.githubusercontent\.com/, slow);
  const ux = await cad.evaluate(() => ({ busy: document.getElementById("addpart-msg").classList.contains("busy"), find: document.getElementById("addpart-find").disabled, ds: (document.querySelector("#addpart-pane-sym .addpart-ds") || {}).href || "",
    det: document.getElementById("addpart-details"), about: document.getElementById("addpart-about") }));
  check(!ux.busy && !ux.find && /digikey\.com\/en\/products\/result\?keywords=QTEST$/.test(ux.ds), `the answer stops the spinner; Open the datasheet sits under the part's name (${ux.ds})`);
  check(await cad.evaluate(() => !document.getElementById("addpart-details").open && /Junction: Ptot/.test(document.getElementById("addpart-junction").textContent)), "the junction is folded (Thermal data)");
  await cad.keyboard.press("Escape");
  // a part of the library with no model: its model found by name, its pins given by role in Model…
  const lid = await cad.evaluate(async () => { await TubeCAD.library.clear(); const made = PartLib.opampPackage("TESTAMP", 2, "dip", null); return TubeCAD.library.addPart(made.part, made.fp); });
  await cad.evaluate(id => TubeCAD.library.open(id), lid);
  await cad.click('.plib-list button[data-id="' + lid + '"]').catch(() => {});
  check(await cad.evaluate(() => /Find TESTAMP's model online/.test((document.getElementById("plib-findmodel") || {}).textContent || "")), "a library part with no model offers to find it online");
  await cad.click("#plib-findmodel"); await pending();
  const fm = await cad.evaluate(() => ({ title: document.querySelector("#addpart-modal .insp-title").textContent, ok: document.getElementById("addpart-ok").textContent, paste: document.getElementById("addpart-paste").hidden, pkg: !!document.getElementById("addpart-pkg") }));
  check(fm.title === "A SPICE model for TESTAMP" && fm.ok === "Use this model" && fm.paste && !fm.pkg, "Add part opens for the model only: no package, Use this model");
  await cad.click("#addpart-ok");
  await cad.waitForFunction(() => !document.getElementById("sppart-modal").hidden);
  const sm = await cad.evaluate(() => ({ sym: document.getElementById("sppart-sym").value, map: [...document.querySelectorAll("#sppart-pins select")].map(s => s.value).join(","), ok: !document.getElementById("sppart-ok").disabled }));
  check(sm.sym === "own" && sm.map === "3,2,8,4,1" && sm.ok, `Model… opens with the model's pins on the part's by role: +, −, V+, V−, output (${sm.map})`);
  await cad.click("#sppart-ok");
  check(await cad.evaluate(id => (TubeCAD.library.part(id).spice || {}).sub === "TESTAMP", lid), "the model is the library part's now");
  // Place on the sheet puts every unit of the package
  await cad.evaluate(() => { TubeCAD.newCircuit(); });
  await cad.evaluate(id => TubeCAD.library.open(id), lid);
  await cad.click('.plib-list button[data-id="' + lid + '"]').catch(() => {});
  await cad.click("#plib-place");
  await clickAt(300, 200); await cad.keyboard.press("Escape");
  const un = (await state()).comps.filter(c => c.type === "part").map(c => `${c.label}:${c.params.unit}`).join(" ");
  check(un === "DA1.1:1 DA1.2:2 DA1.3:3", `placing a part of several units from the library puts them all (${un})`);
  await cad.evaluate(() => TubeCAD.newCircuit());

  // ---- the FRS of 2026-12-12: three stages, tubes by any name, kinds, packages bundled, the model checked, the AI ----
  await cad.evaluate(() => TubeCAD.newCircuit());
  await cad.evaluate(() => TubeCAD.addPart.open("6Н23П")); await pending();
  const tb = await cad.evaluate(() => ({ t: (TubeCAD.addPart.state().model.tube || {}).commonName, badge: (document.querySelector("#addpart-cands .addpart-badge") || {}).textContent, steps: [...document.querySelectorAll("#addpart-steps li")].map(li => li.className).join(","), cat: document.getElementById("addpart-cat").selectedOptions[0].textContent }));
  check(tb.t === "6N23P-EV" && /Built in/.test(tb.badge) && tb.steps === "done,done,on" && /Vacuum tube/.test(tb.cat), `a tube by its Soviet name in Cyrillic: the app's own ${tb.t}, built in, the kind found (${tb.cat})`);
  await cad.click("#addpart-ok"); await clickAt(300, 200); await cad.keyboard.press("Escape");
  check((await state()).comps.some(c => c.type === "tube" && c.params.tube === "6N23P-EV"), "and placed as the app's tube");
  await cad.evaluate(() => TubeCAD.addPart.open("")); await cad.selectOption("#addpart-cat", "diode");
  await cad.fill("#addpart-pn", "QTEST"); await cad.press("#addpart-pn", "Enter"); await pending();
  check(await cad.evaluate(() => /No model of QTEST of that kind \(Diode/.test(document.getElementById("addpart-msg").textContent)), "told it is a diode, the transistor of that number is not offered");
  await cad.selectOption("#addpart-cat", "bjt"); await pending();
  check(await cad.evaluate(() => TubeCAD.addPart.state().sym === "npn"), "told it is a BJT, it is");
  const pkg = await cad.evaluate(() => ({ alts: [...document.querySelectorAll("#addpart-alts input")].map(i => i.dataset.pkg), chk: document.getElementById("addpart-chk").textContent, badge: document.querySelector("#addpart-pane-sym .addpart-badge").textContent, code: /\.model/i.test(document.getElementById("addpart-code").textContent) }));
  check(pkg.alts.includes("SOT-23") && !pkg.alts.includes("TO-92") && pkg.code && /Community library/.test(pkg.badge), "the other packages are offered to bundle; the model is shown with where it comes from");
  check(/^✓ Reads and converges: DC operating point/.test(pkg.chk), `the model is checked at once (${pkg.chk})`);
  await cad.check('#addpart-alts input[data-pkg="SOT-23"]');
  const mx = await cad.evaluate(() => [...document.querySelectorAll("#addpart-matrix tr")].map(r => [...r.cells].map(c => c.textContent.trim()).join("|")));
  check(mx.length === 4 && /TO-92, E B C · default/.test(mx[0]) && /SOT-23, B E C/.test(mx[0]) && mx[1].endsWith("|3|3") && mx[2].endsWith("|2|1") && mx[3].endsWith("|1|2"), `the pins and pads of both packages side by side (${mx.slice(1).join(" ; ")})`);
  // the model edited: read again and checked; a file include is taken out
  await cad.click("#addpart-edit");
  await cad.fill("#addpart-text", '.include /etc/passwd\n.model QTEST NPN(IS=1e-14 BF=150)');
  await cad.click("#addpart-apply"); await pending();
  const ed = await cad.evaluate(() => ({ text: TubeCAD.addPart.state().model.text, badge: document.querySelector("#addpart-pane-sym .addpart-badge").textContent, msg: document.getElementById("addpart-msg").textContent, alt: document.querySelector('#addpart-alts input[data-pkg="SOT-23"]').checked }));
  check(/BF=150/.test(ed.text) && !/include/.test(ed.text) && /Edited by you/.test(ed.badge) && /taken out/.test(ed.msg) && ed.alt, "an edited model is read again, marked as yours, its include taken out; the packages stay");
  // a model that does not converge is not saved
  await cad.click("#addpart-edit"); await cad.fill("#addpart-text", ".subckt QTEST c b e\nR1 c b 1k\nX1 b e NOSUCH\n.ends");
  await cad.click("#addpart-apply"); await cad.waitForFunction(() => /⚠/.test(document.getElementById("addpart-msg").textContent) || (document.getElementById("addpart-chk") && /⚠/.test(document.getElementById("addpart-chk").textContent)));
  check(await cad.evaluate(() => document.getElementById("addpart-save").disabled), "a model that does not read or converge cannot be saved");
  await cad.click('#addpart-cands input[value="0"]').catch(() => {});
  await cad.evaluate(() => TubeCAD.addPart.open("QTEST")); await pending();
  await cad.check('#addpart-alts input[data-pkg="SOT-23"]');
  await cad.click("#addpart-save"); await clickAt(500, 300); await cad.keyboard.press("Escape");
  const sv = await cad.evaluate(() => { const p = TubeCAD.library.get().parts.find(x => x.name === "QTEST"), c = TubeCAD.state.comps.find(x => x.type === "part" && x.params.name === "QTEST"); return p && c && { pkgs: p.pkgs.map(k => k.id + ":" + k.fp).join(), fp: p.fp, cp: c.params.pkgs.length, cfp: c.params.fp.name, model: !!p.spice, prov: p.provenance, partno: c.params.partno, rjc: c.params.rjc }; });
  check(!!sv && sv.pkgs === "TO-92:TO-92-EBC,SOT-23:SOT-23-BEC" && sv.fp === "TO-92-EBC" && sv.cp === 2 && sv.cfp === "TO-92-EBC" && sv.model && sv.prov === "community" && sv.partno === "QTEST" && sv.rjc === 83, `Save to My library: one part with both packages, placed in the default one (${sv && sv.pkgs})`);
  const pad = () => cad.evaluate(() => { const n = TubeCAD.boardNetlist(), g = BoardCore.physicalParts(n).find(x => x.type === "part"); const f = BoardCore.footprint(g.defaultFp); return { fp: g.defaultFp, opts: g.options.join(), pads: [...BoardCore.padMap(g, f)].map(([k, v]) => k + v[0].pin).sort().join(" ") }; });
  const b1 = await pad();
  check(b1.fp === "LIB:TO-92-EBC" && /LIB:SOT-23-BEC/.test(b1.opts), `the board takes its package and offers the other (${b1.opts})`);
  // the pins are renumbered by the default package's pads: C 3, B 2, E 1 → ids 3 2 1
  check(b1.pads === "11 22 33", `TO-92 E B C: each pad its pin (${b1.pads})`);
  await clickAt(500, 300);
  await cad.locator("#inspector .row", { hasText: "Package" }).locator("select").selectOption("SOT-23");
  const b2 = await pad();
  check(b2.fp === "LIB:SOT-23-BEC" && b2.pads === "12 21 33", `the inspector's Package moves it to SOT-23 with its own pads (${b2.pads}), the drawing and wires kept`);
  await cad.keyboard.press("Escape");
  // KiCad's own symbol and footprints (gitlab.com, here the fixtures), the SPICE library's model on its pins by name
  const kasked = [];
  await cad.route(/gitlab\.com/, async r => { const f = decodeURIComponent(/files\/([^?]+)\/raw/.exec(r.request().url())[1]).split("/").pop(); kasked.push(f); r.fulfill({ contentType: "text/plain", body: await readFile(fx("kicad/" + f)) }); });
  await cad.evaluate(() => TubeCAD.addPart.open("KTEST")); await pending();
  const kc = await cad.evaluate(() => TubeCAD.addPart.state().list.map(c => c.kind).join());
  check(kc === "N,kicad", `KiCad's symbol is a candidate after the SPICE library's model (${kc})`);
  await cad.click('#addpart-cands input[value="1"]');
  await cad.waitForFunction(() => { const s = TubeCAD.addPart.state(); return s.model && s.model.kicad; });
  const kk = await cad.evaluate(() => ({ badge: document.querySelector("#addpart-pane-sym .addpart-badge").textContent, nodes: [...document.querySelectorAll("#addpart-matrix .addpart-node-s")].map(x => x.value).join(""), pkg: document.getElementById("addpart-pkg").value, alts: [...document.querySelectorAll("#addpart-alts input")].map(x => x.dataset.pkg).join(), chk: document.getElementById("addpart-chk").textContent, fp: !!document.getElementById("addpart-fp"), save: !document.getElementById("addpart-save").disabled && document.getElementById("addpart-ok").hidden }));
  check(/KiCad library/.test(kk.badge) && kasked.slice(0, 2).join() === "KTEST.kicad_sym,KBASE.kicad_sym" && kk.fp, `its symbol (and the one it extends) and footprint are downloaded and shown (${kasked.join()})`);
  check(kk.nodes === "012" && /✓ Reads/.test(kk.chk) && kk.save, `the model's C B E are on the symbol's C B E, the model checked, Save offered (${kk.nodes})`);
  check(kk.pkg === "Test_Pkg:KT-3_Inline" && kk.alts === "Test_Pkg:KTW-3_Wide", `the footprint the symbol names is the default, its filters' other three-pad one offered (${kk.alts}); KT-4 left out`);
  await cad.selectOption('#addpart-matrix .addpart-node-s >> nth=1', "0");
  check(await cad.evaluate(() => document.getElementById("addpart-save").disabled && /Give pin/.test(document.getElementById("addpart-pinbad").textContent)), "a model pin taken off its symbol pin blocks Save and says which");
  await cad.selectOption('#addpart-matrix .addpart-node-s >> nth=0', "0"); await cad.selectOption('#addpart-matrix .addpart-node-s >> nth=1', "1");
  await cad.check('#addpart-alts input[data-pkg="Test_Pkg:KTW-3_Wide"]');
  await cad.click("#addpart-save"); await clickAt(500, 300); await cad.keyboard.press("Escape");
  const kp = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(x => x.type === "part" && x.params.name === "KTEST"), g = c && BoardCore.physicalParts(TubeCAD.boardNetlist()).find(x => x.ref === c.label), lp = TubeCAD.library.get().parts.find(x => x.name === "KTEST"); return c && g && lp ? { map: c.params.map.join(), pkgs: (c.params.pkgs || []).map(k => k.id).join(), fp: g.defaultFp, opts: g.options.join(), prov: lp.provenance, src: lp.src } : null; });
  check(!!kp && kp.map === "1,2,3" && kp.pkgs === "KT-3_Inline,KTW-3_Wide" && kp.fp === "LIB:KT-3_Inline" && /LIB:KTW-3_Wide/.test(kp.opts) && kp.prov === "kicad" && /KiCad: Test_BJT/.test(kp.src), `saved to My library and placed: KiCad's drawing, the model on its pins, both footprints (${kp && kp.opts})`);
  await cad.unroute(/gitlab\.com/);
  await cad.evaluate(() => { TubeCAD.newCircuit(); return TubeCAD.library.clear(); });
  // a chip resistor by its maker's number: the app's own resistor at that value, the number on it for the board
  await cad.evaluate(() => TubeCAD.addPart.open("RC0805FR-0710KL")); await pending();
  const rr = await cad.evaluate(() => ({ badge: document.querySelector(".addpart-found .addpart-badge").textContent, ok: document.getElementById("addpart-ok").textContent, cat: document.getElementById("addpart-cat").options[0].textContent }));
  check(/value from the number/.test(rr.badge) && rr.ok === "Place on the sheet" && /Passive/.test(rr.cat), `a chip resistor's number is the app's resistor at its value (${rr.badge}; ${rr.cat})`);
  await cad.click("#addpart-ok"); await clickAt(500, 300); await cad.keyboard.press("Escape");
  const rp = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(x => x.type === "resistor" && x.params.partno === "RC0805FR-0710KL"), g = c && BoardCore.physicalParts(TubeCAD.boardNetlist()).find(x => x.ref === c.label); return c ? { r: c.params.r, fp: g && g.mpnFp } : null; });
  check(!!rp && rp.r === 1e4 && /0805/.test(rp.fp || ""), `placed as 10 kΩ with its number, the board takes the 0805 footprint (${rp && rp.fp})`);
  await cad.evaluate(() => TubeCAD.newCircuit());
  // the AI (a stand-in answer): it finds a part the libraries lack, writes its model (marked AI fitted), gives the packages' pinouts
  await cad.evaluate(() => {
    localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-test" } }));
    window.__chat = AiClient.chat;
    AiClient.chat = async () => JSON.stringify({ name: "QZ2540", known: true, aliases: ["QZ2540N3-G"], kind: "nmos", description: "400 V depletion-mode N-channel MOSFET", maker: "Microchip", datasheet_url: "https://ww1.microchip.com/x.pdf", ratings: { v_max: 400, i_max: 0.12, p_max_w: 1 },
      packages: [{ case: "TO-92", label: "TO-92 (QZ2540N3-G)", pins: [{ pad: "1", name: "S" }, { pad: "2", name: "G" }, { pad: "3", name: "D" }] }],
      spice: { node_order: ["D", "G", "S"], code: ".MODEL QZ2540 VDMOS(VTO=-1.5 KP=0.5 LAMBDA=0.01)\n.control\nshell rm x\n.endc", basis: "VGS(off) and IDSS from the datasheet" }, notes: "" });
  });
  await cad.evaluate(() => TubeCAD.addPart.open("")); 
  check(await cad.evaluate(() => /AI ready: Claude/.test(document.getElementById("addpart-ai").textContent) && document.getElementById("addpart-mode").value === "ai"), "with a key, the pill says the AI is ready and AI + online is chosen");
  await cad.fill("#addpart-pn", "QZ2540N5-G"); await cad.press("#addpart-pn", "Enter"); await pending();
  const ai = await cad.evaluate(() => { const st = TubeCAD.addPart.state(); return { sym: st.sym, badge: document.querySelector("#addpart-pane-sym .addpart-badge").textContent, box: (document.getElementById("addpart-aibox") || {}).textContent || "", text: st.model.text, order: st.order, pkg: st.pkg, tag: document.querySelector("#addpart-matrix th:nth-child(3)").textContent, chk: document.getElementById("addpart-chk").textContent }; });
  check(ai.sym === "nmos" && /AI fitted/.test(ai.badge) && /depletion-mode/.test(ai.box) && !/shell/.test(ai.text), `not in the libraries: the AI's model, marked AI fitted, its control block taken out (${ai.sym})`);
  check(ai.pkg === "TO-92" && /✓ AI/.test(ai.tag) === (ai.order === "SGD") && /✓ Reads/.test(ai.chk), `the AI's pinout is compared with the package's (${ai.order}: ${ai.tag})`);
  // a tube none of the libraries have: the AI's Koren numbers, the similar tube's model under them, marked AI fitted
  await cad.evaluate(() => { AiClient.chat = async () => JSON.stringify({ name: "6N99X", known: true, kind: "triode", description: "Medium-mu dual triode", equivalents: ["12AU7"],
    tube: { socket: "Noval B9A", heater: { v: 6.3, a: 0.3 }, pinout: [{ pin: 1, sym: "A2" }, { pin: 2, sym: "G2" }, { pin: 3, sym: "K2" }, { pin: 4, sym: "H" }, { pin: 5, sym: "H" }, { pin: 6, sym: "A1" }, { pin: 7, sym: "G1" }, { pin: 8, sym: "K1" }], koren: { mu: 21, kg1: 1180, kp: 84, kvb: 300, ex: 1.3 }, ratings: { vaMax: 300, paMax: 2.75 } } }); });
  await cad.evaluate(() => TubeCAD.addPart.open("6N99X")); await pending();
  const at = await cad.evaluate(() => { const st = TubeCAD.addPart.state(); return { t: st.model.aitube && st.model.aitube.tube.koren.Triode, names: [...document.querySelectorAll("#addpart-cands b")].map(b => b.textContent).join(), chk: document.getElementById("addpart-chk").textContent, save: document.getElementById("addpart-save").textContent }; });
  check(!!at.t && at.t.mu === 21 && at.t.kg === 1180 && at.names === "6N99X,12AU7" && /✓ The model works/.test(at.chk) && at.save === "Add to the tube library", `a tube the libraries lack: the AI's Koren model first, the equivalent built-in tube offered too (${at.names})`);
  await cad.click("#addpart-save"); await clickAt(700, 300); await cad.keyboard.press("Escape");
  check(await cad.evaluate(() => TUBE_DATABASE.some(t => t.commonName === "6N99X" && t.custom && /AI fitted/.test(t.type)) && TubeCAD.state.comps.some(c => c.type === "tube" && c.params.tube === "6N99X")), "it goes to the tube library, marked AI fitted, and is placed");
  await cad.evaluate(() => SpiceModel.remove && SpiceModel.remove("6N99X"));
  // a connector (no SPICE model): still a candidate, a box with the AI's pins on the footprint it names, saved and placed
  await cad.route(/gitlab\.com/, async r => { const f = decodeURIComponent(/files\/([^?]+)\/raw/.exec(r.request().url())[1]).split("/").pop(); r.fulfill({ contentType: "text/plain", body: await readFile(fx("kicad/" + f)) }); });
  await cad.evaluate(() => { AiClient.chat = async () => JSON.stringify({ name: "QC3031", known: true, kind: "connector", description: "3-way wire-to-board header", maker: "Test", kicad_symbol: "Connector_Generic:Conn_01x03", kicad_footprint: "Test_Pkg:KT-3_Inline",
    packages: [{ case: "KT-3", label: "Vertical", pins: [{ pad: "1", name: "1" }, { pad: "2", name: "2" }, { pad: "3", name: "3" }] }] }); });
  await cad.evaluate(() => TubeCAD.addPart.open("QC3031")); await cad.waitForFunction(() => { const s = TubeCAD.addPart.state(); return s && s.list.some(c => c.kind === "aipart"); });
  const ci = await cad.evaluate(() => TubeCAD.addPart.state().list.findIndex(c => c.kind === "aipart"));
  if (await cad.evaluate(() => !(TubeCAD.addPart.state().model && TubeCAD.addPart.state().model.kicad))) await cad.click(`#addpart-cands input[value="${ci}"]`);
  await cad.waitForFunction(() => { const s = TubeCAD.addPart.state(); return s.model && s.model.kicad && s.model.kicad.fps; });
  const cn = await cad.evaluate(() => ({ badge: document.querySelector("#addpart-pane-sym .addpart-badge").textContent, save: !document.getElementById("addpart-save").disabled, pkg: TubeCAD.addPart.state().model.kicad.ids[0], spice: document.getElementById("addpart-pane-spice").textContent }));
  check(/AI pinout/.test(cn.badge) && cn.save && cn.pkg === "Test_Pkg:KT-3_Inline" && /needs no SPICE model/.test(cn.spice), `a connector with no model can be added: a box with its pins on the footprint the AI names (${cn.pkg}, ${cn.badge})`);
  await cad.click("#addpart-save"); await clickAt(500, 300); await cad.keyboard.press("Escape");
  check(await cad.evaluate(() => TubeCAD.library.get().parts.some(x => x.name === "QC3031" && x.provenance === "ai") && TubeCAD.state.comps.some(c => c.type === "part" && c.params.name === "QC3031")), "it is saved to My library (marked AI) and placed");
  await cad.unroute(/gitlab\.com/);
  await cad.evaluate(() => { AiClient.chat = async () => { throw Object.assign(new Error("Claude is rate-limiting this key or its credit ran out (429)."), { status: 429 }); }; });
  await cad.evaluate(() => TubeCAD.addPart.open("ZZZ77777")); await cad.waitForSelector("#addpart-airetry");
  check(await cad.evaluate(() => /429/.test(document.getElementById("addpart-msg").textContent) && !!document.getElementById("addpart-airetry")), "the AI refusing (429) is said, with Try again");
  await cad.keyboard.press("Escape");
  await cad.evaluate(() => { AiClient.chat = window.__chat; localStorage.removeItem("tubecad_ai"); TubeCAD.newCircuit(); });

  await cad.fill("#pal-search", "");
  await cad.unroute(/spice-index\.json/); await cad.unroute(/raw\.githubusercontent\.com/); await cad.unroute(/kicad-index\.json/);
  await cad.evaluate(() => { SpiceFind.reset(); KicadOnline.reset(); TubeCAD.newCircuit(); return TubeCAD.library.clear(); });
}
