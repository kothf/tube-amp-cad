#!/usr/bin/env node
/**
 * RF analysis (sim-engine.js sParams, noiseFigure) against ngspice's .sp: each bench is a small
 * network between RF ports, written in SPICE with the ports as ngspice's port sources
 * (V… portnum k z0 Z). Here the port lines become the CAD's RF port elements (a source behind
 * its Z0 resistor) and the rest goes through spice-net.js as a SPICE part; ngspice runs `sp` with
 * its noise option. Every S-parameter is compared in dB (and degrees where it is above −40 dB),
 * and the noise figure from port 1 to 2 in dB where the bench asks for it. ngspice's own NF
 * from sp is not the IEEE one for a mismatched output (it misses 1/G_A on a passive filter by tens
 * of dB), so the noise figure comes from its .noise instead: port 1 as a source behind its Z0, port
 * 2 as a load resistor, F = (onoise² − onoise_load²) / onoise_source², both sides at 27 °C.
 *
 *   node tests/rf-ngspice.mjs      # needs ngspice 37 or newer on the PATH (apt install ngspice)
 *
 * NGSPICE sets the binary, ONLY=lpf runs the benches whose name has that in it, KEEP=1 prints the
 * worst point of each.
 */
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const f of ["spice-model.js", "spice-net.js", "sim-engine.js", "rf-math.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, SN = globalThis.SpiceNet, M = globalThis.RfMath;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const NGSPICE = process.env.NGSPICE || "ngspice", ONLY = (process.env.ONLY || "").toLowerCase();
try { execFileSync(NGSPICE, ["-v"], { stdio: "ignore" }); } catch { console.log(`ngspice not found (${NGSPICE}): install it (apt install ngspice) or set NGSPICE`); process.exit(1); }
const work = mkdtempSync(join(tmpdir(), "tubecad-rf-"));
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };

// name, the network (ports as V… portnum k z0 Z, from a node to 0), the sweep (ngspice's sp
// arguments), tolerances (dB, degrees), and nf: compare the noise figure (dB) too
export const BENCHES = [
  { name: "lpf-7pole-30MHz", sweep: "lin 60 1e6 100e6", text: `
P1 n0 0 portnum 1 z0 50
P2 n3 0 portnum 2 z0 50
C1 n0 0 125.3p
L2 n0 n1 377.4n
C3 n1 0 222.4p
L4 n1 n2 417.3n
C5 n2 0 222.4p
L6 n2 n3 377.4n
C7 n3 0 125.3p` },
  // a 10.7 MHz coupled-resonator band-pass with lossy coils (Q about 100)
  { name: "bpf-10M7-lossy", sweep: "lin 80 8e6 13.4e6", nf: true, text: `
P1 in 0 portnum 1 z0 50
P2 out 0 portnum 2 z0 50
CS1 in a 22p
L1 a r1 1u
RL1 r1 0 0.67
C1 a 0 199p
CK a b 4.7p
L2 b r2 1u
RL2 r2 0 0.67
C2 b 0 199p
CS2 b out 22p` },
  // a quarter-wave open stub at 1 GHz across a through line: a notch, and a 75 Ω section
  { name: "tline-stub-notch", sweep: "lin 81 0.2e9 1.8e9", text: `
P1 in 0 portnum 1 z0 50
P2 out 0 portnum 2 z0 50
T1 in 0 mid 0 Z0=75 TD=0.2n
T2 mid 0 out 0 Z0=50 TD=0.37n
T3 mid 0 open 0 Z0=50 TD=0.25n
R9 open 0 1e9` },
  // three ports: a resistive star splitter (−6 dB each way, matched)
  { name: "splitter-3port", sweep: "dec 5 1e6 1e9", text: `
P1 a 0 portnum 1 z0 50
P2 b 0 portnum 2 z0 50
P3 c 0 portnum 3 z0 50
R1 a x 16.667
R2 b x 16.667
R3 c x 16.667` },
  // a common-emitter BJT amplifier with junction and transit-time charges and base resistance, the noise figure too
  { name: "bjt-ce-amp", sweep: "dec 10 1e6 1e9", nf: true, tolDb: 0.05, tolDeg: 0.5, nfTol: 0.05, text: `
P1 in 0 portnum 1 z0 50
P2 out 0 portnum 2 z0 50
VCC vcc 0 9
CIN in b 1n
RB1 vcc b 47k
RB2 b 0 10k
RE e 0 220
CE e 0 10n
RC vcc c 470
COUT c out 1n
Q1 c b e QN
.model QN NPN(IS=1e-15 BF=100 VAF=50 CJE=1p CJC=0.5p TF=50p RB=10 RE=1 RC=5)` },
  // a JFET source follower driving 50 Ω, Cgs and Cgd
  { name: "jfet-follower", sweep: "dec 10 1e5 5e8", nf: true, tolDb: 0.05, tolDeg: 0.5, nfTol: 0.05, text: `
P1 in 0 portnum 1 z0 50
P2 out 0 portnum 2 z0 50
VDD vdd 0 12
CIN in g 10n
RG g 0 1Meg
J1 vdd g s JN
RS s 0 1k
COUT s out 10n
.model JN NJF(VTO=-2 BETA=5m LAMBDA=0.01 CGS=4p CGD=2p IS=1e-14)` }
];

