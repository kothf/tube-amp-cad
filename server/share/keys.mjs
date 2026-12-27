/* Fetches Cloudflare's public sign-in keys into a file for the store, which has no way out to the
   internet itself (docker-compose.yml, `keys`). Runs in a container of its own that nobody can call:
   it opens no port and shares only that file with the store, which can read it but not write it. The
   last good copy stays when Cloudflare cannot be reached; the store stops trusting it after a day. */
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export async function fetchKeys(url, file, { fetchImpl = fetch } = {}) {
  const r = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Cloudflare answered ${r.status}`);
  const text = await r.text();
  if (text.length > 100_000) throw new Error("the answer is too long");
  const keys = JSON.parse(text)?.keys;
  if (!Array.isArray(keys) || !keys.some(k => k?.kid && k.kty === "RSA")) throw new Error("there are no keys in the answer");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file + ".new", JSON.stringify({ keys }));
  await rename(file + ".new", file);                       // the store never sees half a file
  return keys.length;
}

if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].split("/").pop())) {
  const team = String(process.env.ACCESS_TEAM || ""), file = process.env.ACCESS_KEYS_FILE || "/keys/certs.json";
  if (!/^[A-Za-z0-9-]+$/.test(team)) { console.error("ACCESS_TEAM is not a team's name"); process.exit(1); }
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
  let was = "";
  const say = t => { if (t !== was) console.log(new Date().toISOString(), was = t); };   // only what changed
  for (;;) {
    let wait = 30 * 60e3;
    try { say(`${await fetchKeys(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`, file)} sign-in keys in ${file}`); }
    catch (e) { say("error: could not fetch the sign-in keys: " + e.message); wait = 60e3; }
    await new Promise(r => setTimeout(r, wait));
  }
}
