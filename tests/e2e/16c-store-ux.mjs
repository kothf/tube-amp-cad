// The store as people meet it on a bad day: the connection lost, signed out in the middle of a
// change, two computers on one project, a broken address, the keyboard alone, a phone, Russian.
// On the real store (server/share) with Cloudflare Access played, in a browser context of its own.
import { createServer } from "node:http";
import { createSign, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { U, browser, check, errors } from "./harness.mjs";

{
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const certs = createServer((req, res) => res.end(JSON.stringify({ keys: [Object.assign(publicKey.export({ format: "jwk" }), { kid: "k" })] })));
  await new Promise(r => certs.listen(0, r));
  const dir = mkdtempSync(join(tmpdir(), "store-ux-")), origin = new URL(U("")).origin;
  Object.assign(process.env, { DATA: join(dir, "data"), REVS: join(dir, "revs"), ORIGINS: origin, ACCESS_CERTS: `http://127.0.0.1:${certs.address().port}/`, ACCESS_ISS: "https://t.cloudflareaccess.com" });
  // a copy of the module of its own: part 16 may have started one with its own folders
  const store = await (await import("../../server/share/server.mjs?ux")).start({ port: 0, log: () => {} });
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b64({ alg: "RS256", kid: "k" }), p = b64({ iss: "https://t.cloudflareaccess.com", email: "owner@example.com", exp: Date.now() / 1000 + 3600 });
  const token = h + "." + p + "." + createSign("RSA-SHA256").update(h + "." + p).sign(privateKey).toString("base64url");
  const root = `http://127.0.0.1:${store.address().port}`;
  const api = async (path, method = "GET", body) => (await fetch(root + "/api/rev" + path, { method, headers: { origin, "cf-access-jwt-assertion": token }, body: body && JSON.stringify(body) })).json();

  let down = false, signedIn = true;
  const context = async (opts = {}, lang = "en") => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
    await c.addInitScript(l => { if (!localStorage.getItem("tubecad_lang")) localStorage.setItem("tubecad_lang", l); }, lang);
    await c.route(/\/api\/rev\//, async route => {
      if (down) return route.abort();
      const req = route.request(), u = new URL(req.url());
      if (u.pathname === "/api/rev/login") signedIn = true;
      const r = await route.fetch({ url: root + u.pathname + u.search, headers: Object.assign({}, req.headers(), signedIn ? { "cf-access-jwt-assertion": token } : {}) });
      return route.fulfill({ response: r });
    });
    return c;
  };
  const go = async (c, page) => { const q = await c.newPage(); q.on("pageerror", e => errors.push(`store-ux: ${e.message}`)); await q.goto(U(page)); return q; };
  const design = JSON.parse(readFileSync(new URL("../../examples/08-555-astable.json", import.meta.url)));
  const EVIL = '<img src=x onerror="window.__x=1">';
  const amp = (await api("/projects", "POST", { name: "Усилитель 6П14П" })).id, evil = (await api("/projects", "POST", { name: EVIL, notes: EVIL })).id;
  await api(`/projects/${amp}/revs`, "POST", { message: "one", design });
  await api(`/projects/${amp}/revs`, "POST", { message: "two", design: { ...design, x: 1 } });
  await api(`/projects/${evil}/revs`, "POST", { message: EVIL, design });
  await api(`/projects/${evil}`, "PATCH", { tags: EVIL });
  await api(`/projects/${evil}/revs/1`, "PATCH", { milestone: EVIL });

  // ---- the project manager ----
  const c = await context(), m = await go(c, "projects.html"), row = `tr.proj[data-p="${amp}"]`;
  const said = () => m.textContent("#say"), focus = () => m.evaluate(() => { const e = document.activeElement; return e.id || e.dataset.act || e.className || e.tagName; });
  await m.waitForSelector(row);
  await m.focus(row + " .open-proj"); await m.keyboard.press("Enter");
  await m.waitForSelector("tr.revs tr[data-n]");
  check(await focus() === "open-proj" && await m.getAttribute(row + " .open-proj", "aria-expanded") === "true", "manager: a project opens with the keyboard, and the keyboard stays on it");
  await m.click(`tr.proj[data-p="${evil}"] .open-proj`);
  await m.waitForFunction(() => document.querySelectorAll("tr.revs").length === 2);
  check(await m.evaluate(() => window.__x === undefined && !document.querySelector('img[src="x"]')), "manager: HTML in names, notes, tags, messages and milestones is only text");

  await m.click(row + " [data-act=rename]");
  const name = m.locator('#ask [data-i="0"]'), notes = m.locator('#ask [data-i="1"]'), err = () => m.textContent("#ask-err");
  await name.fill(" "); await notes.fill("typed notes"); await m.click("#ask-ok");
  check(/needs a name/.test(await err()) && await notes.inputValue() === "typed notes", "manager: an empty name is refused in the dialog, and the rest stays");
  down = true; await name.fill("Amp 2"); await m.click("#ask-ok");
  await m.waitForFunction(() => /cannot be reached/.test(document.getElementById("ask-err").textContent));
  check(await name.inputValue() === "Amp 2", "manager: with the connection lost the dialog says so and keeps what was typed");
  down = false; signedIn = false; await m.click("#ask-ok");
  await m.waitForSelector("#ask-signin:not([hidden])");
  const popup = c.waitForEvent("page"); await m.click("#ask-signin"); await (await popup).waitForEvent("close", { timeout: 10000 }).catch(() => {});
  await m.waitForFunction(() => document.activeElement.id === "ask-ok");
  let inside = true; for (let i = 0; i < 7; i++) { await m.keyboard.press("Tab"); inside = inside && await m.evaluate(() => !!document.activeElement.closest("#ask")); }
  check(inside, "manager: Tab stays inside the dialog");
  await m.click("#ask-ok"); await m.waitForSelector("#ask", { state: "hidden" });
  await m.waitForFunction(() => /Amp 2/.test(document.getElementById("projects").textContent));
  check((await api("/projects/" + amp)).notes === "typed notes" && await focus() === "rename", "manager: signed out in the middle, Sign in from the dialog, then Save works, and the keyboard is back on Edit…");

  await m.click(row + " [data-act=del-project]"); await m.focus("#ask-cancel"); await m.keyboard.press("Enter");
  await m.waitForSelector("#ask", { state: "hidden" });
  check((await api("/projects")).length === 2, "manager: Enter on Cancel cancels, nothing is deleted");
  await m.click(row + " [data-act=del-project]"); await m.click("#ask-ok");
  await m.waitForSelector("#say-act:not([hidden])");
  const moved = await said(); await m.click("#say-act");
  await m.waitForFunction(() => /^Restored Amp 2/.test(document.getElementById("say").textContent));
  check(/^Moved Amp 2 to the trash/.test(moved) && (await api("/projects")).length === 2, "manager: Delete says what it did, and Undo brings the project back");

  down = true; await m.selectOption(row + " select", "done");
  await m.waitForFunction(() => document.getElementById("say").className === "bad");
  check(await m.inputValue(row + " select") === "", "manager: a status that was not saved goes back to what it was");
  await m.click("#refresh"); await m.waitForSelector("#say-act:not([hidden])");
  check(/lists below are as they were/.test(await said()) && await m.locator("tr.proj").count() === 2, "manager: Refresh with the connection lost keeps the lists and says how old they are");
  down = false; await m.click("#say-act"); await m.waitForSelector("#msg-card", { state: "hidden" });
  check(true, "manager: Try again reads them");

  // ---- the Revisions dialog: two computers on one project ----
  const cad = await go(c, `circuit_sandbox.html#rev=${amp}.2`), info = () => cad.textContent("#rev-info");
  await cad.waitForFunction(() => window.TubeCAD && /^r2/.test(document.getElementById("rev-at").textContent), null, { timeout: 30000 });
  const setR = r => cad.evaluate(v => { TubeCAD.state.comps.find(x => x.type === "resistor").params.r = v; TubeCAD.commit(); }, r);
  await cad.evaluate(() => TubeCAD.revisions().open()); await cad.waitForSelector("#rev-list .rev-item");
  await api(`/projects/${amp}/revs`, "POST", { message: "from the laptop", design: { ...design, x: 2 } });
  await setR(1234); await cad.click("#rev-save");
  await cad.waitForFunction(() => /^Saved r4/.test(document.getElementById("rev-info").textContent));
  check(/made from r2\. Meanwhile r3 was saved/.test(await info()) && (await api("/projects/" + amp)).revs[3].parent === 2, "revisions: one saved meanwhile on another computer is told of, and the new one says which it was made from");
  await cad.click("#rev-save"); await cad.waitForFunction(() => /same as r4/.test(document.getElementById("rev-info").textContent));
  check((await api("/projects/" + amp)).revs.length === 4, "revisions: saving an unchanged sheet makes no revision");
  writeFileSync(join(dir, "revs", amp, "1.json.gz"), "damaged");
  const parts = await cad.evaluate(() => TubeCAD.state.comps.length);
  await cad.click("#rev-list [data-n='1']"); await cad.click("#rev-preview [data-act=open]");
  await cad.waitForFunction(() => /r1 cannot be read/.test(document.getElementById("rev-info").textContent));
  check(await cad.evaluate(() => TubeCAD.state.comps.length) === parts, "revisions: a damaged one says so and leaves the sheet alone");
  await cad.close();
  const lost = await go(c, `circuit_sandbox.html#rev=${amp}.99`);
  await lost.waitForFunction(() => /no such revision/.test(document.getElementById("rev-info").textContent), null, { timeout: 30000 });
  check(/Could not open the revision/.test(await lost.textContent("#status-sim")), "revisions: an address of a revision that is not there says so");
  await c.close();

  // ---- a phone, and Russian ----
  const phone = await context({ viewport: { width: 375, height: 720 } }, "ru");
  const f = await go(phone, "projects.html"); await f.waitForSelector("tr.proj"); await f.click(".open-proj >> nth=0"); await f.waitForSelector("tr.revs tr[data-n]");
  const fits = await f.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, out: [...document.querySelectorAll("button, a.btn, select, input")].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length, low: [...document.querySelectorAll("td.act .btn")].filter(e => e.getBoundingClientRect().height < 24).length }));
  check(!fits.wide && !fits.out && !fits.low, `manager on a phone: nothing past the edge, buttons high enough to touch (${JSON.stringify(fits)})`);
  // texts still in English, but for names, the keys' caps and what the user wrote
  const english = (q, sel) => q.evaluate(s => {
    const out = new Set(), en = t => /[a-z]{3,}/i.test(t) && !/[а-я]/i.test(t) && !/^(TUBE AMP CAD|aerocat\.tech|\.json|Ctrl\+Alt\+S)$|<img/.test(t.trim()), w = document.createTreeWalker(document.querySelector(s), 4);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const e = n.parentElement; if (!e.closest("[data-i18n-skip], script, style, #rev-pair") && (e.offsetParent || e.tagName === "OPTION") && en(n.nodeValue)) out.add(n.nodeValue.trim()); }
    document.querySelectorAll(s + " [title], " + s + " [placeholder], " + s + " [aria-label]").forEach(e => ["title", "placeholder", "aria-label"].forEach(k => { const t = e.getAttribute(k); if (t && en(t)) out.add(t); }));
    return [...out];
  }, sel);
  let left = await english(f, "body");
  await f.click(".open-proj >> nth=0"); await f.click("[data-act=del-project] >> nth=0"); left = left.concat(await english(f, "#ask")); await f.click("#ask-cancel");
  check(left.length === 0, `manager in Russian: no English left${left.length ? ": " + left.slice(0, 5).join(" | ") : ""}`);
  const g = await go(phone, "circuit_sandbox.html"); await g.waitForFunction(() => window.TubeCAD);
  await g.evaluate(() => TubeCAD.revisions().open()); await g.waitForSelector("#rev-list .rev-item");
  await g.locator("#rev-close").scrollIntoViewIfNeeded();
  const box = await g.evaluate(() => { const r = document.getElementById("rev-close").getBoundingClientRect(), b = document.querySelector("#rev-modal .modal-box").getBoundingClientRect(); return r.bottom <= innerHeight && b.top >= 0 && b.bottom <= innerHeight; });
  check(box, "revisions on a phone: the dialog scrolls, down to Close");
  await g.waitForTimeout(300); left = await english(g, "#rev-modal");
  check(left.length === 0, `revisions in Russian: no English left${left.length ? ": " + left.slice(0, 5).join(" | ") : ""}`);
  await phone.close();

  store.close(); certs.close(); rmSync(dir, { recursive: true, force: true });
}
