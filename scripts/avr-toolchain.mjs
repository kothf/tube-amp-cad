// Builds avr/: what the Code tab's Build needs to compile a sketch for an AVR board in the browser.
//
//   avr/tools/      avr-gcc's compiler proper, assembler, linker and objcopy as WebAssembly (GPL, taken unchanged
//                   from the npm package @horang-corp/avr-gcc-wasm, pinned below by checksum)
//   avr/headers.pack   the C library's, the compiler's, the Arduino core's and the bundled libraries' headers
//   avr/avr5.pack, avr6.pack, avr25.pack   the C library, libgcc, start-up code and the linker script of a chip family
//   avr/<target>.pack  the Arduino core and the bundled libraries, compiled for one board
//   avr/manifest.json  the targets (flags, sizes, bootloader), the libraries and their headers
//
// Run by hand when the core or a bundled library changes (the result is committed):
//   apt-get install gcc-avr avr-libc binutils-avr        (avr-gcc 7.3.0, the version the Arduino IDE ships)
//   node scripts/avr-toolchain.mjs
// It downloads the Arduino AVR core and the libraries from downloads.arduino.cc, and ATTinyCore (the ATtiny85's
// core, with its own Wire, SPI, Servo and serial port) from its author's site, and checks their SHA-256.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, existsSync, copyFileSync } from "node:fs";
import { join, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), OUT = join(ROOT, "avr"), TMP = process.env.AVR_TMP || "/tmp/avr-toolchain";
const CORE = { version: "1.8.7", url: "https://downloads.arduino.cc/cores/staging/avr-1.8.7.tar.bz2", sha: "6ae7000b1b6c004c4a208d6d924a8046b417580e4a10cfd3f88930b6660a51db" };
const TINY = { version: "1.5.2", url: "https://SpenceKonde.github.io/ATTinyCore/ATTinyCore-1.5.2.tar.bz2", sha: "35bb47dc378daea53524eca3fa3838a350a6cf3dde0f12f0117ce636a11f8eb3" };
const TOOLS = { pkg: "@horang-corp/avr-gcc-wasm", version: "0.2.0", url: "https://registry.npmjs.org/@horang-corp/avr-gcc-wasm/-/avr-gcc-wasm-0.2.0.tgz" };
// libraries outside the core, from the Arduino library index
const EXTRA = [
  { name: "Servo", version: "1.3.0", url: "https://downloads.arduino.cc/libraries/github.com/arduino-libraries/Servo-1.3.0.zip", sha: "d25b0d77f10a810d24876c570410f32cc3129f9cc3d0370c861a278b969b4b38", src: ["src/avr"] },
  { name: "LiquidCrystal", version: "1.0.7", url: "https://downloads.arduino.cc/libraries/github.com/arduino-libraries/LiquidCrystal-1.0.7.zip", sha: "f7b14c42afbbdcfbe66073e6ef1e4cbaa03f5d11f52f9ab91c916b6ccac38434", src: ["src"] },
  { name: "Stepper", version: "1.1.3", url: "https://downloads.arduino.cc/libraries/github.com/arduino-libraries/Stepper-1.1.3.zip", sha: "85e91305a7c2a853ce9201d8261f150241be8c840d05a9adaff78412dcf66f7e", src: ["src"] }
];
// the boards: flags as boards.txt and platform.txt give them, sizes and the bootloader's protocol and speed
const USB = (pid, product) => [`-DUSB_VID=0x2341`, `-DUSB_PID=${pid}`, `-DUSB_MANUFACTURER="Unknown"`, `-DUSB_PRODUCT="${product}"`];
const TARGETS = {
  uno: { mcu: "atmega328p", lib: "avr5", fcpu: 16000000, board: "AVR_UNO", variant: "standard", flash: 32256, ram: 2048, tdata: "0x800100", nflash: 1, upload: { protocol: "stk500v1", speed: 115200 } },
  nano: { mcu: "atmega328p", lib: "avr5", fcpu: 16000000, board: "AVR_NANO", variant: "eightanaloginputs", flash: 30720, ram: 2048, tdata: "0x800100", nflash: 1, upload: { protocol: "stk500v1", speed: 115200, old: 57600 } },
  pro16: { mcu: "atmega328p", lib: "avr5", fcpu: 16000000, board: "AVR_PRO", variant: "eightanaloginputs", flash: 30720, ram: 2048, tdata: "0x800100", nflash: 1, upload: { protocol: "stk500v1", speed: 57600 } },
  pro8: { mcu: "atmega328p", lib: "avr5", fcpu: 8000000, board: "AVR_PRO", variant: "eightanaloginputs", flash: 30720, ram: 2048, tdata: "0x800100", nflash: 1, upload: { protocol: "stk500v1", speed: 57600 } },
  mega: { mcu: "atmega2560", lib: "avr6", fcpu: 16000000, board: "AVR_MEGA2560", variant: "mega", flash: 253952, ram: 8192, tdata: "0x800200", nflash: 4, upload: { protocol: "stk500v2", speed: 115200 } },
  leonardo: { mcu: "atmega32u4", lib: "avr5", fcpu: 16000000, board: "AVR_LEONARDO", variant: "leonardo", flash: 28672, ram: 2560, tdata: "0x800100", nflash: 1, extra: USB("0x8036", "Arduino Leonardo"), upload: { protocol: "avr109", speed: 57600 } },
  micro: { mcu: "atmega32u4", lib: "avr5", fcpu: 16000000, board: "AVR_MICRO", variant: "micro", flash: 28672, ram: 2560, tdata: "0x800100", nflash: 1, extra: USB("0x8037", "Arduino Micro"), upload: { protocol: "avr109", speed: 57600 } },
  // the bare ATtiny85 on its internal clock, as ATTinyCore builds it (no bootloader: the whole flash is the sketch's)
  tiny8: { mcu: "attiny85", lib: "avr25", fcpu: 8000000, board: "AVR_ATTINYX5", variant: "tinyX5", core: "tiny", flash: 8192, ram: 512, tdata: "0x800060", nflash: 1, extra: ["-DCLOCK_SOURCE=0", "-DNEOPIXELPORT=PORTB"], upload: null },
  tiny1: { mcu: "attiny85", lib: "avr25", fcpu: 1000000, board: "AVR_ATTINYX5", variant: "tinyX5", core: "tiny", flash: 8192, ram: 512, tdata: "0x800060", nflash: 1, extra: ["-DCLOCK_SOURCE=0", "-DNEOPIXELPORT=PORTB"], skip: ["tinyNeoPixel", "tinyNeoPixel_Static"], upload: null }      // (the NeoPixel timing needs 8 MHz or more)
};
const DEVICE = { atmega328p: "__AVR_ATmega328P__", atmega2560: "__AVR_ATmega2560__", atmega32u4: "__AVR_ATmega32U4__", attiny85: "__AVR_ATtiny85__" };
// the device headers kept of avr-libc's four hundred
const IO_KEEP = new Set(["io.h", "iom328p.h", "iom2560.h", "iomxx0_1.h", "iom32u4.h", "iotn85.h", "iotnx5.h", "iom168.h", "iomx8.h", "iom168p.h", "iom328.h", "iom1280.h"]);

