#!/usr/bin/env node
/**
 * Build the distributable app: dist/tube-amp-cad/ plus a versioned archive.
 *
 *   node scripts/package.mjs            # version from package.json
 *   node scripts/package.mjs 2.1.0      # explicit version (CI passes the tag)
 *
 * Output:
 *   dist/tube-amp-cad/                       runtime files only, ?v= stamped
 *   dist/tube-amp-cad-<version>.tar.gz       release asset
 *   dist/tube-amp-cad-<version>.tar.gz.sha256
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = (process.argv[2] || pkg.version).replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) throw new Error(`Not a semver version: ${version}`);

// Everything the app needs at runtime; nothing else ships.
const RUNTIME = ["index.html", "circuit_sandbox.html", "oscilloscope.html", "spectrum_analyzer.html", "bode.html", "board.html", "help.html", "help-ru.html", "freerouting.html", "freerouting-app.js", "hints.js", "icons.js", "i18n.js", "i18n-ru.js", "i18n-hints-ru.js", "i18n-info-ru.js", "board-outline.js", "board-sketch.js", "board-core.js", "designators.js", "board-fab.js", "board-maker.js", "kicad-export.js", "kicad-import.js", "ltspice-import.js", "board-route.js", "board-place.js", "board-pathfinder.js", "board-shove.js", "board-hs.js", "board-panelize.js", "board-panel-ui.js", "cad-hier.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "mcu-complete.js", "mcu-ai.js", "mcu-pins.js", "mcu-skeleton.js", "logic-decode.js", "serial-plot.js", "mcu-test.js", "mcu-build.js", "avr8js.js", "mcu-avr.js", "mcu-liblist.js", "mcu-build-worker.js", "mcu-flash.js", "avr", "mcu-modules.js", "cad-modules.js", "mcu-ai.js", "sim-digital.js", "board-sat.js", "board-worker.js", "board-3d.js", "board-3d-view.js", "board-thermal.js", "board-brep.js", "board-mcad.js", "board-measure.js", "board-construct.js", "board-cons.js", "board-dims.js", "board-dimui.js", "board-app.js", "board-autoroute.js", "board-panels.js", "board-draw.js", "tube-db.js", "spice-model.js", "spice-net.js", "spice-import.js", "spice-part.js", "cad-erc.js", "bsim3.js", "bsim4.js", "sim-engine.js", "bias.js", "sim-solver.wasm", "board-router.wasm", "sim-worker.js", "sim-pool.js", "cad-components.js", "cad-app.js", "cad-analysis.js", "cad-bom.js", "cad-dock.js", "cad-tolerance.js", "cad-power.js", "wave-math.js", "cad-transient.js", "cad-mcu.js", "cad-noise.js", "rf-math.js", "rf-large.js", "cad-rf.js", "cad-listen.js", "cad-sweep.js", "cad-anim.js", "cad-settings.js", "cad-probe.js", "cad-export.js", "cad-board-link.js", "cad-tabs.js", "cad-kicad.js", "cad-share.js", "cad-recent.js", "part-lib.js", "cad-symedit.js", "cad-fpedit.js", "spice-find.js", "addpart-core.js", "cad-addpart.js", "spice-index.json", "kicad-online.js", "kicad-index.json", "cad-library.js", "cad-autosave.js", "cad-palette.js", "cad-cmdsearch.js", "cad-find.js", "cad-touch.js", "cad-report.js", "cad-blocks.js", "cad-revisions.js", "cad-vault.js", "cad-vaults-ui.js", "cad-rev-dialog.js", "projects.html", "projects-app.js", "ai-client.js", "ai-circuit.js", "ai-skill.js", "cad-ai.js", "osc-test.js", "cad-aitools.js", "cad-tune.js", "sch-learn.js", "sch-motifs.js", "sch-layout.js", "sch-worker.js", "ai-design.js", "cad-design.js", "ai-datasheet.js", "ai-part.js", "faults.js", "cad-faults.js", "cad-review.js", "cad-picture.js", "semi-fit.js", "cad-partsheet.js", "cad-voicing.js", "cad-build.js", "cad-subs.js", "cad-edit.js", "cad-results.js", "semi-curves.js", "tracer-app.js", "koren-fit.js", "scope-app.js", "spectrum-app.js", "bode-app.js", "help-app.js", "help.css", "help", "about.js", "instrument-common.js", "scope-math.js", "markers.js", "windows.js", "panels.js", "ui-kit.js", "ui.css", "pdf-export.js", "mpn.js", "mpn-online.js", "bom.js", "bom-find.js", "examples", "favicon.png", "LICENSE"];

const dist = join(root, "dist");
const out = join(dist, "tube-amp-cad");
rmSync(dist, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of RUNTIME) cpSync(join(root, f), join(out, f), { recursive: true });

// Cache busting: CDNs (e.g. Cloudflare) cache .js/.css for hours, so every
// release gets its own asset URLs. Source uses ?v=dev.
for (const page of RUNTIME.filter(f => f.endsWith(".html"))) {
  const html = readFileSync(join(out, page), "utf8");
  const stamped = html.replace(/\?v=dev\b/g, `?v=${version}`);
  if (stamped === html) throw new Error(`${page} has no ?v=dev asset URLs to stamp`);
  writeFileSync(join(out, page), stamped);
}
writeFileSync(join(out, "VERSION"), `${version}\n`);

const archive = `tube-amp-cad-${version}.tar.gz`;
// --sort/--mtime/--owner/--mode and gzip -n make the archive byte-identical for
// identical input on any machine (checkout permissions and umask differ)
execFileSync("tar", ["--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "--mode=u=rwX,go=rX",
  "--use-compress-program=gzip -n", "-C", dist, "-cf", join(dist, archive), "tube-amp-cad"]);
const sha = createHash("sha256").update(readFileSync(join(dist, archive))).digest("hex");
writeFileSync(join(dist, `${archive}.sha256`), `${sha}  ${archive}\n`);

console.log(`Packaged tube-amp-cad ${version}\n  ${archive}\n  sha256 ${sha}`);
