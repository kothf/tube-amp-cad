// The simulated network: a web-server sketch on an ESP32 or ESP8266, its page beside the sketch (Web page), the
// page's links, forms and scripts in Run live, the address field, pages asked for by a test script, the examples.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const build = (board, parts, nets) => cad.evaluate(async ({ board, parts, nets }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (label, type, params, x, y, rot) => { const c = C.makeComp(type, params || {}, x, y, rot || 0); c.label = label; S.comps.push(c); return c; };
  const U = put("A1", "mcu", { board }, 460, 340);
  (parts || []).forEach(q => put(...q));
  Object.entries(nets).forEach(([net, pins]) => pins.forEach(ref => {
    const [label, pin] = ref.split("."), c = S.comps.find(k => k.label === label), p = C.compPins(c).find(q => q.id === pin);
    const dx = p.x - c.x, dy = p.y - c.y, hor = Math.abs(dx) >= Math.abs(dy), ex = p.x + (hor ? Math.sign(dx) * 20 : 0), ey = p.y + (hor ? 0 : Math.sign(dy) * 20);
    C.addSegment(p.x, p.y, ex, ey);
    S.comps.push(net === "0" ? C.makeComp("ground", {}, ex, ey, 0) : C.makeComp("netlabel", { name: net }, ex, ey, hor ? (dx > 0 ? 0 : 2) : (dy < 0 ? 1 : 3)));
  }));
  C.normalizeWires(); S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); S.view.scale = 0.9; S.view.ox = 30; S.view.oy = 10; C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 700));
}, { board, parts, nets });
const errs = () => cad.evaluate(() => TubeCAD.mcu().check().filter(p => p.kind === "err").map(p => `${p.line}: ${p.msg}`));
const example = async id => { await cad.click("#btn-cd-sketch").then(() => cad.selectOption("#cd-example", id)); await cad.waitForTimeout(900); return errs(); };
async function run(stop) {
  await cad.fill("#cd-stop", String(stop)); await cad.dispatchEvent("#cd-stop", "change");
  await cad.click("#btn-cd-run");
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.tran && !S.tran.job && TubeCAD.mcu().state.run && !TubeCAD.mcu().state.stale; }, null, { timeout: 120000 });
  await cad.waitForTimeout(400);
}
const frame = () => cad.frames().find(f => f !== cad.mainFrame() && f.url().startsWith("about:srcdoc"));
const page = async () => { const f = frame(); return f ? (await f.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").trim() : "(no page)"; };
const status = () => cad.evaluate(() => document.getElementById("cd-web-status").innerText.replace(/\s+/g, " ").trim());
const pageHas = async (re, ms = 20000) => { const end = Date.now() + ms; for (;;) { const t = await page().catch(() => ""); if (re.test(t) || Date.now() > end) return t; await cad.waitForTimeout(150); } };
const ui = () => cad.evaluate(() => { const $ = id => document.getElementById(id); return { btn: !$("btn-cd-web").hidden, on: $("btn-cd-web").getAttribute("aria-pressed") === "true", box: !$("cd-web").hidden, head: document.querySelector("#cd-ser-box .cd-side-head b").textContent, host: $("cd-web-host").textContent, url: $("cd-web-url").value, serial: !!$("cd-serial").offsetParent, note: $("cd-serial-note").innerHTML }; });
const live = async on => { if ((await cad.evaluate(() => TubeCAD.mcu().live.on)) !== on) { await cad.click("#btn-cd-live"); await cad.waitForFunction(on => TubeCAD.mcu().live.on === on && !TubeCAD.mcu().live.starting, on, { timeout: 60000 }); await cad.waitForTimeout(300); } };

// --- an ESP32 with a lamp on its pin: the example's page after a run, and alive in Run live -------------------
{
  await build("esp32", [["R1", "resistor", { r: 330 }, 760, 300], ["HL1", "led", {}, 860, 300]], { 0: ["A1.GND", "HL1.K"], L: ["A1.IO2", "R1.1"], M: ["R1.2", "HL1.A"] });
  const before = await ui();
  check(!before.btn && !before.box, "a sketch without a web server has no Web page button");
  const ex = await cad.evaluate(() => [...document.getElementById("cd-example").options].map(o => o.value));
  check(ex.includes("webled") && ex.includes("webap") && !ex.includes("e82web"), `the ESP32 is offered its web examples (${ex.filter(x => /web/.test(x))})`);
  const e = await example("webled");
  check(!e.length && (await ui()).btn, `the example reads without problems and the Web page button is there (${e})`);
  await run(1.5);
  const a = await ui(), serial = await cad.evaluate(() => TubeCAD.mcu().state.run.serial.map(q => q.s).join(""));
  check(/Open http:\/\/192\.168\.1\.50/.test(serial), `the sketch joins the network and prints its address (${serial.trim().split("\n").pop()})`);
  check(/WiFi: joined "MyNetwork", the board is at 192\.168\.1\.50/.test(a.note.replace(/<[^>]+>/g, "")) && /data-act="web"/.test(a.note), "the Serial monitor's note says where the board is and offers its page");
  // (an earlier part may have left the Test script pane or the plotter open: the note shows with the monitor's text)
  if (await cad.evaluate(() => !document.getElementById("cd-test").hidden)) { await cad.click("#btn-cd-test-close"); await cad.waitForTimeout(200); }
  if (await cad.evaluate(() => document.getElementById("btn-cd-plot").getAttribute("aria-pressed") === "true")) { await cad.click("#btn-cd-plot"); await cad.waitForTimeout(200); }
  await cad.click("#cd-serial-note [data-act=web]"); await cad.waitForTimeout(500);
  const b = await ui(), st = await status(), tx = await page();
  check(b.on && b.box && b.head === "Web page" && b.host === "http://192.168.1.50" && !b.serial, `Web page takes the monitor's place (${b.head}, ${b.host})`);
  check(/GET \/ at [\d.]+ m?s: 200 OK · text\/html/.test(st) && /Run live/.test(st), `the first page was asked for in the run, and the status says the links need Run live (${st})`);
  check(/The lamp is OFF/.test(tx) && /Switch on/.test(tx), `the page shows as a browser would show it (${tx})`);
  await live(true);
  await pageHas(/The lamp is OFF/);
  await frame().click("text=Switch on");
  const on = await pageHas(/The lamp is ON/), u = await ui();
  const lit = await cad.evaluate(() => { const r = TubeCAD.mcu().state.run; const p = r && r.pins && (r.pins.IO2 || r.pins["IO2"]); return p ? p.level !== undefined ? p.level : p : null; });
  check(/The lamp is ON/.test(on) && u.url === "/on", `in Run live a click on the page's link reaches the sketch (${on}; address ${u.url}; pin ${JSON.stringify(lit)})`);
  await cad.fill("#cd-web-url", "/nothing"); await cad.press("#cd-web-url", "Enter");
  const nf = await pageHas(/No such page/), st2 = await status();
  check(/No such page/.test(nf) && /404/.test(st2), `an address typed in asks the sketch: 404 for a page it has not (${st2})`);
  await cad.fill("#cd-web-url", "/off"); await cad.click("#btn-cd-web-go");
  check(/The lamp is OFF/.test(await pageHas(/The lamp is OFF/)), "Open asks for the address");
  await live(false);
  // back to the monitor
  await cad.click("#btn-cd-web"); await cad.waitForTimeout(300);
  const c = await ui();
  check(!c.on && !c.box && c.head === "Serial monitor" && c.serial, `the button gives the Serial monitor back (${c.head})`);
}

// --- pages in a test script: open, expect page, and the lamp in the circuit ------------------------------------
{
  if (await cad.evaluate(() => document.getElementById("cd-test").hidden)) { await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-test")); await cad.waitForTimeout(200); }
  await cad.fill("#cd-test-text", `at 1 s: open /on\nby 1.5 s: expect page "The lamp is ON"\nat 1.5 s: expect HL1 lit\nat 2 s: open /off\nat 2.5 s: expect page "lamp is OFF"\nat 2.5 s: expect HL1 dark\nat 2.6 s: expect page "is ON"`);
  await cad.click("#btn-cd-test-run");
  await cad.waitForFunction(() => { const T = TubeCAD.mcu().test; return !T.pending && (T.rows || T.error || T.errors.length); }, null, { timeout: 120000 });
  await cad.waitForTimeout(300);
  const t = await cad.evaluate(() => { const T = TubeCAD.mcu().test; return { rows: (T.rows || []).map(r => [r.kind, r.ok, r.got]), errors: T.errors, error: T.error }; });
  const ok = t.rows.filter(r => r[0] === "expect").map(r => r[1]);
  check(!t.errors.length && ok.join() === "true,true,true,true,false", `a test opens pages and checks their text and the lamp (${JSON.stringify(t.rows.filter(r => r[0] === "expect").map(r => r[2]))}${JSON.stringify(t.errors)})`);
  check(/GET \/off answered 200: "The lamp is OFF/.test((t.rows[t.rows.length - 1] || [])[2] || ""), "a failed page check quotes what the page said");
  await cad.fill("#cd-test-text", `at 1 s: open on\nat 2 s: expect page ON`);
  await cad.click("#btn-cd-test-run"); await cad.waitForTimeout(500);
  const bad = await cad.evaluate(() => TubeCAD.mcu().test.errors.map(e => e.msg));
  check(bad.length === 2 && /open \/led\/on/.test(bad[0]) && /in quotes/.test(bad[1]), `steps that do not read say how to write them (${bad.join(" | ")})`);
  await cad.click("#btn-cd-test-close"); await cad.waitForTimeout(150);
}

// --- the board as its own access point: a raw-string page whose script asks for a reading ----------------------
{
  await build("esp32", [["RP1", "pot", { r: 10000, pos: 0.5 }, 200, 300]], { 0: ["A1.GND", "RP1.1"], V: ["A1.3V3", "RP1.2"], S: ["A1.IO34", "RP1.W"] });
  const e = await example("webap");
  check(!e.length, `the access-point example reads without problems (${e})`);
  if (!(await ui()).on) await cad.click("#btn-cd-web");
  await live(true);
  const tx = await pageHas(/\d\.\d\d V/), u = await ui();
  check(/Pin 34 1\.[5-7]\d V/.test(tx) && u.host === "http://192.168.4.1", `the page's script asks the sketch for the reading: half the supply from the pot (${tx}; ${u.host})`);
  const n = await cad.evaluate(() => TubeCAD.mcu().state.run.web.log.filter(e => /^x/.test(e.id) && e.url === "/volts").length);
  await cad.waitForTimeout(2500);
  const n2 = await cad.evaluate(() => TubeCAD.mcu().state.run.web.log.filter(e => /^x/.test(e.id) && e.url === "/volts").length);
  check(n >= 1 && n2 > n, `and goes on asking as its timer runs (${n} then ${n2} requests)`);
  await live(false);
  const st = await status();
  check(/while the circuit runs/.test(st) && /Run live/.test(st), `stopped, the status says the page's requests need the run (${st})`);
  // the page's timer goes on asking after the stop: those requests stay unanswered, and nothing is thrown
  const thrown = []; const onErr = e => thrown.push(e.message); cad.on("pageerror", onErr);
  await cad.waitForTimeout(2500); cad.off("pageerror", onErr);
  check(!thrown.length, `the page's script raises no error when it asks after the stop (${thrown.join("; ")})`);
}

// --- an ESP8266: a form sent by POST, the answer a redirect -----------------------------------------------------
{
  await build("d1mini", [], { 0: ["A1.GND"] });
  const ex = await cad.evaluate(() => [...document.getElementById("cd-example").options].map(o => o.value));
  const e = await example("e82web");
  check(ex.includes("e82web") && !ex.includes("webled") && !e.length, `the D1 mini is offered its own web example, and it reads (${e})`);
  if (!(await ui()).on) await cad.click("#btn-cd-web");
  await live(true);
  await pageHas(/The lamp is OFF/);
  await frame().click("input[type=submit]");
  const tx = await pageHas(/The lamp is ON/), log = await cad.evaluate(() => TubeCAD.mcu().state.run.web.log.map(e => `${e.method} ${e.url} ${e.status}`));
  check(/The lamp is ON/.test(tx) && log.includes("POST /set 303") && log.filter(l => l === "GET / 200").length === 2, `the form's POST reaches the sketch and its redirect is followed (${log.join(", ")})`);
  await live(false);
  await cad.click("#btn-cd-web"); await cad.waitForTimeout(200);
}
