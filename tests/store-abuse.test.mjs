/**
 * The store (server/share) under abuse, after the tests of MöbiusCAD's cloud vault: tokens that are not
 * the owner's, addresses that are no address, writers at the same moment, a full store, a crash in the
 * middle of a write, Cloudflare not answering.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { createSign, generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { accessCheck } from "../server/share/access.mjs";
import { fetchKeys } from "../server/share/keys.mjs";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
let certsUp = true, certsAsked = 0;
const certs = createServer((req, res) => { certsAsked++; if (!certsUp) { res.writeHead(502); res.end("bad gateway"); return; } res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ keys: [Object.assign(publicKey.export({ format: "jwk" }), { kid: "k1", alg: "RS256" })] })); });
await new Promise(r => certs.listen(0, "127.0.0.1", r));
const ISS = "https://team.cloudflareaccess.com", AUD = "aud-tag", ORIGIN = "https://aerocat.tech", MB = 1024 * 1024;
const CERTS = `http://127.0.0.1:${certs.address().port}/certs`;
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims = {}, head = {}, key = privateKey) {
  const h = b64({ alg: "RS256", kid: "k1", ...head }), p = b64({ iss: ISS, aud: [AUD], email: "owner@example.com", exp: Date.now() / 1000 + 600, sub: "u1", ...claims });
  return h + "." + p + "." + createSign("RSA-SHA256").update(h + "." + p).sign(key).toString("base64url");
}
const dir = mkdtempSync(join(tmpdir(), "abuse-")), revs = join(dir, "revs");
Object.assign(process.env, { DATA: join(dir, "data"), REVS: revs, MAX_TOTAL: String(3 * MB), MAX_REVISIONS: String(2 * MB), ACCESS_CERTS: CERTS, ACCESS_ISS: ISS, ACCESS_AUD: AUD, ACCESS_EMAILS: "owner@example.com" });
const { start } = await import("../server/share/server.mjs");
const logged = [];
let server = await start({ port: 0, log: t => logged.push(t) });
const root = () => `http://127.0.0.1:${server.address().port}`;
const stop = () => new Promise(r => { server.close(r); server.closeAllConnections(); });
after(async () => { await stop(); certs.close(); certs.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

const api = async (path, method = "GET", body, headers = {}) => {
  const r = await fetch(root() + "/api/rev" + path, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), headers: { "cf-access-jwt-assertion": token(), ...(method === "GET" ? {} : { origin: ORIGIN }), ...headers } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ }
  return { status: r.status, body: j, headers: r.headers };
};
const health = async () => (await fetch(root() + "/api/share/health")).json();
const design = (x = {}) => ({ app: "TubeAmpCAD", version: 2, comps: [], wires: [], ...x });
const noise = n => Array.from({ length: Math.ceil(n / 11) }, () => Math.random().toString(36).slice(2, 13).padEnd(11, "0")).join("");
const project = async name => (await api("/projects", "POST", { name })).body.id;
const packed = x => deflateRawSync(JSON.stringify({ s: 1, c: [], w: [], x })).toString("base64url");
// a request line as it is, which fetch would tidy up first
const raw = line => new Promise((res, rej) => { const s = connect(server.address().port, "127.0.0.1", () => s.write(`${line} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)); let t = ""; s.on("data", d => { t += d; }); s.on("end", () => res(+t.split(" ")[1] || 0)); s.on("error", rej); s.setTimeout(3000, () => { s.destroy(); res(0); }); });

test("tokens: the algorithm, the key, both ends of its time, and a person are all checked", async () => {
  const now = Date.now() / 1000, bad = {
    "alg none": token({}, { alg: "none" }), "HS256": token({}, { alg: "HS256" }), "unknown key": token({}, { kid: "k9" }), "no signature": token().replace(/\.[^.]*$/, "."),
    "no end": token({ exp: undefined }), "end as text": token({ exp: String(now + 600) }), "not yet": token({ nbf: now + 600 }), "service token": token({ email: undefined, common_name: "robot" }), "changed after signing": (t => { const [h, , s] = t.split("."); return [h, b64({ iss: ISS, aud: [AUD], email: "owner@example.com", exp: now + 1e6 }), s].join("."); })(token()),
    "claims are null": b64({ alg: "RS256", kid: "k1" }) + "." + b64(null) + ".AA", "head is null": b64(null) + "." + b64({}) + ".AA",
  };
  for (const [why, t] of Object.entries(bad)) assert.equal((await api("/me", "GET", undefined, { "cf-access-jwt-assertion": t })).status, 401, why);
  assert.equal((await api("/me")).status, 200);
});

test("without a list of e-mails a token must still name a person", async () => {
  const check = accessCheck({ ACCESS_CERTS: CERTS, ACCESS_ISS: ISS });
  const who = t => check.who({ headers: { "cf-access-jwt-assertion": t } });
  assert.equal((await who(token())).email, "owner@example.com");
  await assert.rejects(who(token({ email: undefined, common_name: "robot" })), /person|e-mail/);
});

test("Cloudflare's keys not answering: the ones read before still do, and with none the answer is not \"sign in\"", async () => {
  let t = Date.now();
  const check = accessCheck({ ACCESS_CERTS: CERTS, ACCESS_ISS: ISS }, { now: () => t }), who = () => check.who({ headers: { "cf-access-jwt-assertion": token({ exp: t / 1000 + 600 }) } });
  await who();
  certsUp = false; t += 2 * 3600e3;
  try {
    assert.equal((await who()).email, "owner@example.com", "an hour later, keys unreachable");
    const cold = accessCheck({ ACCESS_CERTS: CERTS, ACCESS_ISS: ISS });
    await assert.rejects(cold.who({ headers: { "cf-access-jwt-assertion": token() } }), e => e.unavailable === true);
  } finally { certsUp = true; }
});

test("Cloudflare's keys from a file: read without the internet, not trusted after a day, never replaced by a bad answer", async () => {
  const file = join(dir, "keys", "certs.json");
  const mk = (env = {}) => accessCheck({ ACCESS_TEAM: "team", ACCESS_KEYS_FILE: file, ...env }, { fetchImpl: () => { throw new Error("the store must not go out"); } });
  const who = c => c.who({ headers: { "cf-access-jwt-assertion": token() } });
  await assert.rejects(who(mk()), e => e.unavailable === true, "no file yet");
  assert.equal(await fetchKeys(CERTS, file), 1);
  const check = mk();
  assert.equal((await who(check)).email, "owner@example.com");
  await assert.rejects(check.who({ headers: { "cf-access-jwt-assertion": token({}, { kid: "k9" }) } }), /unknown key/);
  const before = readFileSync(file, "utf8"), answer = (body, status = 200) => ({ fetchImpl: async () => new Response(body, { status }) });
  for (const a of [answer("bad gateway", 502), answer("<html>"), answer("null"), answer('{"keys":[]}'), answer('{"keys":[null]}'), answer(" ".repeat(100_001))]) await assert.rejects(fetchKeys(CERTS, file, a));
  assert.equal(readFileSync(file, "utf8"), before);
  const old = Date.now() / 1000 - 90_000; utimesSync(file, old, old);
  await assert.rejects(who(mk()), e => e.unavailable === true, "a day old");
});

test("addresses that are no address are refused, and the store lives on", async () => {
  for (const u of ["//[/../api/share/x", "//", "///", "http://[", "//a:99999/api/share/x", "/api/rev/%", "/api/rev/projects/%E0%A4%A", "/api/share/%00", "/api/share/..%2f..%2fetc%2fpasswd", "*", "/api/rev/../../etc/passwd"]) {
    const s = await raw("GET " + u);
    assert.ok(s >= 400 && s < 500, `${u} → ${s}`);
  }
  assert.equal((await health()).ok, true);
});

test("bodies that are no object are the sender's fault (400), never a server error", async () => {
  const id = await project("Bodies");
  await api(`/projects/${id}/revs`, "POST", { design: design() });
  for (const b of ["null", "[]", "3", '"x"', "{", "true"]) for (const [m, p] of [["POST", "/projects"], ["PATCH", `/projects/${id}`], ["POST", `/projects/${id}/revs`], ["PATCH", `/projects/${id}/revs/1`], ["POST", `/projects/${id}/revs/1/files`], ["POST", "/import"]]) {
    assert.equal((await api(p, m, b)).status, 400, `${m} ${p} ${b}`);
  }
  for (const d of [null, 1, [], design({ comps: {} }), { ...design(), app: "Other" }]) assert.equal((await api(`/projects/${id}/revs`, "POST", { design: d })).status, 400);
  assert.equal((await api("/import", "POST", { app: "TubeAmpCAD-project", project: { name: "x", revs: [null] } })).status, 400);
  await api(`/projects/${id}`, "DELETE"); await api(`/projects/${id}?purge=1`, "DELETE");
});

test("a design that unpacks to far more than its size is refused", async () => {
  const bomb = deflateRawSync(Buffer.alloc(60 * MB, 32)).toString("base64url");
  assert.ok(bomb.length < 96 * 1024);
  const r = await fetch(root() + "/api/share", { method: "POST", body: bomb, headers: { origin: ORIGIN } });
  assert.equal(r.status, 400);
});

test("a wrong origin or none changes nothing; \"null\" (a sandboxed page) neither", async () => {
  for (const o of ["https://evil.example", "null", "https://aerocat.tech.evil.example", "http://aerocat.tech", ""]) assert.equal((await api("/projects", "POST", { name: "x" }, { origin: o })).status, 403, o);
  const r = await fetch(root() + "/api/rev/me", { headers: { "cf-access-jwt-assertion": token(), origin: "https://evil.example" } });
  assert.equal(r.headers.get("access-control-allow-origin"), null, "no other site may read it");
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("the same design shared by ten at once is counted once", async () => {
  const before = await health(), t = packed(noise(3000));
  const all = await Promise.all(Array.from({ length: 10 }, () => fetch(root() + "/api/share", { method: "POST", body: t, headers: { origin: ORIGIN } }).then(r => r.json())));
  assert.equal(new Set(all.map(x => x.id)).size, 1);
  const h = await health();
  assert.deepEqual([h.designs - before.designs, h.bytes - before.bytes], [1, t.length]);
});

test("ten revisions saved at once get ten numbers, and all are there", async () => {
  const id = await project("Ten");
  const r = await Promise.all(Array.from({ length: 10 }, (_, i) => api(`/projects/${id}/revs`, "POST", { message: "m" + i, design: design({ i }) })));
  assert.deepEqual(r.map(x => x.body.n).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const x of r) assert.equal((await api(`/projects/${id}/revs/${x.body.n}`)).body.i, +r.find(y => y.body.n === x.body.n).body.message.slice(1));
});

test("deleting several revisions for good at once deletes those and no other", async () => {
  const id = (await api("/projects")).body.find(p => p.name === "Ten").id;
  await Promise.all([1, 2, 3].map(n => api(`/projects/${id}/revs/${n}?purge=1`, "DELETE")));
  assert.deepEqual((await api(`/projects/${id}`)).body.revs.map(r => r.n), [4, 5, 6, 7, 8, 9, 10]);
  for (const n of [4, 5, 6, 7, 8, 9, 10]) assert.equal((await api(`/projects/${id}/revs/${n}`)).status, 200, "r" + n);
  // twice the same one out of the trash
  await api(`/projects/${id}/revs/4`, "DELETE");
  const two = await Promise.all([0, 1].map(() => api(`/projects/${id}/revs/4?purge=1`, "DELETE")));
  assert.ok(two.every(r => r.status === 200 || r.status === 404), two.map(r => r.status).join());
  assert.deepEqual((await api(`/projects/${id}`)).body.revs.map(r => r.n), [5, 6, 7, 8, 9, 10]);
});

test("release files sent at once are all kept", async () => {
  const id = (await api("/projects")).body.find(p => p.name === "Ten").id;
  await Promise.all(["a.zip", "b.pdf", "c.csv", "d.txt"].map(name => api(`/projects/${id}/revs/5/files`, "POST", { name, type: "text/plain", data: "eA==" })));
  assert.deepEqual((await api(`/projects/${id}/revs/5/files`)).body.map(f => f.name).sort(), ["a.zip", "b.pdf", "c.csv", "d.txt"]);
  await Promise.all(["a.zip", "b.pdf"].map(name => api(`/projects/${id}/revs/5/files/${name}`, "DELETE")));
  assert.deepEqual((await api(`/projects/${id}/revs/5/files`)).body.map(f => f.name).sort(), ["c.csv", "d.txt"]);
});

test("saving into a project while it goes to the trash leaves no revision out of sight", async () => {
  const id = await project("Going");
  const [, s] = await Promise.all([api(`/projects/${id}`, "DELETE"), api(`/projects/${id}/revs`, "POST", { design: design({ late: 1 }) })]);
  assert.ok(s.status === 201 || s.status === 404, String(s.status));
  if (s.status === 404) { await api(`/projects/${id}/restore`, "POST"); assert.equal((await api(`/projects/${id}`)).body.revs.length, 0); }
  await api(`/projects/${id}`, "DELETE"); await api(`/projects/${id}?purge=1`, "DELETE");
});

test("an imported project counts with its pictures and files: past the limit it is refused whole", async () => {
  const before = (await api("/me")).body, file = Buffer.from(noise(1.5 * MB)).toString("base64");
  const b = { app: "TubeAmpCAD-project", project: { name: "Big", revs: [{ n: 1, design: design(), files: [{ name: "a.zip", type: "application/zip", data: file }, { name: "b.zip", type: "application/zip", data: file }] }] } };
  const r = await api("/import", "POST", b);
  assert.equal(r.status, 507);
  assert.match(r.body.error, /full/);
  const me = (await api("/me")).body;
  assert.deepEqual([me.revisions.bytes, me.revisions.projects], [before.revisions.bytes, before.revisions.projects]);
});

test("a full store says so with 507, keeps what it has, and still lets the trash be emptied", async () => {
  const id = await project("Full");
  let last; for (let i = 0; i < 12; i++) { last = await api(`/projects/${id}/revs`, "POST", { design: design({ n: noise(300e3) }) }); if (last.status !== 201) break; }
  assert.equal(last.status, 507);
  const kept = (await api(`/projects/${id}`)).body.revs.map(r => r.n);
  for (const n of kept) assert.equal((await api(`/projects/${id}/revs/${n}`)).status, 200);
  assert.equal((await api(`/projects/${id}`, "DELETE")).status, 200);
  assert.equal((await api(`/projects/${id}?purge=1`, "DELETE")).status, 200);
  assert.ok((await api("/me")).body.revisions.bytes < MB);
});

test("a name in Russian comes back in the downloaded file's name", async () => {
  const id = await project("Усилитель 6П14П");
  const h = (await api(`/projects/${id}/export`)).headers.get("content-disposition");
  assert.match(h, /filename="[\x20-\x7e]+"/);
  assert.equal(decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(h)[1]), "Усилитель_6П14П-revisions.json");
});

test("a sender who hangs up half way leaves nothing behind", async () => {
  const id = (await api("/projects")).body.find(p => p.name === "Ten").id, n = (await api(`/projects/${id}`)).body.count;
  await new Promise(res => { const q = request(root() + `/api/rev/projects/${id}/revs`, { method: "POST", headers: { origin: ORIGIN, "cf-access-jwt-assertion": token(), "content-length": 1e5 } }); q.on("error", () => res()); q.write('{"design":'); setTimeout(() => q.destroy(new Error("cut")), 50); });
  await new Promise(r => setTimeout(r, 100));
  assert.equal((await api(`/projects/${id}`)).body.count, n);
  assert.equal((await health()).ok, true);
});

test("after a crash in the middle of a write: half files are cleared, a damaged project is named and left alone", async () => {
  const id = (await api("/projects")).body.find(p => p.name === "Ten").id, was = (await api(`/projects/${id}`)).body;
  await stop();
  writeFileSync(join(revs, id, "11.json.gz.tmp1701abcd23"), noise(5000));
  mkdirSync(join(revs, "BBBBBBBBBB")); writeFileSync(join(revs, "BBBBBBBBBB", "project.json"), '{"id":"BBBB'); writeFileSync(join(revs, "BBBBBBBBBB", "1.json.gz"), "x");
  logged.length = 0;
  server = await start({ port: 0, log: t => logged.push(t) });
  const now = (await api(`/projects/${id}`)).body;
  assert.deepEqual([now.bytes, now.revs], [was.bytes, was.revs]);
  assert.ok(!readdirSync(join(revs, id)).some(f => /\.tmp/.test(f)), "the half file is gone");
  assert.ok(logged.some(t => /BBBBBBBBBB/.test(t) && /cannot be read/.test(t)), "the log names it");
  assert.equal(readFileSync(join(revs, "BBBBBBBBBB", "1.json.gz"), "utf8"), "x", "nothing of it is deleted");
  assert.equal((await api("/projects")).body.some(p => p.id === "BBBBBBBBBB"), false);
});

test("a damaged revision says so, and the rest of its project still opens, downloads and takes new revisions", async () => {
  const id = await project("Damaged");
  for (let i = 1; i <= 3; i++) await api(`/projects/${id}/revs`, "POST", { design: design({ i }) });
  writeFileSync(join(revs, id, "2.json.gz"), "not a gzip file");
  const r = await api(`/projects/${id}/revs/2`);
  assert.equal(r.status, 500); assert.match(r.body.error, /r2 cannot be read/);
  const x = await api(`/projects/${id}/export`);
  assert.deepEqual([x.status, x.body.project.revs.map(q => q.n), x.body.project.missing], [200, [1, 3], [2]]);
  assert.equal((await api(`/projects/${id}/revs`, "POST", { design: design({ i: 4 }) })).body.n, 4);
  assert.equal(readFileSync(join(revs, id, "2.json.gz"), "utf8"), "not a gzip file", "nothing is deleted");
});
