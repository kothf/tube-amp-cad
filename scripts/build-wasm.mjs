#!/usr/bin/env node
/**
 * Builds the app's WebAssembly kernels from their sources:
 *   wasm/solver.ts (AssemblyScript) -> sim-solver.wasm   the circuit engine's sparse LU (sim-worker.js loads it)
 *   wasm/router (Rust)              -> board-router.wasm the board grid router's search (board-worker.js loads it)
 * Each has a JavaScript twin that gives the same answers where WebAssembly is missing.
 *
 *   npm run build:wasm            build them
 *   npm run build:wasm -- --check fail when a committed .wasm differs from what its source builds (CI)
 *
 * The Rust build needs rustup: wasm/router/rust-toolchain.toml pins the compiler (rustup fetches it and the
 * wasm32 target on first use), so the bytes are the same on every machine.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = new URL("..", import.meta.url).pathname, check = process.argv.includes("--check");
const dir = mkdtempSync(join(tmpdir(), "tubecad-wasm-"));
const sha = b => createHash("sha256").update(b).digest("hex").slice(0, 16);
const KERNELS = [
  { file: "sim-solver.wasm", src: "wasm/solver.ts", build: out => execFileSync(join(root, "node_modules/.bin/asc"), [join(root, "wasm/solver.ts"), "-O3", "--noAssert", "--runtime", "stub", "--initialMemory", "2", "-o", out], { stdio: "inherit" }) },
  { file: "board-router.wasm", src: "wasm/router", build: out => {
    const crate = join(root, "wasm/router"), target = join(dir, "router-target");
    execFileSync("cargo", ["build", "--release", "--quiet", "--target-dir", target], { cwd: crate, stdio: "inherit" });
    writeFileSync(out, readFileSync(join(target, "wasm32-unknown-unknown/release/board_router.wasm")));
  } }
];
let bad = 0;
try {
  for (const k of KERNELS) {
    const out = join(dir, k.file), target = join(root, k.file);
    k.build(out);
    const bytes = readFileSync(out);
    if (check) {
      const cur = existsSync(target) ? readFileSync(target) : Buffer.alloc(0);
      if (!cur.equals(bytes)) { console.error(`${k.file} (${sha(cur)}) is not built from ${k.src} (${sha(bytes)}): run npm run build:wasm`); bad++; continue; }
      console.log(`${k.file} matches ${k.src} (${bytes.length} bytes, sha256 ${sha(bytes)})`);
    } else {
      writeFileSync(target, bytes);
      console.log(`${k.file}: ${bytes.length} bytes (sha256 ${sha(bytes)})`);
    }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
if (bad) process.exit(1);
