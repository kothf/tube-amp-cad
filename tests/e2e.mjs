#!/usr/bin/env node
/**
 * End-to-end test of the CAD, curve tracer and instruments in headless Chromium.
 *
 *   node tests/e2e.mjs                    # tests the source tree
 *   node tests/e2e.mjs dist/tube-amp-cad  # tests the packaged build
 *   E2E_PARTS=01,08 node tests/e2e.mjs   # only the parts whose names start so (CI runs them in groups)
 *
 * Set CHROMIUM_PATH to use a specific browser binary.
 */
import { browser, check, errors, failures, server } from "./e2e/harness.mjs";

// the parts run in this order, each on the state the one before left (one browser, one CAD page)
const PARTS = ["01-editing", "01b-group-editing", "02-instruments", "03-circuits", "04-windows", "04b-window-tabs", "04c-panel-dock", "04d-board-pairing", "05-sheets-files", "05b-blocks", "05c-hier", "05d-labels", "05e-roundtrip", "05f-gallery-clean", "06-bom-semiconductors", "07-board", "08-ratings-spice-examples", "08b-spice-part", "08c-parts-library", "08d-add-part", "09-tolerance-ui", "10-analysis", "10b-logic", "10c-mcu", "10d-mcu-live", "10e-mcu-code", "10f-lcd", "10g-parts", "10h-chips", "10i-ir", "10j-acs712", "10k-stepper", "10l-motor", "10m-amp-control", "10n-pins", "10p-decode", "10q-plotter", "10r-test", "10s-modules", "10t-bare-chips", "10u-sleep", "10v-web", "10w-build", "10x-libs", "10y-upload", "10z-debug", "10za-export", "10zb-exact", "10zc-exact-default", "10zd-exact-debug", "10ze-uart-wire", "10zf-exact-pins", "10zg-i2c-device-hid", "10zh-ai-circuit", "10zi-board-scope", "10zj-real-serial", "10zk-motors", "10zl-rf", "10zm-rf-match", "10zn-rf-large", "10zo-rf-board", "11-share", "16-revisions", "16c-store-ux", "12-ai", "12b-faults", "12c-review", "12d-picture", "12e-partsheet", "12f-why", "12g-voicing", "12h-build", "12i-subs", "12j-edit", "12k-instruments", "13-tune", "14-design", "15-datasheet", "16b-language", "06b-signal-parts", "06c-power-budget", "02c-reference-traces", "01c-command-search", "01d-find", "05g-build-report", "05h-start-screen", "05i-readouts", "05j-touch", "05k-damaged-files", "05l-dialogs"];
const only = (process.env.E2E_PARTS || "").split(",").map(x => x.trim()).filter(Boolean);
for (const p of PARTS.filter(p => !only.length || only.some(o => p.startsWith(o)))) await import(`./e2e/${p}.mjs`);

check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);

await browser.close();
server.close();
const failed = failures();
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