const sh = (cmd, args, opt) => execFileSync(cmd, args, Object.assign({ stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 28 }, opt));
const sha256 = b => createHash("sha256").update(b).digest("hex");
function walk(dir, out = []) { for (const n of readdirSync(dir).sort()) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; }
function fetchTo(url, file, sha) {
  if (!existsSync(file)) sh("curl", ["-sSfL", "-o", file, url]);
  const got = sha256(readFileSync(file));
  if (sha && got !== sha) throw new Error(`${basename(file)}: SHA-256 is ${got}, expected ${sha}`);
  return got;
}
// a pack: "AVRP", the index's length (u32 little endian), the index as JSON [{ p: path, o: offset, n: length }], the bytes
function pack(file, entries) {
  const idx = []; let o = 0; for (const e of entries) { idx.push({ p: e.p, o, n: e.b.length }); o += e.b.length; }
  const head = Buffer.from(JSON.stringify(idx)), len = Buffer.alloc(4); len.writeUInt32LE(head.length);
  const all = Buffer.concat([Buffer.from("AVRP"), len, head, ...entries.map(e => e.b)]); writeFileSync(file, all);
  return { file: basename(file), bytes: all.length, files: entries.length, sha256: sha256(all) };
}
const read = (p, f) => ({ p, b: readFileSync(f) });

rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, "tools"), { recursive: true }); mkdirSync(TMP, { recursive: true });

