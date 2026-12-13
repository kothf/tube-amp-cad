/* node tests/help/run.mjs [scene …]: runs the scenes (all, or the named ones) in English and Russian
   (HELP_LANG=en or HELP_LANG=ru for one), then writes help/media.js. */
import { SCENES } from "./scenes.mjs";
import { saveManifest, closeBrowser, stopServer } from "./media.mjs";
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const langs = process.env.HELP_LANG === "en" || process.env.HELP_LANG === "ru" ? [process.env.HELP_LANG] : ["en", "ru"];
let bad = 0;
for (const n of names) {
  if (!SCENES[n]) { console.log(`no scene ${n}`); bad++; continue; }
  for (const l of langs) {
    console.log(`${n} (${l})`);
    try { await SCENES[n](l); } catch (e) { bad++; console.log(`  FAILED ${n} ${l}: ${e.stack || e.message}`); }
    saveManifest();
  }
}
await closeBrowser(); stopServer();
process.exit(bad ? 1 : 0);
