/**
 * The index behind Add part…'s KiCad candidates (kicad-online.js): every symbol of the official
 * KiCad symbol library (its name, its library and a short description) and the name of every
 * footprint of the official footprint library, at the commits they were read at. Names only: the
 * app downloads the one symbol file and the footprints a part needs from GitLab when it is added.
 *
 *   curl -L https://gitlab.com/kicad/libraries/kicad-symbols/-/archive/<sha>/kicad-symbols.tar.gz | tar xz
 *   curl -L https://gitlab.com/kicad/libraries/kicad-footprints/-/archive/<sha>/kicad-footprints.tar.gz | tar xz
 *   node scripts/kicad-index.mjs <symbols dir> <footprints dir> <symbols sha> <footprints sha>  → kicad-index.json
 *
 * Power symbols (#PWR, power flags) and graphic-only libraries are left out.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [symDir, fpDir, symSha, fpSha] = process.argv.slice(2);
if (!symDir || !fpDir || !/^[0-9a-f]{40}$/.test(symSha || "") || !/^[0-9a-f]{40}$/.test(fpSha || "")) { console.error("usage: node scripts/kicad-index.mjs <symbols dir> <footprints dir> <symbols sha> <footprints sha>"); process.exit(1); }
const SKIP = /^(power|Graphic|Mechanical|Connector_Generic_MountingPin|Simulation_SPICE)$/;
const prop = (text, key) => { const m = new RegExp(`\\(property\\s+"${key}"\\s+"((?:[^"\\\\]|\\\\.)*)"`).exec(text); return m ? m[1].replace(/\\"/g, '"') : ""; };
const libs = [], rows = [];
for (const d of readdirSync(symDir).sort()) {
  if (!d.endsWith(".kicad_symdir") || !statSync(join(symDir, d)).isDirectory()) continue;
  const lib = d.replace(/\.kicad_symdir$/, ""); if (SKIP.test(lib)) continue;
  const li = libs.push(lib) - 1;
  for (const f of readdirSync(join(symDir, d)).sort()) {
    if (!f.endsWith(".kicad_sym")) continue;
    const text = readFileSync(join(symDir, d, f), "utf8"), name = f.replace(/\.kicad_sym$/, "");
    if (/\(power\b/.test(text.slice(0, 600)) || /^#/.test(name)) continue;
    const desc = prop(text, "Description").replace(/[\t\n\r]+/g, " ").slice(0, 56);
    rows.push(`${name}\t${li}\t${desc}`);
  }
}
const fpLibs = [], fps = [];
for (const d of readdirSync(fpDir).sort()) {
  if (!d.endsWith(".pretty") || !statSync(join(fpDir, d)).isDirectory()) continue;
  const li = fpLibs.push(d.replace(/\.pretty$/, "")) - 1;
  for (const f of readdirSync(join(fpDir, d)).sort()) if (f.endsWith(".kicad_mod")) fps.push(`${li}\t${f.replace(/\.kicad_mod$/, "")}`);
}
const out = { source: "https://gitlab.com/kicad/libraries", symbols: { project: "kicad/libraries/kicad-symbols", commit: symSha, libs, names: rows.join("\n") }, footprints: { project: "kicad/libraries/kicad-footprints", commit: fpSha, libs: fpLibs, names: fps.join("\n") } };
writeFileSync("kicad-index.json", JSON.stringify(out));
console.log(`${rows.length} symbols in ${libs.length} libraries, ${fps.length} footprints in ${fpLibs.length} libraries`);