// 1. the tools
const tgz = join(TMP, "tools.tgz"); fetchTo(TOOLS.url, tgz); rmSync(join(TMP, "tools"), { recursive: true, force: true }); mkdirSync(join(TMP, "tools"));
sh("tar", ["-xzf", tgz, "-C", join(TMP, "tools")]);
const tools = {};
// the glue modules are kept as .js: not every web server knows .mjs as JavaScript, and a module of another type is refused
for (const t of ["cc1plus", "avr-as", "avr-ld", "avr-objcopy"]) for (const ext of [".mjs", ".wasm"]) {
  const from = join(TMP, "tools/package/tools", t + ext), as = t + (ext === ".mjs" ? ".js" : ext); copyFileSync(from, join(OUT, "tools", as)); tools[as] = { sha256: sha256(readFileSync(from)), bytes: statSync(from).size };
}
writeFileSync(join(OUT, "tools/package.json"), '{ "type": "module" }\n');   // for Node (the tests)
copyFileSync(join(TMP, "tools/package/THIRD_PARTY_NOTICES.md"), join(OUT, "tools/THIRD_PARTY_NOTICES.md"));

// 2. the core and the libraries' sources
const coreTar = join(TMP, "core.tar.bz2"); fetchTo(CORE.url, coreTar, CORE.sha); rmSync(join(TMP, "core"), { recursive: true, force: true }); mkdirSync(join(TMP, "core"));
sh("tar", ["-xjf", coreTar, "-C", join(TMP, "core"), "--strip-components=1"]);
const C = join(TMP, "core");
const LIBS = [
  { name: "Wire", version: CORE.version, dir: join(C, "libraries/Wire"), src: ["src", "src/utility"], inc: ["src", "src/utility"] },
  { name: "SPI", version: CORE.version, dir: join(C, "libraries/SPI"), src: ["src"], inc: ["src"] },
  { name: "EEPROM", version: CORE.version, dir: join(C, "libraries/EEPROM"), src: [], inc: ["src"] },
  { name: "SoftwareSerial", version: CORE.version, dir: join(C, "libraries/SoftwareSerial"), src: ["src"], inc: ["src"] },
  { name: "HID", version: CORE.version, dir: join(C, "libraries/HID"), src: ["src"], inc: ["src"] }       // for the Keyboard and Mouse libraries on a Leonardo or Micro; empty on a board without USB
];
for (const x of EXTRA) {
  const zip = join(TMP, x.name + ".zip"), dir = join(TMP, "lib-" + x.name); fetchTo(x.url, zip, x.sha); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  sh("unzip", ["-q", zip, "-d", dir]); const top = join(dir, readdirSync(dir)[0]);
  LIBS.push({ name: x.name, version: x.version, dir: top, src: x.src, inc: ["src"] });
}
// ATTinyCore, with its own libraries (their headers lie in the library's folder or in src/) and the two above built for it
const tinyTar = join(TMP, "attinycore.tar.bz2"); fetchTo(TINY.url, tinyTar, TINY.sha); rmSync(join(TMP, "tiny"), { recursive: true, force: true }); mkdirSync(join(TMP, "tiny"));
sh("tar", ["-xjf", tinyTar, "-C", join(TMP, "tiny"), "--strip-components=1"]);
const T = join(TMP, "tiny"), tl = (name, hdr, src) => ({ name, version: TINY.version, dir: join(T, "libraries", name), hdr, src, inc: [hdr] });
const TLIBS = [tl("Wire", "src", ["src", "src/USI_TWI_Master", "src/USI_TWI_Slave"]), tl("SPI", ".", ["."]), tl("EEPROM", ".", []), tl("SoftwareSerial", ".", ["."]), tl("Servo", "src", ["src/avr"]),
  tl("Servo_ATTinyCore", "src", ["src/avr"]), tl("tinyNeoPixel", ".", ["."]), tl("tinyNeoPixel_Static", ".", ["."]), tl("ATTinyCore", "src", []),
  ...LIBS.filter(l => l.name === "LiquidCrystal" || l.name === "Stepper")];
// a set of core and libraries: where its sources are, and where its headers stand for the compiler in the browser
const SETS = { arduino: { core: join(C, "cores/arduino"), variants: join(C, "variants"), at: "/core", lib: "/lib", libs: LIBS, wire: [join(C, "libraries/SPI/src"), join(C, "libraries/Wire/src")] },
  tiny: { core: join(T, "cores/tiny"), variants: join(T, "variants"), at: "/core-tiny", lib: "/tlib", libs: TLIBS, wire: [join(T, "libraries/SPI"), join(T, "libraries/Wire/src")] } };
const setOf = t => SETS[t.core || "arduino"];
const isHeader = f => /\.(h|hpp)$/.test(f), isSource = f => /\.(c|cpp|S)$/.test(f);

