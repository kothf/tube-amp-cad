/**
 * The simulated network (mcu-libs.js, mcu-sketch.js, sim-digital.js, mcu-test.js): WiFi on an ESP32 or ESP8266
 * joins a made-up network, WebServer and WiFiServer answer the requests the run hands them, raw strings and
 * lambdas as web-server sketches write them, the radio's supply current, and the test script's open, post and
 * expect page (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "mcu-test.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch, T = globalThis.McuTest;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// a sketch on a mock board; reqs: [{ t, id, method, url, body? }] handed to it at their times
function run(code, board, tStop, reqs = []) {
  const b = B.get(board), c = K.compile(code, b);
  if (!c.ok) return { errors: c.errors };
  const log = []; let t = 0;
  const host = { mode() {}, write: (k, v) => log.push([t, "w", k, v]), latch() {}, pwm() {}, dac() {}, read: () => 0, volts: () => 1, vcc: () => b.elec.vcc, aref: () => b.elec.vcc, store: (n, mk) => (host.s[n] || (host.s[n] = mk())), s: {}, power() {} };
  const r = c.start(host); let soft = 0; const rq = reqs.slice().sort((x, y) => x.t - y.t);
  for (let k = 0; k < 4e6 && t < tStop; k++) {
    while (rq.length && rq[0].t <= t) r.http(rq.shift(), t);
    r.poll(t);
    if (t >= soft) { const w = r.step(t, 1e-4); soft = w === Infinity ? Infinity : Math.max(w, t); }
    t += 1e-3; if (r.error) break;
  }
  return { error: r.error, out: r.serial.map(q => q.s).join(""), web: r.web(t), warnings: r.warnings.concat(r.notes || []), log, cw: c.warnings, radio: r.radio };
}
const by = (r, id) => r.web.log.find(e => e.id === id);

const LED = `#include <WiFi.h>
#include <WebServer.h>
const char* ssid = "Workshop";
const char* password = "12345678";
WebServer server(80);
bool on = false;
void handleRoot() {
  String html = "<html><body><h1>LED is ";
  html += on ? "ON" : "OFF";
  html += "</h1><a href=\\"/toggle\\">Toggle</a></body></html>";
  server.send(200, "text/html", html);
}
void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) { delay(100); Serial.print("."); }
  Serial.println();
  Serial.println(WiFi.localIP());
  server.on("/", handleRoot);
  server.on("/toggle", []() { on = !on; digitalWrite(2, on); server.sendHeader("Location", "/"); server.send(302, "text/plain", ""); });
  server.on("/set", HTTP_POST, []() { on = server.arg("led") == "1"; digitalWrite(2, on); server.send(200, "text/plain", String("led=") + server.arg("led") + " args=" + server.args()); });
  server.onNotFound([]() { server.send(404, "text/plain", "Not here: " + server.uri()); });
  server.begin();
}
void loop() { server.handleClient(); delay(2); }`;

test("WiFi joins the made-up network; WebServer answers by path, method and form fields", () => {
  const r = run(LED, "esp32", 3, [
    { t: 1, id: "a", method: "GET", url: "/" }, { t: 1.2, id: "b", method: "GET", url: "/toggle" }, { t: 1.4, id: "c", method: "GET", url: "/" },
    { t: 1.6, id: "d", method: "GET", url: "/nothing" }, { t: 1.8, id: "e", method: "POST", url: "/set", body: "led=0&x=a+b%21" }, { t: 2, id: "f", method: "GET", url: "/set?led=1" }]);
  assert.equal(r.errors, undefined, JSON.stringify(r.errors)); assert.equal(r.error, null);
  assert.match(r.out, /^\.+\r?\n192\.168\.1\.50/, `the dots while it joins, then the address: ${r.out}`);
  assert.ok(r.web.up && r.web.sta && r.web.listening && r.web.ip === "192.168.1.50" && r.web.ssid === "Workshop" && r.web.port === 80, JSON.stringify(r.web));
  assert.equal(by(r, "a").status, 200); assert.match(by(r, "a").body, /LED is OFF/); assert.match(by(r, "a").type, /html/);
  assert.equal(by(r, "b").status, 302); assert.equal(by(r, "b").location, "/");
  assert.match(by(r, "c").body, /LED is ON/);
  assert.equal(by(r, "d").status, 404); assert.equal(by(r, "d").body, "Not here: /nothing");
  assert.equal(by(r, "e").body, "led=0 args=2", "a POST's fields are the request's arguments");
  assert.equal(by(r, "f").status, 404, "a path kept for POST does not answer GET");
  assert.ok(by(r, "a").tr > 1 && by(r, "a").tr < 1.02, `answered within the loop's turn: ${by(r, "a").tr}`);
  const w = r.log.filter(q => q[1] === "w" && q[2] === "IO2").map(q => q[3]);
  assert.deepEqual(w, [1, 0], "the pin follows the page");
});

test("the board is its own access point with softAP; nothing answers before the server begins", () => {
  const r = run(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(8080);
void setup() { Serial.begin(115200); WiFi.softAP("Amp", "12345678"); Serial.println(WiFi.softAPIP()); delay(1000); server.on("/", []() { server.send(200, "text/plain", "hello"); }); server.begin(); }
void loop() { server.handleClient(); }`, "esp32", 2.5, [{ t: 0.5, id: "early", method: "GET", url: "/" }, { t: 2, id: "ok", method: "GET", url: "/" }]);
  assert.equal(r.error, null);
  assert.match(r.out, /^192\.168\.4\.1/);
  assert.ok(r.web.up && !r.web.sta && r.web.ap === "Amp" && r.web.ip === "192.168.4.1" && r.web.port === 8080, JSON.stringify(r.web));
  assert.equal(by(r, "early").status, 0); assert.ok(by(r, "early").error, "a request before the server listens says why it failed");
  assert.equal(by(r, "ok").body, "hello");
});

test("a request the sketch never takes up fails after 5 s with the reason", () => {
  const r = run(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
void setup() { WiFi.softAP("x"); server.on("/", []() { server.send(200, "text/plain", "hi"); }); server.begin(); }
void loop() { delay(100); }`, "esp32", 7, [{ t: 1, id: "a", method: "GET", url: "/" }]);
  const e = by(r, "a"); assert.ok(e, "the request is closed"); assert.equal(e.status, 0);
  assert.match(e.error, /handleClient/, e.error);
});

test("a page kept in a raw string (PROGMEM, send_P) arrives whole; the lines after it keep their numbers", () => {
  const code = `#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
const char PAGE[] PROGMEM = R"rawliteral(
<html><body style="x: 'y'">
<p>50 % "quoted" \\n stays</p> // not a comment
</body></html>
)rawliteral";
void setup() { WiFi.softAP("x"); server.on("/", []() { server.send_P(200, "text/html", PAGE); }); server.begin(); }
void loop() { server.handleClient(); }`;
  const r = run(code, "esp32", 1.5, [{ t: 1, id: "a", method: "GET", url: "/" }]);
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  assert.equal(by(r, "a").body, `\n<html><body style="x: 'y'">\n<p>50 % "quoted" \\n stays</p> // not a comment\n</body></html>\n`);
  const bad = K.compile(code.replace("void loop() { server.handleClient(); }", "void loop() { server.handleClient() }"), B.get("esp32"));
  assert.equal(bad.ok, false); assert.equal(bad.errors[0].line, 10, "the mistake's line is counted past the raw string");
  const open = K.compile(`const char P[] = R"x(abc";\nvoid setup() {}\nvoid loop() {}`, B.get("esp32"));
  assert.equal(open.ok, false); assert.match(open.errors[0].msg, /raw string is not closed/);
});

test("WiFiServer hands the request's text to a client; the reply is read when the client stops", () => {
  const r = run(`#include <WiFi.h>
WiFiServer server(80);
void setup() { Serial.begin(115200); pinMode(5, OUTPUT); WiFi.begin("n", "p"); while (WiFi.status() != WL_CONNECTED) delay(50); server.begin(); }
void loop() {
  WiFiClient client = server.available();
  if (client) {
    String line = "";
    while (client.connected()) {
      if (client.available()) {
        char c = client.read();
        if (c == '\\n') {
          if (line.length() == 0) {
            client.println("HTTP/1.1 200 OK");
            client.println("Content-type:text/html");
            client.println();
            client.print("Click <a href=\\"/H\\">here</a> to turn the LED on.<br>");
            client.println();
            break;
          } else { line = ""; }
        } else if (c != '\\r') { line += c; }
        if (line.endsWith("GET /H")) digitalWrite(5, HIGH);
        if (line.endsWith("GET /L")) digitalWrite(5, LOW);
      }
    }
    client.stop();
  }
}`, "esp32", 2.5, [{ t: 1, id: "a", method: "GET", url: "/" }, { t: 1.5, id: "b", method: "GET", url: "/H" }]);
  assert.equal(r.errors, undefined, JSON.stringify(r.errors)); assert.equal(r.error, null);
  assert.equal(by(r, "a").status, 200); assert.match(by(r, "a").type, /html/); assert.match(by(r, "a").body, /Click <a href="\/H">here<\/a>/);
  assert.deepEqual(r.log.filter(q => q[1] === "w" && q[2] === "IO5").map(q => q[3]), [1], "GET /H raised the pin");
  assert.ok(r.log.find(q => q[1] === "w" && q[2] === "IO5")[0] > 1.5, "at its request");
});

test("the ESP8266 has its own header names; an AVR board has no WiFi", () => {
  const r = run(`#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266mDNS.h>
ESP8266WebServer server(80);
void root() { server.send(200, "text/plain", "D1 says hello"); }
void setup() { WiFi.mode(WIFI_STA); WiFi.begin("n", "p"); while (WiFi.status() != WL_CONNECTED) delay(50); MDNS.begin("amp"); server.on("/", root); server.begin(); }
void loop() { server.handleClient(); MDNS.update(); }`, "d1mini", 2, [{ t: 1, id: "a", method: "GET", url: "/" }]);
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  assert.equal(by(r, "a").body, "D1 says hello"); assert.equal(r.web.mdns, "amp");
  const uno = K.compile(`#include <WiFi.h>\nvoid setup() {}\nvoid loop() {}`, B.get("uno"));
  assert.ok(!uno.ok || uno.warnings.length, "WiFi.h on an UNO is refused or told");
});

test("in a circuit: the first page is asked for by itself, a test script's steps ask for theirs, the radio takes current", () => {
  const b = B.get("esp32");
  const nl = code => ({ nodeCount: 4, elements: [
    { id: "V1", kind: "V", nodes: [1, 0], v: 3.3 }, { id: "RS", kind: "R", nodes: [1, 2], r: 0.1 },
    { id: "U1#iq", kind: "R", nodes: [2, 0], r: b.elec.vcc / b.elec.idle },
    { id: "U1", kind: "MCU", board: "esp32", code, nodes: [0, 2, 2, 0, 3], keys: ["IO2"], has: { reset: false, aux: [] } },
    { id: "R1", kind: "R", nodes: [3, 0], r: 1e4 }] });
  const r = E.transient(nl(LED), { tStop: 1.2 });
  assert.equal(r.mcu.U1.error, null);
  const w = r.mcu.U1.web; assert.ok(w && w.listening, "the report carries the server's state");
  assert.equal(w.log.length, 1); assert.equal(w.log[0].id, "auto"); assert.match(w.log[0].body, /LED is OFF/);
  // steps: toggle at 0.8 s, read at 1 s; no page by itself then
  const s = E.transient(nl(LED), { tStop: 1.4, events: [{ t: 0.8, list: [], http: [{ id: "U1", q: { id: "t1", method: "GET", url: "/toggle" } }] }, { t: 1, list: [], http: [{ id: "U1", q: { id: "t2", method: "GET", url: "/" } }] }] });
  const log = s.mcu.U1.web.log;
  assert.deepEqual(log.map(e => e.id), ["t1", "t2"]); assert.match(log[1].body, /LED is ON/);
  near(log[0].t, 0.8, 0.005, "asked at the step's time"); assert.ok(log[0].tr > log[0].t);
  const v = x => { let k = 1; while (k < s.t.length - 1 && s.t[k] < x) k++; return s.v ? s.v[3][k] : s.nodes[3][k]; };
  assert.ok(v(0.7) < 0.5 && v(1.3) > 2.5, "the pin in the circuit follows the page");
  // the radio: the same sketch without WiFi takes less
  const i = (res, x) => { let k = 1; while (k < res.t.length - 1 && res.t[k] < x) k++; return -res.currents.V1[k]; };
  const quiet = E.transient(nl("void setup() { pinMode(2, OUTPUT); }\nvoid loop() { delay(10); }"), { tStop: 0.6 });
  near(i(r, 1) - i(quiet, 0.5), 0.05, 0.01, "WiFi on adds the radio's 50 mA or so");
});

test("test scripts: open, post and expect page read; the page check finds the text with or without its tags", () => {
  const p = T.parse(`at 1 s: open /led/on\nat 2 s: post /name "n=amp&x=1" on A2\nby 3 s: expect page "LED is ON"\nat 3 s: expect page of A2 "Saved"\nat 4 s: open http://192.168.1.50/x?y=1`);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.steps.map(s => [s.kind, s.method || s.what, s.url || s.text, s.body || s.board || ""]), [["http", "GET", "/led/on", ""], ["http", "POST", "/name", "n=amp&x=1"], ["expect", "page", "LED is ON", ""], ["expect", "page", "Saved", "A2"], ["http", "GET", "/x?y=1", ""]]);
  assert.equal(p.steps[1].board, "A2");
  assert.ok(T.parse(`at 1 s: open led`).errors.length && T.parse(`at 1 s: open /a "x=1"`).errors.length && T.parse(`at 1 s: expect page ON`).errors.length && T.parse(`by 1 s: open /`).errors.length);
  const web = [{ t: 1, tr: 1.01, method: "GET", url: "/", status: 200, body: "<h1>LED is <b>OFF</b></h1>" }, { t: 2, tr: 2.01, method: "GET", url: "/on", status: 200, body: "<h1>LED is <b>ON</b></h1><script>var x = 'hidden';</script>" }, { t: 3, tr: 3.01, method: "GET", url: "/", status: 200, body: "<h1>LED is <b>OFF</b></h1>" }];
  const j = (line, tRun = 5) => T.judge(T.parse(line).steps, () => ({ web }), tRun)[0];
  assert.equal(j(`at 2.5 s: expect page "LED is ON"`).ok, true);
  assert.equal(j(`at 2.5 s: expect page "<b>ON</b>"`).ok, true, "the page's own text is found too");
  assert.equal(j(`at 2.5 s: expect page "hidden"`).ok, true);
  const late = j(`at 4 s: expect page "LED is ON"`); assert.equal(late.ok, false, "at: the last answer by then"); assert.match(late.got, /GET \/ answered 200: "LED is OFF"/);
  assert.equal(j(`by 4 s: expect page "LED is ON"`).ok, true, "by: any answer up to then");
  const early = j(`at 1.5 s: expect page "LED is ON"`); assert.equal(early.ok, false); assert.match(early.got, /only from 2\.01 s/);
  assert.match(T.judge(T.parse(`at 1 s: expect page "x"`).steps, () => ({ web: [] }), 5)[0].got, /open step/);
  assert.equal(T.plain("<p>a&amp;b <style>p{}</style>&lt;c&gt;</p>"), "a&b <c>");
});
