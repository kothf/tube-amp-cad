/**
 * Published operating points for every amplifier tube in tube-db.js.
 * Used by scripts/fit-tubes.mjs to fit the Koren models and by
 * tests/engine.test.mjs to check them.
 *
 * Units: volts, mA, mA/V (gm), kΩ (rp).
 *   vg: null  -> the source gives the current but not the bias (e.g. cathode
 *               bias only); the bias is solved from Ia and only gm/rp checked.
 *   mu        -> triodes: amplification factor; pentodes: µ(g1-g2).
 *               Used as a soft prior when the point has no gm/rp pair.
 *   alias     -> electrically equivalent type; uses the referenced data.
 *   tol       -> per-point test tolerance where the source prints a wide spread
 *               (e.g. tol: { rp: 0.25 } for Ri 400 ± 100 Ω; tol: { ia } for the current).
 *   largeSignal -> pentodes: published single-ended class-A results at full
 *               drive (B+, cathode resistor rk or fixed bias, load rl, drive
 *               vrms, output power, THD, average Ia/Ig2 at full drive; rg2: an
 *               unbypassed screen series resistor, vg2: a separate screen supply). The
 *               fitter simulates that circuit to set the knee and the screen
 *               share; the reference tests measure it in the app (tol: wider
 *               test tolerances for an entry whose model rests on one idle point).
 * Rectifiers are not listed: they are simulated as vacuum diodes (perveance
 * from the datasheet drop, sim-engine.js RECTIFIER_PERVEANCE).
 */