// 3. headers
const H = [];
for (const f of walk("/usr/lib/gcc/avr/7.3.0/include")) H.push(read("/sysroot/gcc/include/" + relative("/usr/lib/gcc/avr/7.3.0/include", f), f));
for (const f of walk("/usr/lib/gcc/avr/7.3.0/include-fixed")) if (isHeader(f)) H.push(read("/sysroot/gcc/include-fixed/" + relative("/usr/lib/gcc/avr/7.3.0/include-fixed", f), f));
for (const f of walk("/usr/lib/avr/include")) {
  const r = relative("/usr/lib/avr/include", f); if (!isHeader(f)) continue;
  if (/^avr\/io[a-z0-9_]*\.h$/.test(r) && !IO_KEEP.has(basename(r))) continue;
  H.push(read("/sysroot/avr/include/" + r, f));
}
const libsets = {};
for (const [id, S] of Object.entries(SETS)) {
  for (const f of walk(S.core)) if (isHeader(f) || basename(f) === "new") H.push(read(S.at + "/" + relative(S.core, f), f));
  for (const v of new Set(Object.values(TARGETS).filter(t => setOf(t) === S).map(t => t.variant))) H.push(read(`/variants/${v}/pins_arduino.h`, join(S.variants, v, "pins_arduino.h")));
  const set = libsets[id] = {};
  for (const l of S.libs) {
    const heads = [], hdr = join(l.dir, l.hdr || "src");
    for (const f of walk(hdr)) if (isHeader(f) && !/(^|\/)examples\//.test(relative(hdr, f))) { const r = relative(hdr, f); H.push(read(`${S.lib}/${l.name}/${r}`, f)); if (!r.includes("/")) heads.push(r); }
    set[l.name] = { version: l.version, headers: heads, include: [`${S.lib}/${l.name}`].concat(l.inc.filter(d => d !== (l.hdr || "src")).map(d => `${S.lib}/${l.name}` + d.slice((l.hdr || "src").length))), code: l.src.length > 0 };
  }
}
const libraries = libsets.arduino; delete libsets.arduino;
const packs = { headers: pack(join(OUT, "headers.pack"), H) };

// 4. the C library, libgcc, start-up code and linker script of each family
for (const fam of new Set(Object.values(TARGETS).map(t => t.lib))) {
  const E = [read("/libs/libc.a", `/usr/lib/avr/lib/${fam}/libc.a`), read("/libs/libm.a", `/usr/lib/avr/lib/${fam}/libm.a`), read("/libs/libgcc.a", `/usr/lib/gcc/avr/7.3.0/${fam}/libgcc.a`),
    read(`/ldscripts/${fam}.xn`, `/usr/lib/avr/lib/ldscripts/${fam}.xn`)];
  for (const m of new Set(Object.values(TARGETS).filter(t => t.lib === fam).map(t => t.mcu))) E.push(read(`/libs/crt${m}.o`, `/usr/lib/avr/lib/${fam}/crt${m}.o`), read(`/libs/lib${m}.a`, `/usr/lib/avr/lib/${fam}/lib${m}.a`));
  packs[fam] = pack(join(OUT, fam + ".pack"), E);
}

// 5. the core and the libraries of each board. No link-time optimisation as the IDE has it (the linker in the
//    browser has no plug-in): sections are dropped one function at a time instead and the linker shortens the
//    calls that reach (mcu-build.js, --relax); a large sketch still comes out a little larger
const targets = {};
for (const [id, t] of Object.entries(TARGETS)) {
  const B = join(TMP, "build-" + id); rmSync(B, { recursive: true, force: true }); mkdirSync(B, { recursive: true });
  const defs = [`-mmcu=${t.mcu}`, `-DF_CPU=${t.fcpu}L`, "-DARDUINO=10819", `-DARDUINO_${t.board}`, "-DARDUINO_ARCH_AVR", ...(t.extra || [])];
  const S = setOf(t), inc = ["-I", S.core, "-I", join(S.variants, t.variant)];
  const cc = (src, obj, more) => {
    const ext = src.slice(src.lastIndexOf("."));
    const flags = ext === ".c" ? ["-c", "-Os", "-w", "-std=gnu11", "-ffunction-sections", "-fdata-sections"]
      : ext === ".S" ? ["-c", "-x", "assembler-with-cpp"]
        : ["-c", "-Os", "-w", "-std=gnu++11", "-fpermissive", "-fno-exceptions", "-ffunction-sections", "-fdata-sections", "-fno-threadsafe-statics", "-Wno-error=narrowing"];
    sh(ext === ".cpp" ? "avr-g++" : "avr-gcc", [...flags, ...defs, ...inc, ...(more || []), src, "-o", obj]);
  };
  const archive = (name, sources, more) => {
    const objs = sources.map((s, i) => { const o = join(B, `${name}_${i}_${basename(s)}.o`); cc(s, o, more); return o; });
    const a = join(B, name + ".a"); sh("avr-ar", ["rcsD", a, ...objs]); return a;
  };
  const E = [read("/core.a", archive("core", walk(S.core).filter(isSource)))];
  const have = [];
  for (const l of S.libs) {
    if (!l.src.length || (t.skip || []).includes(l.name)) continue;
    const srcs = l.src.flatMap(d => readdirSync(join(l.dir, d)).sort().map(n => join(l.dir, d, n)).filter(f => statSync(f).isFile() && isSource(f)));
    const more = [...l.inc.flatMap(d => ["-I", join(l.dir, d)]), ...S.wire.flatMap(d => ["-I", d])];
    E.push(read(`/lib/${l.name}.a`, archive("lib" + l.name, srcs, more))); have.push(l.name);
  }
  packs[id] = pack(join(OUT, id + ".pack"), E);
  targets[id] = { mcu: t.mcu, family: t.lib, fcpu: t.fcpu, variant: t.variant, ...(t.core ? { core: S.at, libset: t.core } : {}), flash: t.flash, ram: t.ram, tdata: t.tdata, nflash: t.nflash, upload: t.upload,
    defines: [`-D${DEVICE[t.mcu]}`, `-D__AVR_DEVICE_NAME__=${t.mcu}`, `-DF_CPU=${t.fcpu}L`, "-DARDUINO=10819", `-DARDUINO_${t.board}`, "-DARDUINO_ARCH_AVR", ...(t.extra || [])], libs: have };
}

writeFileSync(join(OUT, "manifest.json"), JSON.stringify({
  gcc: "7.3.0", libc: "2.0.0", core: CORE.version, tools: { from: `${TOOLS.pkg}@${TOOLS.version}`, files: tools }, tinycore: TINY.version, packs, libraries, libsets, targets
}, null, 1) + "\n");
writeFileSync(join(OUT, "README.md"), `# The AVR toolchain of the Code tab's Build

Made by \`scripts/avr-toolchain.mjs\`; do not edit by hand.

- \`tools/\`: GCC ${"7"}'s C++ compiler proper (\`cc1plus\`) and GNU binutils' assembler, linker and objcopy for AVR,
  compiled to WebAssembly. They are taken unchanged from the npm package \`${TOOLS.pkg}@${TOOLS.version}\`
  (https://github.com/horang-corp/avr-gcc-wasm). GCC and binutils are free software under the GNU GPL version 3 or
  later; their sources are at https://gcc.gnu.org and https://www.gnu.org/software/binutils/, the build scripts in
  that repository. See \`tools/THIRD_PARTY_NOTICES.md\`.
- \`headers.pack\`, \`avr5.pack\`, \`avr6.pack\`, \`avr25.pack\`: avr-libc 2.0.0 (BSD-style licence, https://github.com/avrdudes/avr-libc)
  and libgcc (GPL 3 with the GCC Runtime Library Exception), from Ubuntu's \`avr-libc\` and \`gcc-avr\` packages.
- the boards' packs: the Arduino AVR core ${CORE.version} and its libraries (LGPL 2.1 or later,
  https://github.com/arduino/ArduinoCore-avr), ${EXTRA.map(x => `${x.name} ${x.version}`).join(", ")} (LGPL 2.1 or later,
  https://github.com/arduino-libraries), compiled with avr-gcc 7.3.0.
- \`tiny8.pack\`, \`tiny1.pack\`: ATTinyCore ${TINY.version} and its libraries (LGPL 2.1 or later,
  https://github.com/SpenceKonde/ATTinyCore), for the ATtiny85 on its internal clock at 8 MHz and at 1 MHz.

A program built with these links the Arduino core and avr-libc, as one built by the Arduino IDE does.
`);
const total = Object.values(packs).reduce((a, p) => a + p.bytes, 0) + Object.values(tools).reduce((a, p) => a + p.bytes, 0);
console.log(Object.entries(packs).map(([k, p]) => `${k}: ${(p.bytes / 1024).toFixed(0)} KB, ${p.files} files`).join("\n")); console.log(`total ${(total / 1048576).toFixed(1)} MB`);