// ours: the network as a subcircuit whose pins are the ports' nodes, each port a source behind its Z0
function ours(b, freqs) {
  const lines = b.text.trim().split("\n"), ports = [], rest = [];
  lines.forEach(l => { const m = /^P(\d+)\s+(\S+)\s+0\s+portnum\s+(\d+)\s+z0\s+(\S+)/i.exec(l.trim()); if (m) ports.push({ node: m[2], n: +m[3], z0: +m[4] }); else rest.push(l); });
  const pins = [...new Set(ports.map(p => p.node))];
  const sub = `.subckt BENCH ${pins.join(" ")}\n${rest.join("\n")}\n.ends\n`;
  const f = SN.flatten(sub, "BENCH");
  let n = Math.max(f.nNodes, pins.length + 1);
  const els = SN.build({ text: sub, sub: "BENCH" }, pins.map((_, i) => i + 1), () => n++, "U");
  ports.forEach(p => {
    const a = pins.indexOf(p.node) + 1, mid = n++;
    els.push({ id: "P" + p.n, kind: "VSRC", nodes: [mid, 0], wave: "sine", freq: 0, amp: 0, port: p.n, z0: p.z0, pnodes: [a, 0], zid: "P" + p.n + "#z0" });
    els.push({ id: "P" + p.n + "#z0", kind: "R", nodes: [a, mid], r: p.z0 });
  });
  const nl = { nodeCount: n, elements: els }, opts = { points: freqs.length, fStart: freqs[0], fStop: freqs[freqs.length - 1], linear: /^lin/.test(b.sweep) };
  const sp = E.sParams(nl, opts);
  if (!sp.ok) return { error: sp.error };
  const nf = b.nf ? E.noiseFigure(nl, Object.assign({ tempK: 300.15 }, opts)) : null;
  if (nf && !nf.ok) return { error: nf.error };
  return { sp, nf: nf && nf.nf, N: ports.length };
}
// ngspice: sp with noise, every S-parameter (and NF) written out
function theirs(b) {
  const cir = join(work, b.name + ".cir"), dat = join(work, b.name + ".dat");
  const N = (b.text.match(/portnum/g) || []).length, names = [];
  for (let i = 1; i <= N; i++) for (let j = 1; j <= N; j++) names.push(`S_${i}_${j}`);
  if (b.nf) names.push("NF");
  const text = b.text.trim().replace(/^P(\d+)\s+(\S+)\s+0\s+portnum/gim, "VP$1 $2 0 DC 0 AC 1 portnum");
  writeFileSync(cir, `* ${b.name}\n${text}\n.options reltol=1e-6\n.control\nset noaskquit\nsp ${b.sweep} 0\nwrdata ${dat} ${names.filter(x => x !== "NF").join(" ")}\n.endc\n.end\n`);
  const run = file => { try { execFileSync(NGSPICE, ["-b", file], { encoding: "utf8", timeout: 120000, stdio: ["ignore", "pipe", "pipe"] }); return null; } catch (e) { return String(e.stderr || e.message).slice(0, 300); } };
  const err = run(cir); if (err) return { error: err };
  const rows = readFileSync(dat, "utf8").trim().split("\n").map(l => l.trim().split(/\s+/).map(Number));
  // each vector: frequency, real, imaginary
  const freqs = rows.map(r => r[0]), S = names.filter(x => x !== "NF").map((_, q) => rows.map(r => [r[3 * q + 1], r[3 * q + 2]]));
  let nf = null;
  if (b.nf) {
    // port 1 a 1 V source behind RSRC, port 2 the load RLOAD; the same frequencies as a list
    const p1 = /^P1\s+(\S+)\s+0\s+portnum\s+1\s+z0\s+(\S+)/im.exec(b.text), p2 = /^P2\s+(\S+)\s+0\s+portnum\s+2\s+z0\s+(\S+)/im.exec(b.text);
    const body = b.text.trim().split("\n").filter(l => !/portnum/i.test(l)).join("\n");
    const ncir = join(work, b.name + "-noise.cir"), ndat = join(work, b.name + "-noise.dat");
    writeFileSync(ncir, `* ${b.name} noise\nVSRCN srcn 0 DC 0 AC 1\nRSRC srcn ${p1[1]} ${p1[2]}\nRLOAD ${p2[1]} 0 ${p2[2]}\n${body}\n.options reltol=1e-6\n.control\nset noaskquit\nnoise v(${p2[1]}) VSRCN ${b.sweep} 1\nsetplot noise1\nwrdata ${ndat} onoise_spectrum onoise_rload onoise_rsrc\n.endc\n.end\n`);
    const e2 = run(ncir); if (e2) return { error: e2 };
    const nr = readFileSync(ndat, "utf8").trim().split("\n").map(l => l.trim().split(/\s+/).map(Number));
    nf = nr.map(r => 10 * Math.log10((r[1] ** 2 - r[3] ** 2) / r[5] ** 2));
    if (nr.length !== freqs.length) return { error: "noise and sp frequencies differ" };
  }
  return { freqs, S, N, nf };
}