export const DATASHEETS = [
  // ---- Katsnelson & Larionov 1981, «Отечественные приёмно-усилительные лампы»: rated points ----
  { tube: "6S1P", kind: "triode", mu: 27.26, source: "K&L 1981 p. 81 (6С1П)", points: [
    { va: 250, vg: -7, ia: 6.1, gm: 2.35, rp: 11.6 }] },
  { tube: "6S2S", kind: "triode", mu: 20.5, source: "K&L 1981 p. 85 (6С2С)", points: [
    { va: 250, vg: -8, ia: 9, gm: 2.6, rp: 7.88 }] },
  { tube: "6S3B", kind: "triode", mu: 14, source: "K&L 1981 p. 86 (6С3Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 270, vg: -12.8, ia: 8.5, gm: 2.2, rp: 6.36 }] },
  { tube: "6S3P", kind: "triode", mu: 50, source: "K&L 1981 p. 87 (6С3П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg: -1.6, ia: 16, gm: 19.5, rp: 2.56 }] },
  { tube: "6S6B", kind: "triode", mu: 25, source: "K&L 1981 p. 91 (6С6Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg: -1.98, ia: 9, gm: 5, rp: 5 }] },
  { tube: "6S7B", kind: "triode", mu: 65, source: "K&L 1981 p. 93 (6С7Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 250, vg: -1.8, ia: 4.5, gm: 4, rp: 16.2 }] },
  { tube: "6S15P", kind: "triode", mu: 52, source: "K&L 1981 p. 95 (6С15П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg: -1.2, ia: 40, gm: 45, rp: 1.16 }] },
  { tube: "6S19P", kind: "triode", mu: 3, source: "K&L 1981 p. 97 (6С19П; Ri printed 400 ± 100 Ω)", points: [
    { va: 110, vg: -7, ia: 95, gm: 7.5, rp: 0.4, tol: { rp: 0.25 } }] },
  { tube: "6S31B", kind: "triode", mu: 17, source: "K&L 1981 p. 103 (6С31Б)", points: [
    { va: 50, vg: 0, ia: 40, gm: 18, rp: 0.944 }] },
  { tube: "6S32B", kind: "triode", mu: 100, source: "K&L 1981 p. 105 (6С32Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg: -0.998, ia: 3.5, gm: 3.5, rp: 28.6 }] },
  { tube: "6S33S-V", kind: "triode", mu: 3.9, source: "K&L 1981 p. 106 (6С33С, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg: -18.9, ia: 540, gm: 39, rp: 0.1 }] },
  { tube: "6S34A", kind: "triode", mu: 25, source: "K&L 1981 p. 108 (6С34А, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -1.02, ia: 8.5, gm: 4.6, rp: 5.43 }] },
  { tube: "6S35A", kind: "triode", mu: 70, source: "K&L 1981 p. 110 (6С35А, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg: -1.14, ia: 3, gm: 4, rp: 17.5 }] },
  { tube: "6S41S", kind: "triode", mu: 2.85, source: "K&L 1981 p. 115 (6С41С, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 90, vg: -9.6, ia: 240, gm: 19, rp: 0.15 }] },
  { tube: "6S45P", kind: "triode", mu: 52, source: "K&L 1981 p. 117 (6С45П-Е, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg: -1.2, ia: 40, gm: 45, rp: 1.16 }] },
  { tube: "6S46G-V", kind: "triode", mu: 7, source: "K&L 1981 p. 119 (6С46Г-В)", points: [
    { va: 42, vg: -1, ia: 60, gm: 20, rp: 0.35 }] },
  { tube: "6S51N", kind: "triode", mu: 30, source: "K&L 1981 p. 122 (6С51Н, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 80, vg: -1.3, ia: 10, gm: 11, rp: 2.73 }] },
  { tube: "6S52N", kind: "triode", mu: 60, source: "K&L 1981 p. 124 (6С52Н, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg: -1.04, ia: 8, gm: 10, rp: 6 }] },
  { tube: "6S56P", kind: "triode", mu: 2.975, source: "K&L 1981 p. 127 (6С56П; Ri 350 Ω printed without tolerance; a 3/2-power model meeting gm gives ~30 % more)", points: [
    { va: 110, vg: -7, ia: 95, gm: 8.5, rp: 0.35, tol: { rp: 0.35 } }] },
  { tube: "6S66P", kind: "triode", mu: 11, source: "K&L 1981 p. 136 (6С66П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg: -9, ia: 75, gm: 24.5, rp: 0.449 }] },
  { tube: "6N1P-VI", kind: "triode", mu: 35, source: "K&L 1981 p. 137 (6Н1П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 250, vg: -4.5, ia: 7.5, gm: 4.5, rp: 7.78 }] },
  { tube: "6N2P-EV", kind: "triode", mu: 97.5, source: "K&L 1981 p. 140 (6Н2П)", points: [
    { va: 250, vg: -1.5, ia: 1.8, gm: 2.25, rp: 43.3 }] },
  { tube: "6N3P", kind: "triode", mu: 34, source: "K&L 1981 p. 142 (6Н3П)", points: [
    { va: 150, vg: -2, ia: 8.75, gm: 5.9, rp: 5.76 }] },
  { tube: "6N6P", kind: "triode", mu: 20, source: "K&L 1981 p. 146 (6Н6П)", points: [
    { va: 120, vg: -2, ia: 30, gm: 11, rp: 1.82 }] },
  { tube: "6N7S", kind: "triode", mu: 35, source: "K&L 1981 p. 148 (6Н7С; printed for both triodes in parallel, halved per triode)", points: [
    { va: 300, vg: -6, ia: 3.375, gm: 1.7, rp: 20.6 }] },
  { tube: "6N8S", kind: "triode", mu: 21.5, source: "K&L 1981 p. 149 (6Н8С)", points: [
    { va: 250, vg: -8, ia: 9, gm: 3, rp: 7.17 }] },
  { tube: "6N9S", kind: "triode", mu: 70, source: "K&L 1981 p. 150 (6Н9С)", points: [
    { va: 250, vg: -2, ia: 2.3, gm: 1.7, rp: 41.2 }] },
  { tube: "6N13S", kind: "triode", mu: 2.53, source: "K&L 1981 p. 151 (6Н13С)", points: [
    { va: 90, vg: -30, ia: 80, gm: 5.5, rp: 0.46 }] },
  { tube: "6N15P", kind: "triode", mu: 38, source: "K&L 1981 p. 154 (6Н15П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -0.45, ia: 9, gm: 5.6, rp: 6.79 }] },
  { tube: "6N16B", kind: "triode", mu: 25, source: "K&L 1981 p. 156 (6Н16Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -2.05, ia: 6.3, gm: 5, rp: 5 }] },
  { tube: "6N17B", kind: "triode", mu: 75, source: "K&L 1981 p. 158 (6Н17Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg: -1.07, ia: 3.3, gm: 3.8, rp: 19.7 }] },
  { tube: "6N18B", kind: "triode", mu: 23, source: "K&L 1981 p. 160 (6Н18Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -2.05, ia: 6.3, gm: 5, rp: 4.6 }] },
  { tube: "6N21B", kind: "triode", mu: 82, source: "K&L 1981 p. 162 (6Н21Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg: -1.16, ia: 3.5, gm: 3.8, rp: 21.6 }] },
  { tube: "6N23P-EV", kind: "triode", mu: 32.5, source: "K&L 1981 p. 164 (6Н23П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 90, vg: -1.23, ia: 15, gm: 12.5, rp: 2.6 }] },
  { tube: "6N28B-V", kind: "triode", mu: 22, source: "K&L 1981 p. 172 (6Н28Б-В)", points: [
    { va: 50, vg: -1, ia: 7, gm: 6.75, rp: 3.26 }] },
  { tube: "6N30P-DR", kind: "triode", mu: 15, source: "K&L 1981 p. 174 (6Н30П-ДР, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 80, vg: -2.24, ia: 40, gm: 18, rp: 0.833 }] },
  { tube: "6N33B", kind: "triode", mu: 70, source: "K&L 1981 p. 178 (6Н33Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -1.35, ia: 0.9, gm: 2, rp: 35 }] },
  { tube: "6E5P", kind: "pentode", mu: 44.9, source: "K&L 1981 p. 180 (6Э5П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg2: 150, vg: -1.44, ia: 43, gm: 30.5, rp: 8 }] },
  { tube: "6E6P-E", kind: "pentode", mu: 41.3, source: "K&L 1981 p. 182 (6Э6П-Е, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg2: 150, vg: -1.62, ia: 44, gm: 29.5, rp: 15, ig2: 10 }] },
  { tube: "6Zh1P", kind: "pentode", mu: 33.6, source: "K&L 1981 p. 203 (6Ж1П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg2: 120, vg: -1.65, ia: 7.35, gm: 5.15, rp: 300 }] },
  { tube: "6Zh3P", kind: "pentode", mu: 40.7, source: "K&L 1981 p. 210 (6Ж3П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 250, vg2: 150, vg: -1.8, ia: 7, gm: 5, rp: 800, ig2: 2 }] },
  { tube: "6Zh4", kind: "pentode", mu: 42.5, source: "K&L 1981 p. 212 (6Ж4, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 300, vg2: 150, vg: -1.99, ia: 10.25, gm: 9, ig2: 2.2 }] },
  { tube: "6Zh4P", kind: "pentode", mu: 38.4, source: "K&L 1981 p. 213 (6Ж4П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 250, vg2: 150, vg: -1.05, ia: 11, gm: 5.2, rp: 1000, ig2: 4.5 }] },
  { tube: "6Zh5P", kind: "pentode", mu: 36.5, source: "K&L 1981 p. 216 (6Ж5П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 300, vg2: 120, vg: -1.79, ia: 10, gm: 9 }] },
  { tube: "6Zh9P", kind: "pentode", mu: 58.9, source: "K&L 1981 p. 220 (6Ж9П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 150, vg2: 150, vg: -1.39, ia: 15, gm: 17.5, rp: 150, ig2: 2.4 }] },
  { tube: "6Zh32B", kind: "pentode", mu: 42.4, source: "K&L 1981 p. 235 (6Ж32Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg2: 120, vg: -1.48, ia: 6, gm: 6, ig2: 1.4 }] },
  { tube: "6Zh32P", kind: "pentode", mu: 32.9, source: "K&L 1981 p. 236 (6Ж32П)", points: [
    { va: 250, vg2: 140, vg: -2, ia: 3, gm: 1.8, ig2: 0.6 }] },
  { tube: "6P1P", kind: "pentode", mu: 10, source: "K&L 1981 p. 293 (6П1П)", points: [
    { va: 250, vg2: 250, vg: -12.5, ia: 45, gm: 4.9, rp: 42.5 }] },
  { tube: "6P3S-E", kind: "pentode", mu: 8.28, source: "K&L 1981 p. 295 (6П3С)", points: [
    { va: 250, vg2: 250, vg: -14, ia: 72, gm: 6, rp: 25 }] },
  { tube: "6P6S", kind: "pentode", mu: 9.04, source: "K&L 1981 p. 296 (6П6С)", points: [
    { va: 250, vg2: 250, vg: -12.5, ia: 46, gm: 4.1 }] },
  { tube: "6P9", kind: "pentode", mu: 23.2, source: "K&L 1981 p. 297 (6П9)", points: [
    { va: 300, vg2: 150, vg: -3, ia: 30, gm: 11.7, ig2: 6.5 }] },
  { tube: "6P14P", kind: "pentode", mu: 20.7, source: "K&L 1981 p. 299 (6П14П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 250, vg2: 250, vg: -6.36, ia: 48, gm: 11.3, rp: 30, ig2: 5 }] },
  { tube: "6P15P", kind: "pentode", mu: 29.3, source: "K&L 1981 p. 302 (6П15П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 300, vg2: 150, vg: -2.42, ia: 30, gm: 15, rp: 100, ig2: 4.5 }] },
  { tube: "6P18P", kind: "pentode", mu: 13.6, source: "K&L 1981 p. 304 (6П18П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 180, vg2: 180, vg: -6.71, ia: 53, gm: 11, ig2: 8 }] },
  { tube: "6P25B", kind: "pentode", mu: 6.47, source: "K&L 1981 p. 309 (6П25Б)", points: [
    { va: 110, vg2: 110, vg: -8, ia: 30, gm: 4.5 }] },
  { tube: "6P27S", kind: "pentode", mu: 10.3, source: "K&L 1981 p. 310 (6П27С)", points: [
    { va: 250, vg2: 265, vg: -13.5, ia: 100, gm: 11, rp: 15 }] },
  { tube: "6P30B", kind: "pentode", mu: 5.31, source: "K&L 1981 p. 311 (6П30Б, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 120, vg2: 120, vg: -12, ia: 35, gm: 4.45, ig2: 1.3 }] },
  { tube: "6P33P", kind: "pentode", mu: 7.74, source: "K&L 1981 p. 315 (6П33П)", points: [
    { va: 170, vg2: 170, vg: -12.5, ia: 70, gm: 10, rp: 25 }] },
  { tube: "6P36S", kind: "pentode", mu: 5.38, source: "K&L 1981 p. 319 (6П36С)", points: [
    { va: 100, vg2: 100, vg: -7, ia: 120, gm: 14, rp: 4.5 }] },
  { tube: "6P41S", kind: "pentode", mu: 6.09, source: "K&L 1981 p. 325 (6П41С, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 190, vg2: 190, vg: -20.6, ia: 66, gm: 8.4, rp: 12, ig2: 2.7 }] },
  { tube: "6P43P-E", kind: "pentode", mu: 7.52, source: "K&L 1981 p. 328 (6П43П-Е, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 185, vg2: 185, vg: -16.5, ia: 45, gm: 7.5, ig2: 3.6 }] },
  { tube: "6R5P", kind: "pentode", mu: 17.4, source: "K&L 1981 p. 336 (6Р5П)", points: [
    { va: 250, vg2: 250, vg: -9, ia: 24, gm: 6, ig2: 6 }] },
  { tube: "6F1P-T", kind: "triode", mu: 20, source: "K&L 1981 p. 352 (6Ф1П)", points: [
    { va: 100, vg: -2, ia: 13, gm: 5, rp: 4 }] },
  { tube: "6F1P-P", kind: "pentode", mu: 40.7, source: "K&L 1981 p. 352 (6Ф1П)", points: [
    { va: 170, vg2: 170, vg: -2, ia: 10, gm: 6.2, rp: 400 }] },
  { tube: "6F3P-T", kind: "triode", mu: 75, source: "K&L 1981 p. 355 (6Ф3П)", points: [
    { va: 170, vg: -1.5, ia: 2.5, gm: 2.5, rp: 30 }] },
  { tube: "6F3P-P", kind: "pentode", mu: 8.76, source: "K&L 1981 p. 355 (6Ф3П)", points: [
    { va: 170, vg2: 170, vg: -11.5, ia: 41, gm: 7, rp: 15 }] },
  { tube: "6F4P-T", kind: "triode", mu: 65, source: "K&L 1981 p. 358 (6Ф4П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg: -1.71, ia: 3, gm: 4, rp: 16.2 }] },
  { tube: "6F4P-P", kind: "pentode", mu: 37.7, source: "K&L 1981 p. 358 (6Ф4П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 200, vg2: 200, vg: -2.97, ia: 18, gm: 10.4, rp: 130, ig2: 3.2 }] },
  { tube: "6F5P-T", kind: "triode", mu: 70, source: "K&L 1981 p. 360 (6Ф5П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 100, vg: -0.832, ia: 5.2, gm: 7, rp: 10 }] },
  { tube: "6F5P-P", kind: "pentode", mu: 8.3, source: "K&L 1981 p. 360 (6Ф5П, rated point; Vg1 = −Ik·Rk)", points: [
    { va: 185, vg2: 185, vg: -14.9, ia: 41, gm: 7.5, ig2: 2.7 }] },
  { tube: "6P14P-EV", alias: "6P14P", source: "K&L 1981 p. 299 (6П14П-ЕВ, same rated point as 6П14П)" },
  // ---- tubes not in K&L 1981: maker datasheets ----
  // ---- small-signal triodes ------------------------------------------------
  { tube: "12AX7", kind: "triode", mu: 100, source: "RCA 12AX7A", points: [
    { va: 100, vg: -1, ia: 0.5, gm: 1.25, rp: 80 },
    { va: 250, vg: -2, ia: 1.2, gm: 1.6, rp: 62.5 }] },
  
  { tube: "6SL7GT", kind: "triode", mu: 70, source: "RCA 6SL7GT", points: [
    { va: 250, vg: -2, ia: 2.3, gm: 1.6, rp: 44 }] },
  
  { tube: "12AY7", kind: "triode", mu: 44, source: "RCA 12AY7", points: [
    { va: 250, vg: -4, ia: 3, gm: 1.75, rp: 25 }] },
  { tube: "12AT7", kind: "triode", mu: 60, source: "RCA 12AT7", points: [
    { va: 100, vg: -1, ia: 3.7, gm: 4.0, rp: 15 },
    { va: 250, vg: -2, ia: 10, gm: 5.5, rp: 10.9 }] },
  { tube: "12AU7", kind: "triode", mu: 17, source: "RCA 12AU7A", points: [
    { va: 100, vg: 0, ia: 11.8, gm: 3.1, rp: 6.25 },
    { va: 250, vg: -8.5, ia: 10.5, gm: 2.2, rp: 7.7 }] },
  { tube: "6SN7GT", kind: "triode", mu: 20, source: "RCA 6SN7GTB", points: [
    { va: 90, vg: 0, ia: 10, gm: 3.0, rp: 6.7 },
    { va: 250, vg: -8, ia: 9, gm: 2.6, rp: 7.7 }] },
  { tube: "6CG7", alias: "6SN7GT", source: "6CG7 = the 6SN7GTB on a noval base (RCA)" },
  { tube: "12BH7A", kind: "triode", mu: 16.5, source: "RCA 12BH7A (250 V, −10.5 V: 11.5 mA, 3.1 mA/V, 5.3 kΩ)", points: [
    { va: 250, vg: -10.5, ia: 11.5, gm: 3.1, rp: 5.3 }] },
  { tube: "ECL82-T", alias: "6F3P-T", source: "6Ф3П = ECL82" },
  
  
  
  
  
  
  
  
  { tube: "WE417A", kind: "triode", mu: 43, source: "WE 417A / 5842 (25 mA, 25 mA/V, µ 43 at 150 V)", points: [
    { va: 150, vg: null, ia: 25, gm: 25, rp: 1.72 }] },
  
  // ---- power triodes -------------------------------------------------------
  { tube: "2A3", kind: "triode", mu: 4.2, source: "RCA 2A3", points: [
    { va: 250, vg: -45, ia: 60, gm: 5.25, rp: 0.8 }] },
  { tube: "6S4S", alias: "2A3", source: "6С4С = 6B4G (octal 2A3)" },
  { tube: "300B", kind: "triode", mu: 3.85, source: "Western Electric 300B", points: [
    { va: 300, vg: -61, ia: 60, gm: 5.5, rp: 0.7 }] },
  { tube: "845", kind: "triode", mu: 5.3, source: "RCA 845, class A1", points: [
    { va: 750, vg: -98, ia: 95 },
    { va: 1000, vg: -145, ia: 90, gm: 3.1, rp: 1.7 },
    { va: 1250, vg: -195, ia: 80 }] },
  { tube: "211", kind: "triode", mu: 12, source: "211 class A1 (1000 V, −61 V: 53 mA, 3.15 mA/V, 3.8 kΩ; KR Audio, Psvane)", points: [
    { va: 1000, vg: -61, ia: 53, gm: 3.15, rp: 3.8 }] },
  { tube: "6AS7G", kind: "triode", mu: 2, source: "RCA 6AS7G (135 V supply, 250 Ω cathode resistor: 125 mA, 7 mA/V, 280 Ω; Va−k = 135 − 31 V)", points: [
    { va: 103.75, vg: -31.25, ia: 125, gm: 7, rp: 0.28 }] },
  { tube: "GM-70", kind: "triode", mu: 6, source: "ГМ-70 handbook (850 V, 120 mA, S 6.7 mA/V, Ri 900 Ω)", points: [
    { va: 850, vg: null, ia: 120, gm: 6.7, rp: 0.9 }] },
  
  // ---- pentodes / beam tetrodes (single tube, class A1) ---------------------
  { tube: "EL84", kind: "pentode", mu: 19, source: "Philips EL84", points: [
    { va: 250, vg2: 250, vg: -7.3, ia: 48, ig2: 5.5, gm: 11.3, rp: 38 }],
    // single-ended class A at full drive (cathode bias; B+ includes the 7.2 V cathode rise)
    largeSignal: [{ b: 257, rk: 135, rl: 5200, vrms: 4.3, pout: 5.7, thd: 10, ia: 49.5, ig2: 10.8 }] },
  
  
  
  { tube: "EL34", kind: "pentode", mu: 11, source: "Philips EL34", points: [
    { va: 250, vg2: 250, vg: -13.5, ia: 100, ig2: 14.9, gm: 11, rp: 15 }] },
  
  { tube: "6V6GT", kind: "pentode", mu: 9.8, source: "RCA 6V6GT", points: [
    { va: 250, vg2: 250, vg: -12.5, ia: 45, ig2: 4.5, gm: 4.1, rp: 52 },
    { va: 315, vg2: 225, vg: -13, ia: 34, ig2: 2.2, gm: 3.75, rp: 77 }],
    largeSignal: [
      { b: 250, vg2: 250, bias: -12.5, rl: 5000, vrms: 12.5 / Math.SQRT2, pout: 4.5, thd: 8, ia: 47, ig2: 7.0 },
      { b: 315, vg2: 225, bias: -13, rl: 8500, vrms: 13 / Math.SQRT2, pout: 5.5, thd: 12, ia: 35, ig2: 6.0 }] },
  
  
  { tube: "6L6GC", kind: "pentode", mu: 8, source: "RCA 6L6GC", points: [
    { va: 250, vg2: 250, vg: -14, ia: 72, ig2: 5, gm: 6.0, rp: 22.5 },
    { va: 350, vg2: 250, vg: -18, ia: 54, ig2: 2.5, gm: 5.2, rp: 33 }],
    largeSignal: [{ b: 250, vg2: 250, bias: -14, rl: 2500, vrms: 14 / Math.SQRT2, pout: 6.5, thd: 10 }] },
  
  { tube: "KT66", kind: "pentode", mu: 8, source: "GEC KT66 (250 V, 250 V, −15 V: 85 mA, 7 mA/V, 22.5 kΩ)", points: [
    { va: 250, vg2: 250, vg: -15, ia: 85, gm: 7, rp: 22.5 }] },
  { tube: "6AQ5A", alias: "6V6GT", source: "6AQ5A = the 6V6GT in a B7G bulb (RCA: same 250 V characteristics)" },
  { tube: "ECL82-P", alias: "6F3P-P", source: "6Ф3П = ECL82" },
  { tube: "6S4P", alias: "6S3P", source: "6С4П = 6С3П with another pinout (same handbook data)" },
  // ---- batch added 3.273.0: maker datasheets (frank.pocnet.net scans) ----
  { tube: "KT120", kind: "pentode", mu: 8, source: "Tung-Sol KT120 (400 V, 225 V, −14 V: 135–165 mA, gm ≥ 12.5 mA/V; µ g1-g2 not published, taken as the KT88's)", points: [
    { va: 400, vg2: 225, vg: -14, ia: 150, gm: 12.5 }] },
  { tube: "KT150", kind: "pentode", mu: 8, source: "Tung-Sol KT150 (400 V, 225 V, −14 V: 150–180 mA, gm ≥ 12.6 mA/V; µ g1-g2 not published, taken as the KT88's)", points: [
    { va: 400, vg2: 225, vg: -14, ia: 165, gm: 12.6 }] },
  { tube: "KT77", kind: "pentode", mu: 11.5, source: "GEC KT77, issue 2, 1963 (250 V, 250 V: 110 mA, 10 mA, 10.5 mA/V, 23 kΩ; bias not printed)", points: [
    { va: 250, vg2: 250, vg: null, ia: 110, ig2: 10, gm: 10.5, rp: 23 }] },
  { tube: "EL86", kind: "pentode", mu: 8, source: "Philips EL86, 1969 (170 V, 170 V, −12.5 V: 70 mA, 5 mA, 11 mA/V, 26 kΩ)", points: [
    { va: 170, vg2: 170, vg: -12.5, ia: 70, ig2: 5, gm: 11, rp: 26 }],
    largeSignal: [{ b: 200, rg2: 470, rk: 215, rl: 2500, vrms: 7.0, pout: 5.3, thd: 10, ia: 64, ig2: 11.4, tol: { thd: 0.4 } }] },
  { tube: "6HJ5", kind: "pentode", mu: 4.2, source: "RCA 6HJ5, 4-64 (135 V, 135 V, −22 V: 80 mA, 5.5 mA, 10 mA/V, 5 kΩ)", points: [
    { va: 135, vg2: 135, vg: -22, ia: 80, ig2: 5.5, gm: 10, rp: 5 }] },
  { tube: "6KD6", kind: "pentode", mu: 4, source: "RCA 6KD6, 5-69 (150 V, 110 V, −22.5 V: 100 mA, 2 mA, 14 mA/V, 6 kΩ)", points: [
    { va: 150, vg2: 110, vg: -22.5, ia: 100, ig2: 2, gm: 14, rp: 6 }] },
  { tube: "6LF6", kind: "pentode", mu: 4, source: "Sylvania Technical Manual p. 322, 6LF6: only pulse characteristics (160 V, 160 V, 0 V: 1400 mA, 45 mA; 50 V, 175 V, −10 V: 800 mA). The 6KD6's curve shape scaled to them: both points within 3 %", points: [
    { va: 160, vg2: 160, vg: 0, ia: 1400, ig2: 45 }, { va: 50, vg2: 175, vg: -10, ia: 800 }] },
  { tube: "7591", kind: "pentode", mu: 16.8, source: "Tung-Sol 7591, 1961 (300 V, 300 V, −10 V: 60 mA, 8 mA, 10.2 mA/V, 29 kΩ)", points: [
    { va: 300, vg2: 300, vg: -10, ia: 60, ig2: 8, gm: 10.2, rp: 29 }],
    largeSignal: [{ b: 300, vg2: 300, bias: -10, rl: 3000, vrms: 10 / Math.SQRT2, pout: 11, thd: 13, ia: 75, ig2: 15, tol: { pout: 0.2, ig2: 0.2 } }] },
  { tube: "7868", alias: "7591", source: "RCA 7868, 7-61: the 7591's characteristics on a novar base" },
  { tube: "6973", kind: "pentode", mu: 8.8, source: "RCA 6973, 10-60 (250 V, 250 V, −15 V: 46 mA, 3.5 mA, 4.8 mA/V, 73 kΩ; push-pull idle 350 V, 280 V, −22 V: 29 mA a valve; µ g1-g2 from these two)", points: [
    { va: 250, vg2: 250, vg: -15, ia: 46, ig2: 3.5, gm: 4.8, rp: 73 },
    { va: 350, vg2: 280, vg: -22, ia: 29 }] },
  { tube: "ECL86-T", kind: "triode", mu: 100, source: "Philips ECL86, 1970, triode (250 V, −1.9 V: 1.2 mA, 1.6 mA/V, µ 100)", points: [
    { va: 250, vg: -1.9, ia: 1.2, gm: 1.6, rp: 62.5 }] },
  { tube: "ECL86-P", kind: "pentode", mu: 21, source: "Philips ECL86, 1970, pentode (250 V, 250 V, −7 V: 36 mA, 6 mA, 10 mA/V, 48 kΩ)", points: [
    { va: 250, vg2: 250, vg: -7, ia: 36, ig2: 6, gm: 10, rp: 48 }],
    largeSignal: [{ b: 250, rk: 170, rl: 7000, vrms: 3.2, pout: 4.0, thd: 10, ia: 37, ig2: 10.2, tol: { ia: 0.15 } }] },
  { tube: "12DW7-H", alias: "12AX7", source: "Sylvania 12DW7, 1961: section 1 has the 12AX7's characteristics (250 V, −2 V: 1.2 mA, 1.6 mA/V, 62.5 kΩ)" },
  { tube: "12DW7-L", alias: "12AU7", source: "Sylvania 12DW7, 1961: section 2 has the 12AU7's characteristics (250 V, −8.5 V: 10.5 mA, 2.2 mA/V, 7.7 kΩ)" },
  { tube: "5751", kind: "triode", mu: 70, source: "RCA 5751, 1953", points: [
    { va: 100, vg: -1, ia: 0.9, gm: 1.2, rp: 58 },
    { va: 250, vg: -3, ia: 1.0, gm: 1.2, rp: 58 }] },
  { tube: "12AV7", kind: "triode", mu: 41, source: "GE 12AV7, 4-60 (100 V supply, 120 Ω cathode resistor: 9 mA; 150 V, 56 Ω: 18 mA; Va and Vg1 less the resistor's drop)", points: [
    { va: 98.9, vg: -1.08, ia: 9, gm: 6.1, rp: 6.1 },
    { va: 149, vg: -1.01, ia: 18, gm: 8.5, rp: 4.8 }] },
  { tube: "6922", kind: "triode", mu: 33, source: "RCA 6922, 5-62 (100 V supply, +9 V on the grid, 680 Ω cathode resistor: 15 mA, 12.5 mA/V, µ 33)", points: [
    { va: 89.8, vg: -1.2, ia: 15, gm: 12.5, rp: 2.64 }] },
  { tube: "6SJ7", kind: "pentode", mu: 19, source: "RCA 6SJ7, 1948 (µ of the triode connection)", points: [
    { va: 100, vg2: 100, vg: -3, ia: 2.9, ig2: 0.9, gm: 1.575, rp: 700, tol: { rp: 0.5 } },
    { va: 250, vg2: 100, vg: -3, ia: 3.0, ig2: 0.8, gm: 1.65 }] },
  { tube: "EF184", kind: "pentode", mu: 60, source: "Philips EF184, 1970 (200 V, 200 V, −2.5 V: 10 mA, 4.1 mA, 15 mA/V, 380 kΩ)", points: [
    { va: 200, vg2: 200, vg: -2.5, ia: 10, ig2: 4.1, gm: 15, rp: 380, tol: { rp: 0.5 } }] },
  { tube: "6AU6", kind: "pentode", mu: 36, source: "Mazda 6AU6 / EF94, 1968 (cathode resistors 150, 100, 68 Ω; Va, Vg2, Vg1 less their drop; µ of the triode connection)", points: [
    { va: 98.9, vg2: 98.9, vg: -1.1, ia: 5.2, ig2: 2.1, gm: 3.9, rp: 500, tol: { rp: 0.5 } },
    { va: 249, vg2: 124, vg: -1.06, ia: 7.6, ig2: 3.0, gm: 4.5 },
    { va: 249, vg2: 149, vg: -1.03, ia: 10.8, ig2: 4.3, gm: 5.2 }] },
  { tube: "45", kind: "triode", mu: 3.5, source: "RCA 45, class A1", points: [
    { va: 180, vg: -31.5, ia: 31, gm: 2.125, rp: 1.65 },
    { va: 250, vg: -50, ia: 34, gm: 2.175, rp: 1.61 },
    { va: 275, vg: -56, ia: 36, gm: 2.05, rp: 1.7 }] },
  { tube: "PX4", kind: "triode", mu: 5, source: "Marconi PX4 (approximate operating data; µ 5, 830 Ω, 6 mA/V at 100 V, 0 V)", points: [
    { va: 250, vg: -33, ia: 48 },
    { va: 200, vg: -26, ia: 40 },
    { va: 150, vg: -16, ia: 36 }] },
  { tube: "801A", kind: "triode", mu: 8, source: "RCA 801-A, 1940, class A1", points: [
    { va: 425, vg: -40, ia: 18, gm: 1.6, rp: 5.0 },
    { va: 500, vg: -45, ia: 24, gm: 1.725, rp: 4.6 },
    { va: 600, vg: -55, ia: 30, gm: 1.84, rp: 4.3 }] },
  { tube: "10Y", alias: "801A", source: "10Y: the 801-A's electrodes (µ 8, 7.5 V 1.25 A filament) with lower ratings; its own sheet has class C data only" },
  { tube: "811A", kind: "triode", mu: 160, source: "RCA 811-A, 4-63, class B zero-signal plate current of one tube", points: [
    { va: 750, vg: 0, ia: 16 },
    { va: 1000, vg: 0, ia: 22 },
    { va: 1250, vg: 0, ia: 25 },
    { va: 1500, vg: -4.5, ia: 16 }] },
  { tube: "813", kind: "pentode", mu: 8.5, source: "RCA 813, 9-55 (3.75 mA/V at 2000 V, 400 V, 50 mA; class AB1 idle 2000 V, 750 V, −90 V: 25 mA a tube)", points: [
    { va: 2000, vg2: 400, vg: null, ia: 50, gm: 3.75 },
    { va: 2000, vg2: 750, vg: -90, ia: 25 }] },
  { tube: "GU-29", kind: "pentode", mu: 9, source: "ГУ-29 sheet (250 V, 175 V, −11 V: 38–85 mA a half); RCA 829B, 7-63 (8.5 mA/V at 60 mA; class AB1 idle 600 V, 200 V, −18 V: 20 mA a half)", points: [
    { va: 250, vg2: 175, vg: -11, ia: 60, gm: 8.5 },
    { va: 600, vg2: 200, vg: -18, ia: 20 }] },
  { tube: "6CW4", kind: "triode", mu: 65, source: "RCA 6CW4, 1-63 (110 V supply, 130 Ω cathode resistor: 7 mA, 9.8 mA/V, 6.6 kΩ)", points: [
    { va: 109.1, vg: -0.91, ia: 7, gm: 9.8, rp: 6.6 }] },
  { tube: "7586", kind: "triode", mu: 33, source: "RCA 7586, 8-60 (75 V supply, 130 Ω cathode resistor: 10.5 mA, 11.5 mA/V, 2.9 kΩ)", points: [
    { va: 73.6, vg: -1.365, ia: 10.5, gm: 11.5, rp: 2.9 }] },
  { tube: "4P1L", kind: "pentode", mu: 10, source: "4П1Л reference data (150 V, 150 V: 35 mA at −7 ± 2.5 V, 4.5–7.8 mA/V; µ g1-g2 not published, taken as 10)", points: [
    { va: 150, vg2: 150, vg: -7, ia: 35, gm: 6 }] },
  { tube: "KT88", kind: "pentode", mu: 8, source: "GE 6550A (KT88 class)", points: [
    { va: 250, vg2: 250, vg: -14, ia: 140, ig2: 12, gm: 11, rp: 15 }] },
  { tube: "GU-50", kind: "pentode", mu: 8, source: "ГУ-50 handbook (800 V, Vg2 250 V, Vg1 −40 ± 10 V, 50 mA, S 4 mA/V)", points: [
    { va: 800, vg2: 250, vg: -40, ia: 50, gm: 4 }] },
  { tube: "6P45S", kind: "pentode", mu: 5.5, source: "6П45С handbook (Va 50 V, Vg2 175 V, Vg1 −10 V: 800 mA pulse)", points: [
    { va: 50, vg2: 175, vg: -10, ia: 800 }] },
  { tube: "6P42S", kind: "pentode", mu: 3.6, source: "6П42С handbook plate curves at Ug2 150 V (Ua 150 V: −5 V 715 mA, −10 V 550, −15 V 370) and transfer curve at Ua 75 V (−20 V 210 mA, −30 V 70); Ri 2.5 kΩ on the flat", points: [
    { va: 150, vg2: 150, vg: -5, ia: 715 },
    { va: 150, vg2: 150, vg: -10, ia: 550, rp: 2.5, tol: { rp: 0.5 } },
    { va: 150, vg2: 150, vg: -15, ia: 370 },
    { va: 75, vg2: 150, vg: -20, ia: 210, tol: { ia: 0.2 } },
    { va: 75, vg2: 150, vg: -30, ia: 70, tol: { ia: 0.3 } }] },
  { tube: "6P44S", kind: "pentode", mu: 3.8, source: "6П44С handbook (Ua 50 V, Ug2 200 V, Ug1 −10 V: 100 ± 30 mA; the 420 mA pulse figure has no grid voltage given, so it is left out; Ua = Ug2 = 170 V, Ug1 −60 V: ≤ 0.7 mA, a limit the model meets, not a point); S taken as about 6 mA/V (± 50 %), the 6П42С's curves scaled down: Andrey's notes give 15–18 mA/V, which the handbook's cut-off at −60 V would not allow in Koren's law", points: [
    { va: 50, vg2: 200, vg: -10, ia: 100, gm: 6, tol: { ia: 0.3, gm: 0.5 } }] },
  { tube: "Nutube 6P1", kind: "triode", mu: 14.5, vg0: -2, source: "Korg Nutube 6P1 sheet (Ea 12 V, Eg +2 V: 32 µA, gm 54 µS, Ra 330 kΩ, µ 14.5, which do not quite agree: gm × Ra is 17.8; its test stage: 18.2 µA through 330 kΩ from 12 V, so Ea about 6 V, at about +2.5 V bias, gain 5 (3.7–6.4) into 330 kΩ ∥ 10 MΩ; gain = gm × (Ra ∥ 319 kΩ), so with Ra near 240 kΩ there gm is about 37 µS). Koren's law cannot meet both points: a small kvb keeps gm up at 6 V (3.346.0, following Andrey's note), so the stage gains about 4.7 and Ra at 12 V comes out about 30 % low. A contact potential vg0 of −2 V lets Koren's law work with the grid positive", points: [
    { va: 12, vg: 2, ia: 0.032, gm: 0.054, rp: 330, tol: { ia: 0.15, gm: 0.3, rp: 0.4 } },
    { va: 6, vg: 2.5, ia: 0.0182, gm: 0.037, rp: 240, tol: { ia: 0.35, gm: 0.2, rp: 0.3 } }] },

  // ---- 3.335.0: second components list ----------------------------------------
  { tube: "26", kind: "triode", mu: 8.3, source: "RCA 26 (filament-return volts)", points: [
    { va: 90, vg: -7, ia: 2.9, gm: 0.935, rp: 8.9 },
    { va: 135, vg: -10, ia: 5.5, gm: 1.1, rp: 7.6 },
    { va: 180, vg: -14.5, ia: 6.2, gm: 1.15, rp: 7.3 }] },
  { tube: "71A", kind: "triode", mu: 3, source: "RCA 71-A", points: [
    { va: 90, vg: -16.5, ia: 10, gm: 1.4, rp: 2.17 },
    { va: 135, vg: -27, ia: 17.3, gm: 1.65, rp: 1.82 },
    { va: 180, vg: -40.5, ia: 20, gm: 1.7, rp: 1.75 }] },
  { tube: "6A3", alias: "2A3", source: "RCA 6A3 = the 2A3 with a 6.3 V filament (same characteristics)" },
  { tube: "6B4G", alias: "2A3", source: "RCA 6B4-G = the 6A3 on an octal base" },
  { tube: "PX25", kind: "triode", mu: 9.5, source: "Osram PX25 (400 V, −31 V: 62.5 mA, µ 9.5, Ra 1265 Ω, 8 mA/V; the 300 V row's 44 mA sits below the law of the other two, so it is checked to ±15 %)", points: [
    { va: 400, vg: -31, ia: 62.5, gm: 8.0, rp: 1.265 },
    { va: 350, vg: -26, ia: 57 },
    { va: 300, vg: -21, ia: 44, tol: { ia: 0.15 } }] },
  { tube: "101D", kind: "triode", mu: 6.2, source: "Western Electric 101D, 1941 (volts from the filament's negative end, moved to its middle: −2.25 V)", points: [
    { va: 97.75, vg: -6.25, ia: 8.1, gm: 1.09, rp: 5.7 },
    { va: 127.75, vg: -8.25, ia: 11.2, gm: 1.22, rp: 5.1 },
    { va: 157.75, vg: -12.25, ia: 12.5, gm: 1.27, rp: 4.9 },
    { va: 187.75, vg: -18.25, ia: 11.0, gm: 1.21, rp: 5.1 },
    { va: 187.75, vg: -22.25, ia: 6.4, gm: 0.99, rp: 6.2 }] },
  { tube: "AD1", kind: "triode", mu: 4, source: "Philips AD1 (250 V, −45 V: 60 mA, S 6 mA/V, Ri 670 Ω)", points: [
    { va: 250, vg: -45, ia: 60, gm: 6, rp: 0.67 }] },
  { tube: "KT90", kind: "pentode", mu: 9, source: "Ei KT90 (µ g1-g2 taken as the triode µ 9)", points: [
    { va: 250, vg2: 250, vg: -14, ia: 145, ig2: 8, gm: 14, rp: 11 },
    { va: 400, vg2: 300, vg: -27, ia: 90, ig2: 4.7, gm: 8.8, rp: 25 }] },
  { tube: "EL156", kind: "pentode", mu: 11, source: "Telefunken EL156, 1965 (440 V, 350 V, Rk 150 Ω: 100 mA, 16 mA, 11 mA/V, 20 kΩ, so −17.4 V; 800 V, 350 V, −24 V: 45 mA; the sheet's µ g2-g1 15 is a small-signal figure: the two points put the cut-off near −31 V, µ ≈ 11)", points: [
    { va: 440, vg2: 350, vg: -17.4, ia: 100, ig2: 16, gm: 11, rp: 20 },
    { va: 800, vg2: 350, vg: -24, ia: 45, ig2: 5 }] },
  // (the sheet's single-ended example runs the screen at 250 V, 350 V B+, Rk 60 Ω, 4 kΩ: 15 W at 8 %;
  //  fitted to it as well, the model could not also hold both 350 V-screen points, so it is left out)
  { tube: "5687", kind: "triode", mu: 17, source: "Tung-Sol 5687, 1962", points: [
    { va: 120, vg: -2, ia: 36, gm: 11.5, rp: 1.56 },
    { va: 180, vg: -7, ia: 23, gm: 8.5, rp: 2.0 },
    { va: 250, vg: -12.5, ia: 12, gm: 5.4, rp: 3.0 }] },
  { tube: "12BZ7", kind: "triode", mu: 100, source: "Sylvania 12BZ7 (250 V, −2 V: 2.5 mA, 3.2 mA/V, 31.8 kΩ)", points: [
    { va: 250, vg: -2, ia: 2.5, gm: 3.2, rp: 31.8 }] },
  { tube: "E182CC", kind: "triode", mu: 24, source: "Philips E182CC, 1968 (120 V, −2 V: 36 mA, S 15 mA/V, µ 24)", points: [
    { va: 120, vg: -2, ia: 36, gm: 15, rp: 1.6 }] },

  // ---- 3.342.0: valves from Andrey's table ----------------------------------
  { tube: "KT100", alias: "KT88", source: "Shuguang KT100: the KT88 / 6550 die with more dissipation (Andrey's table: 11.5 mA/V, ~12 kΩ, as the KT88)" },
  { tube: "KT170", kind: "pentode", mu: 8, source: "Tung-Sol KT170 (400 V, Vg2 225 V: −14 V gives 155–210 mA, S 14 mA/V; the other grid lines read off its plate curves at 400 V)", points: [
    { va: 400, vg2: 225, vg: -14, ia: 160, gm: 14 },
    { va: 400, vg2: 225, vg: -10, ia: 215 },
    { va: 400, vg2: 225, vg: -20, ia: 93 },
    { va: 400, vg2: 225, vg: -25, ia: 50, tol: { ia: 0.2 } }] },
  { tube: "ECC99", kind: "triode", mu: 22, source: "JJ ECC99 (150 V, −4 V: 18 mA, 9.5 mA/V, 2.3 kΩ, µ 22)", points: [
    { va: 150, vg: -4, ia: 18, gm: 9.5, rp: 2.3 }] },
  { tube: "7044", kind: "triode", mu: 21, source: "Tung-Sol 7044, 1961 (120 V, −2 V: 26–45 mA, taken at 35.5; S 10 mA/V and 2.1 kΩ from Andrey's table; 150 V, −14 V: ≤ 0.2 mA)", points: [
    { va: 120, vg: -2, ia: 35.5, gm: 10, rp: 2.1 },
    { va: 150, vg: -14, ia: 0.1, tol: { ia: 1 } }] },
  { tube: "GU-81M", kind: "pentode", mu: 3.5, source: "GU-81 (Polish handbook sheet: 2 kV, Ug2 600 V, 200 mA: S 5.5 mA/V; class B at 2.5 kV, Ug2 600 V biased to −180 V, near cut-off, so µ g1-g2 ≈ 3.5)", points: [
    { va: 2000, vg2: 600, vg: null, ia: 200, gm: 5.5 },
    { va: 2500, vg2: 600, vg: -180, ia: 10, tol: { ia: 1 } }] }
];

/** The entry with aliases resolved. */
export function datasheetFor(name) {
  const e = DATASHEETS.find(d => d.tube === name);
  if (!e) return null;
  return e.alias ? { ...DATASHEETS.find(d => d.tube === e.alias), tube: name, source: e.source } : e;
}
