// A circuit with a board, exported: the KiCad project names KiCad's own symbol and carries the sketch; the SPICE
// netlist has the board's pins as they were in the last transient run, and the dialog says where they come from
// (after setup() before a run, after a change to the circuit; in Russian too).
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const CODE = "void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(1);\n  digitalWrite(13, LOW);\n  delay(1);\n}\n";
await cad.evaluate(async code => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  ["btn-cd-close", "btn-spice-close"].forEach(id => { const b = document.getElementById(id); if (b && b.getClientRects().length) b.click(); });
  S.comps = []; S.wires = []; S.blocks = []; C.storeBoard(null);
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const U = put("mcu", { board: "uno", code }, 300, 300, "A1"), r = put("resistor", { r: 330 }, 760, 140, "R1"), l = put("led", { color: "red" }, 960, 140, "HL1");
  join(U, "D13", "L13"); join(U, "GND", "0"); join(r, "1", "L13"); join(r, "2", "LA"); join(l, "A", "LA"); join(l, "K", "0");
  S.topo = null; S.sel.comps.clear(); C.commit(); C.fitView();
  await new Promise(q => setTimeout(q, 500));
  C.runSim();
}, CODE);
await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.state.sim.result && TubeCAD.state.sim.result.mcu, null, { timeout: 60000 });

// ---- KiCad ----
const kic = await cad.evaluate(async () => { const f = await TubeCAD.kicadFiles(), names = Object.keys(f); return { names, sch: names.filter(n => /\.kicad_sch$/.test(n)).map(n => String(f[n])).join("\n"), ino: String(f[names.find(n => /\.ino$/.test(n))] || "") }; });
check("the KiCad project places the UNO as KiCad's own MCU_Module:Arduino_UNO_R3", /\(lib_id "MCU_Module:Arduino_UNO_R3"\)/.test(kic.sch) && /\(symbol "MCU_Module:Arduino_UNO_R3"/.test(kic.sch), kic.sch.match(/lib_id "[^"]*"/g));
check("with KiCad's footprint field for it kept as the project's own (KiCad draws its UNO the other way up)", /"Footprint" "TubeAmpCAD:ARDUINO-UNO"/.test(kic.sch), kic.sch.match(/"Footprint" "[^"]*"/g));
check("the sketch is in the project, in a folder of the board's name", kic.names.includes("sketches/A1/A1.ino") && kic.ino === CODE, kic.names);

// ---- SPICE ----
// (a part before this one may have left the Transient tab starting from zero: the .tran line then ends in uic)
const spice = async () => { await cad.evaluate(() => document.getElementById("btn-spice").click()); await cad.waitForTimeout(150);
  const r = await cad.evaluate(() => { const n = document.getElementById("spice-note"); return { shown: !n.hidden && n.getClientRects().length > 0, note: n.textContent, role: n.getAttribute("role"), text: document.getElementById("spice-text").value }; });
  await cad.click("#btn-spice-close"); return r; };
let s = await spice();
check("before a transient run the SPICE dialog says the pins are as after setup(), and what to do for more", s.shown && s.role === "status" && /^SPICE cannot run a sketch: each board's pins are written as they are after setup\(\)\. For what loop\(\) does, run Analyze ▾ Transient first, then export\.$/.test(s.note), s.note);
check("the netlist says the same, with each pin's state", /\* \S+: a microcontroller board \(Arduino UNO R3\)\. SPICE cannot run its sketch.*after setup\(\)/.test(s.text) && /\* {3}D13 output (high|low)/.test(s.text), s.text.split("\n").filter(l => /^\*/.test(l)).slice(0, 6));
check("the board's own supply is in the netlist (USB behind its fuse)", /^V\S+_usb \S+ 0 DC 5$/m.test(s.text) && /^R\S+_usbr /m.test(s.text));

const wasOpen = await cad.evaluate(() => !document.getElementById("tr-pane").hidden);
if (!wasOpen) { await cad.click("#btn-analyze"); await cad.click("#btn-transient"); await cad.keyboard.press("Escape"); }
await cad.fill("#tr-stop", "6m"); await cad.press("#tr-stop", "Tab");
await cad.fill("#tr-step", ""); await cad.press("#tr-step", "Tab");
await cad.click("#btn-tr-run");
await cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && (T.result || T.error); }, null, { timeout: 120000 });
s = await spice();
check("after a transient run the dialog says the pins come from it, with its length", /^SPICE cannot run a sketch: each board's pins are written as they were in the last transient run \(6ms\)\. Run the netlist over the same time\.$/.test(s.note), s.note);
const pwl = /^V(\S+)_D13_s \S+ 0 PWL\(([^)]*)\)/m.exec(s.text), pts = pwl ? pwl[2].replace(/\n\+/g, " ").trim().split(/\s+/).map(Number) : [];
check("D13 is a PWL source of its level: six edges in 6 ms, 0 to 1", pts.length >= 24 && pts.filter((_, k) => k % 2).every(v => v === 0 || v === 1) && Math.abs(pts[pts.length - 2] - 0.006) < 1e-3, pts.slice(0, 12));
check("behind its output resistance, fed from the board's supply and returned to its ground", pwl && new RegExp(`^B${pwl[1]}_D13_h \\S+ \\S+ I=V\\(${pwl[1]}_D13_s\\)\\*V\\(${pwl[1]}_D13_g\\)\\*V\\(`, "m").test(s.text) && new RegExp(`^B${pwl[1]}_D13_l \\S+ 0 I=\\(1-V\\(`, "m").test(s.text));
check("the netlist runs over the same time, in steps short enough to keep the edges", /^\.tran \S+ 0\.006 0 (\S+)( uic)?$/m.test(s.text) && +/^\.tran \S+ 0\.006 0 (\S+)( uic)?$/m.exec(s.text)[1] <= 2e-4 && /in the last transient run \(0\.006 s\)/.test(s.text), (s.text.match(/^\.tran.*$/m) || [])[0]);

await cad.evaluate(() => { window.I18n.set("ru"); });
await cad.waitForTimeout(300);
s = await spice();
check("the note is in Russian with the interface", s.shown && /SPICE не может выполнить скетч/.test(s.note) && /\(6ms\)/.test(s.note) && !/cannot run/.test(s.note), s.note);
await cad.evaluate(() => { window.I18n.set("en"); });
await cad.waitForTimeout(300);

await cad.evaluate(() => { const S = TubeCAD.state; S.comps.find(c => c.label === "R1").params.r = 470; TubeCAD.commit(); });
await cad.waitForTimeout(700);
await cad.waitForFunction(() => !TubeCAD.state.sim.busy, null, { timeout: 60000 });
s = await spice();
check("after a change to the circuit the old run is not used: the dialog says so", /^SPICE cannot run a sketch, and the circuit has changed since the last transient run: each board's pins are written as they are after setup\(\)\. For what loop\(\) does, run Analyze ▾ Transient again, then export\.$/.test(s.note) && !/PWL\(/.test(s.text), s.note);

// a circuit with no board: no note
await cad.evaluate(() => { const S = TubeCAD.state; S.comps = S.comps.filter(c => c.type !== "mcu"); S.topo = null; TubeCAD.commit(); });
await cad.waitForTimeout(400);
s = await spice();
check("a circuit with no board has no note above its netlist", !s.shown && s.note === "", s.note);
if (!wasOpen) { await cad.click("#btn-analyze"); await cad.click("#btn-transient"); await cad.keyboard.press("Escape"); }
check("no errors on the page", !pageErrors.length, pageErrors);