for (const b of BENCHES) {
  if (ONLY && !b.name.toLowerCase().includes(ONLY)) continue;
  const t = theirs(b);
  if (t.error) { check(false, `${b.name}: ngspice failed: ${t.error}`); continue; }
  const o = ours(b, t.freqs);
  if (o.error) { check(false, `${b.name}: ${o.error}`); continue; }
  const tolDb = b.tolDb || 0.02, tolDeg = b.tolDeg || 0.2;
  let worstDb = 0, worstDeg = 0, at = "";
  for (let i = 0; i < t.N; i++) for (let j = 0; j < t.N; j++) t.freqs.forEach((f, k) => {
    const theirsV = t.S[i * t.N + j][k], oursV = [o.sp.re[i][j][k], o.sp.im[i][j][k]];
    const d1 = M.db(theirsV), d2 = M.db(oursV);
    if (d1 < -80 && d2 < -80) return;
    const dd = Math.abs(d1 - d2); if (dd > worstDb) { worstDb = dd; at = `S${i + 1}${j + 1} at ${(f / 1e6).toPrecision(4)} MHz (${d1.toFixed(3)} vs ${d2.toFixed(3)} dB)`; }
    if (d1 > -40) { let dp = Math.abs(Math.atan2(theirsV[1], theirsV[0]) - Math.atan2(oursV[1], oursV[0])) * 180 / Math.PI; if (dp > 180) dp = 360 - dp; worstDeg = Math.max(worstDeg, dp); }
  });
  check(worstDb <= tolDb && worstDeg <= tolDeg, `${b.name}: S-parameters within ${tolDb} dB / ${tolDeg}° of ngspice (worst ${worstDb.toFixed(4)} dB${at ? ", " + at : ""}; ${worstDeg.toFixed(3)}°)`);
  if (b.nf) {
    let w = 0, wat = "";
    t.freqs.forEach((f, k) => { const d = Math.abs(t.nf[k] - o.nf[k]); if (d > w) { w = d; wat = `${(f / 1e6).toPrecision(4)} MHz (${t.nf[k].toFixed(3)} vs ${o.nf[k].toFixed(3)} dB)`; } });
    check(w <= (b.nfTol || 0.02), `${b.name}: noise figure within ${b.nfTol || 0.02} dB of ngspice (worst ${w.toFixed(4)} dB at ${wat})`);
  }
}
console.log(failed ? `\n${failed} RF bench(es) off` : "\nAll RF benches match ngspice");
process.exit(failed ? 1 : 0);
