// The start screen lists the recent files and filters the examples (find box, a button per kind);
// the parts panel keeps My library folded while it is empty, its two buttons on one line under its head
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(() => { window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); });
  // an example opened from a card lands in Recent files, and the start screen shows it
  await cad.evaluate(() => TubeCAD.openStart());
  await cad.click('.start-card[data-example^="13-"]');
  await cad.waitForFunction(() => document.getElementById("start-modal").hidden);
  await cad.waitForTimeout(500);
  await cad.evaluate(() => TubeCAD.openStart());
  const rec = await cad.evaluate(() => { const h = document.getElementById("start-recent"); return { shown: !h.hidden, items: [...h.querySelectorAll(".start-recent-item")].map(b => b.textContent) }; });
  check(rec.shown && rec.items.length >= 1 && /example/.test(rec.items[0]), `the start screen lists the recent files, newest first (${rec.items.slice(0, 2).join(" | ")})`);

  // the find box keeps the examples with every word typed
  const n = await cad.evaluate(() => TubeCAD.EXAMPLES.length);
  const shown = () => cad.evaluate(() => [...document.querySelectorAll("#start-gallery .start-card")].filter(c => !c.hidden).map(c => c.dataset.example));
  await cad.fill("#start-find", "phono");
  const phono = await shown();
  check(phono.length >= 1 && phono.length < n, `"phono" keeps ${phono.length} of ${n} examples (${phono.join(", ")})`);
  await cad.fill("#start-find", "zzzz qqqq");
  check(await cad.evaluate(() => /No example has these words/.test(document.querySelector(".start-none")?.textContent || "")), "words no example has: the gallery says so");
  await cad.fill("#start-find", "");
  check((await shown()).length === n, "an empty box shows every example again");

  // a kind button shows that group only; All shows them all
  const tags = await cad.evaluate(() => [...document.querySelectorAll("#start-tags .btn")].map(b => b.textContent));
  check(tags[0] === "All" && tags.length >= 3, `a button per kind, All first (${tags.join(", ")})`);
  await cad.click("#start-tags .btn:nth-child(2)");
  const one = await cad.evaluate(() => ({ groups: [...document.querySelectorAll("#start-gallery .start-group")].filter(h => !h.hidden).map(h => h.textContent), active: document.querySelector("#start-tags .btn.active").textContent }));
  check(one.groups.length === 1 && one.groups[0] === one.active, `${one.active} shows its group only (${one.groups.join(", ")})`);
  await cad.click("#start-tags .btn:nth-child(1)");
  check((await shown()).length === n, "All shows every example again");

  // Enter opens the first example left
  await cad.fill("#start-find", "phono");
  await cad.press("#start-find", "Enter");
  await cad.waitForFunction(() => document.getElementById("start-modal").hidden);
  check(await cad.evaluate(() => TubeCAD.state.comps.length > 0), "Enter in the find box opens the first example shown");

  // a recent file opens from the start screen
  await cad.evaluate(() => TubeCAD.openStart());
  await cad.click(".start-recent-item:nth-child(2)");
  await cad.waitForFunction(() => document.getElementById("start-modal").hidden);
  await cad.waitForTimeout(500);
  check(await cad.evaluate(() => TubeCAD.state.comps.some(c => c.type === "tube")), "a click on a recent file opens it again");

  // My library: folded while empty, + Add part… and Parts library… on one line above its list
  await cad.evaluate(() => TubeCAD.library && TubeCAD.library.ready);
  const lib = await cad.evaluate(() => {
    const a = document.getElementById("pal-add"), b = document.getElementById("pal-library"), bar = a && a.parentElement;
    const box = bar && bar.nextElementSibling, ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return { bar: bar && bar.className, sameRow: Math.abs(ra.top - rb.top) < 2, visible: ra.height > 0 && rb.height > 0, folded: !!(box && box.hidden), own: TubeCAD.library.entries ? TubeCAD.library.entries().length : 0 };
  });
  check(lib.bar === "pal-libbar" && lib.sameRow && lib.visible, `+ Add part… and Parts library… sit on one line under My library's head (${JSON.stringify(lib)})`);
  check(lib.own > 0 || lib.folded, "an empty My library starts folded");
}
