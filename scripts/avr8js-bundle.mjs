// Writes avr8js.js: the AVR emulator avr8js (https://github.com/wokwi/avr8js, MIT) as one plain script that sets
// the global AVR8js, for the page and for the simulation's worker (importScripts). The package's CommonJS files
// are put into one file as they are, each in a function of its own, with a require() among them.
//   node scripts/avr8js-bundle.mjs     (after npm install; the version is the one in package.json)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), PKG = join(ROOT, "node_modules/avr8js");
const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8")), licence = readFileSync(join(PKG, "LICENSE"), "utf8").trim();
const mods = new Map();
function take(id) {
  if (mods.has(id)) return;
  const src = readFileSync(join(PKG, "dist/cjs", id + ".js"), "utf8");
  mods.set(id, src);
  for (const m of src.matchAll(/require\("(\.[^"]+)"\)/g)) take(posix.normalize(posix.join(posix.dirname(id), m[1])));
}
take("index");
let out = `/* avr8js ${pkg.version}: an 8-bit AVR (ATmega328P, ATmega2560 …) emulator in JavaScript.\n   https://github.com/wokwi/avr8js. Made by scripts/avr8js-bundle.mjs from the npm package: do not edit.\n\n${licence.split("\n").map(l => "   " + l).join("\n").replace(/\*\//g, "* /")}\n*/\n`;
out += "(function (root) {\n\"use strict\";\nvar defs = {}, cache = {};\n";
out += "function dir(id) { var k = id.lastIndexOf(\"/\"); return k < 0 ? \"\" : id.slice(0, k); }\n";
out += "function norm(p) { var o = []; p.split(\"/\").forEach(function (s) { if (s === \"..\") o.pop(); else if (s && s !== \".\") o.push(s); }); return o.join(\"/\"); }\n";
out += "function load(id) { if (cache[id]) return cache[id].exports; var m = cache[id] = { exports: {} }; defs[id].call(m.exports, m, m.exports, function (p) { return load(norm(dir(id) + \"/\" + p)); }); return m.exports; }\n";
for (const [id, src] of mods) out += `defs[${JSON.stringify(id)}] = function (module, exports, require) {\n${src.replace(/^"use strict";\n/, "")}\n};\n`;
out += `var api = load("index");\napi.version = ${JSON.stringify(pkg.version)};\nroot.AVR8js = api;\n})(typeof self !== "undefined" ? self : globalThis);\n`;
writeFileSync(join(ROOT, "avr8js.js"), out);
console.log(`avr8js.js: avr8js ${pkg.version}, ${mods.size} files, ${(out.length / 1024).toFixed(0)} KB`);
