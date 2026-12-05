// Save and open again (3.339.0): one of every part in the parts panel on a sheet, written to a file and read back,
// is the same file, the same parts with the same values and the same netlist, so a part added later keeps its
// settings in a saved project. The board side is checked in tests/library.test.mjs.
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const r = await cad.evaluate(() => {
    window.confirm = () => true;
    const C = TubeCAD, S = C.state;
    C.newCircuit({ size: "A0", title: "Every part" });
    const items = CadLib.PALETTE.flatMap(g => (g.items || []).filter(Array.isArray));
    items.forEach((it, i) => { if (it[0] === "frame") return; S.comps.push(C.makeComp(it[0], Object.assign({}, it[1] || {}), 200 + (i % 30) * 160, 200 + Math.floor(i / 30) * 160, 0)); });
    C.commit();
    const nl = () => { try { return JSON.stringify(C.buildNetlist().elements.map(e => [e.id, e.type || e.kind])); } catch (e) { return "threw " + e.message; } };
    const j1 = C.circuitJSON(), n1 = nl(), parts = S.comps.length;
    C.openText(j1, "every-part.json");
    const j2 = C.circuitJSON(), n2 = nl();
    const a = JSON.parse(j1).comps, b = JSON.parse(j2).comps;
    const changed = a.filter((c, i) => JSON.stringify(c) !== JSON.stringify(b[i])).map(c => c.type);
    return { items: items.length, parts, same: j1 === j2, changed, net: n1 === n2, n: n1.length };
  });
  check(r.parts > 300 && r.same && !r.changed.length && r.net, `one of every part in the panel (${r.parts} of ${r.items} items), saved and opened again: the same file (${r.same}), every part with its values (changed: ${r.changed.join(", ") || "none"}), the same netlist (${r.net})`);
}
