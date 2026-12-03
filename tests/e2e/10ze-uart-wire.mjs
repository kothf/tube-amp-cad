// A serial port's bytes on the wire (sim-digital.js uartPlay, uartHear): a UNO prints, its TX line goes through two
// Schmitt inverters to another UNO's RX. The line carries the frames, the second board reads them from the wire
// bit by bit and its monitor's note says so; one inverter turns the line upside down and the board says why
// nothing arrives.
import { browser, U, check as verdict } from "./harness.mjs";
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage(); await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const TX = "int n = 0;\nvoid setup() {\n  Serial.begin(9600);\n  delay(5);\n}\nvoid loop() {\n  Serial.print(\"T=\");\n  Serial.println(n++);\n  delay(40);\n}\n";
const RX = "void setup() {\n  Serial.begin(9600);\n}\nvoid loop() {\n  if (Serial.available()) Serial.write(Serial.read());\n}\n";
const build = gates => cad.evaluate(async ({ gates, TX, RX }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = p.x < c.x ? -20 : 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const A = put("mcu", { board: "uno", code: TX }, 300, 400, "A1"), B = put("mcu", { board: "uno", code: RX }, 2200, 400, "A2");
  join(A, "GND", "0"); join(B, "GND", "0"); join(A, "5V", "V5"); join(A, "D1", "TX"); join(B, "D0", gates === 2 ? "RX" : "MID");
  for (let k = 0; k < gates; k++) { const g = put("logic", { model: "74HC14" }, 1100 + k * 400, 1400, "DD" + (k + 1)); join(g, "VCC", "V5"); join(g, "GND", "0"); join(g, "A", k ? "MID" : "TX"); join(g, "Y", k || gates === 1 ? (gates === 1 ? "MID" : "RX") : "MID"); }
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(B.id); C.commit(); C.fitView(); C.mcu().open(B);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-pn-close", "btn-cd-ai-close"].forEach(id => { const b = document.getElementById(id); if (b && b.getClientRects().length) b.click(); });
  return { A: A.id, B: B.id };
}, { gates, TX, RX });
const run = async () => {
  await cad.fill("#cd-stop", "0.2"); await cad.press("#cd-stop", "Tab");
  const seq = await cad.evaluate(() => TubeCAD.state.tran.seq);
  await cad.click("#btn-cd-run");
  await cad.waitForFunction(seq => { const T = TubeCAD.state.tran; return T.seq > seq && !T.job && (T.result || T.error); }, seq, { timeout: 240000, polling: 250 });
  await cad.waitForTimeout(400);
  return cad.evaluate(() => {
    const T = TubeCAD.state.tran, R = T.result, S = TubeCAD.state, A = S.comps.find(c => c.label === "A1"), B = S.comps.find(c => c.label === "A2");
    const net = n => { const q = (T.nets || []).find(x => x.name === n || (x.alias || []).includes(n)); return q ? Array.from(R.nodes[q.net]) : null; };
    const tx = net("TX"), d = R.digital.find(q => q.name === A.id + "#D1");
    return { error: T.error || "", serial: R.mcu[B.id].serial.map(q => q.s).join(""), warnings: R.mcu[B.id].warnings, exact: [R.mcu[A.id].exact, R.mcu[B.id].exact], port: R.mcu[B.id].uart.ports[0],
      lo: Math.min(...tx), hi: Math.max(...tx), falls: d ? Array.from(d.v).filter((v, i) => i && v === 0).length : -1, note: document.querySelector(".cd-note") ? document.querySelector(".cd-note").textContent : "" };
  });
};

// ---- two inverters: the line as it went in ----
await build(2);
let r = await run();
check("both boards run their built programs", r.exact.join() === "true,true" && !r.error, r);
check("the TX wire carries the frames: it swings between ground and 5 V, and the pin's record has their falls", r.lo < 0.3 && r.hi > 4.5 && r.falls > 30, { lo: r.lo, hi: r.hi, falls: r.falls });
check("the second board, behind two gates, reads every line from the wire", /^T=0\r\nT=1\r\nT=2\r\nT=3\r\n/.test(r.serial), r.serial);
check("its report counts the bytes read from the wire, with no warning", r.port.wire >= 20 && r.port.from.length === 0 && !r.warnings.length, [r.port, r.warnings]);
check("and the monitor's note says so", /Serial read \d+ bytes from the wire on D0\/RX, bit by bit at 9600 baud\./.test(r.note), r.note);
await cad.evaluate(() => window.I18n.set("ru")); await cad.waitForTimeout(300);
const ru = await cad.evaluate(() => document.querySelector(".cd-note").textContent);
check("in Russian too", /Serial прочитал с провода на D0\/RX байтов: \d+, бит за битом на скорости 9600 бод\./.test(ru), ru);
await cad.evaluate(() => window.I18n.set("en"));

// ---- one inverter: the line upside down ----
await build(1);
r = await run();
check("behind one inverter nothing readable arrives", !/T=/.test(r.serial) && !r.error, r.serial);
check("and the board's problems say the bytes have no stop bit, once", r.warnings.filter(w => /has no stop bit/.test(w)).length === 1, r.warnings);
check("no errors on the page", pageErrors.length === 0, pageErrors);
await cx.close();
