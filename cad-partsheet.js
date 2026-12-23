/* AI ▾ → Part from a datasheet…: one command for any component. The datasheet (a PDF, or pictures
   of its pages) goes to the model, which tells what the part is and reads its pins, packages and
   ratings, then the numbers its kind of model needs (ai-part.js, semi-fit.js, ai-datasheet.js); from
   those the CAD makes the symbol, the SPICE model, a footprint and a 3D body for each package, and
   shows all of it on a card for review. Save puts it in My library (a tube: in the tube library) and
   on the sheet. Needs the user's AI key (cad-ai.js).
   Depends on: ai-part.js, cad-picture.js (readFile), kicad-online.js, board-3d-view.js */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  function CadPartSheet(cad) {
    const { S, buildPalette, drawing, library, place, setStatus, thumb } = cad;
    const D = S.partsheet = { busy: false, found: [], files: null };
    const $ = id => document.getElementById(id), esc = s => root.AiCircuit.esc(s), AP = () => root.AiPart;
    const MAX_MB = 30, WHAT = "Part from a datasheet";
    let ai = null;

    // ---- KiCad's own footprints, by name ----
    const within = (p, ms) => Promise.race([p, new Promise((ok, bad) => setTimeout(() => bad(new Error("no answer in time")), ms))]);
    async function kicadFootprint(id) {
      const KO = root.KicadOnline; if (!KO) return null;
      const ix = await within(KO.load(cad.kicadIndex), 15000);
      return KO.hasFootprint(ix, id) ? within(KO.getFootprint(ix, id), 15000) : null;
    }

    // ---- reading ----
    async function importFiles(files, opts) {
      const o = opts || {}, list = [...(files || [])]; if (!list.length || D.busy || !ai) return;
      ai.show();
      const big = list.reduce((s, f) => s + f.size, 0);
      if (big > MAX_MB * 1048576) { ai.add({ kind: "error", text: `${list[0].name} is ${(big / 1048576).toFixed(1)} MB: the providers take files up to about ${MAX_MB} MB. Save the pages with the pins, the ratings, the typical values and the package drawings on their own.` }); return; }
      D.busy = true;
      const names = list.map(f => f.name).join(", ");
      ai.add({ kind: "user", text: `Part from a datasheet: ${names}`, prompt: "Read this datasheet." });
      try {
        const got = await Promise.all(list.map(f => root.CadPicture.readFile(f, 2400)));
        const who = (o.name ? ` The part is the ${o.name}.` : "") + (o.kind ? ` The user says its kind is ${o.kind}.` : "");
        const msgs = [{ role: "user", text: `The datasheet: ${names}.${who}\n${AP().IDENTIFY}`, files: got.map((f, i) => ({ name: list[i].name, mime: f.mime, data: f.data, keep: i === got.length - 1 })) }];
        const ask = async (what, max, again) => { let read = null; const text = await ai.call({ system: AP().SYSTEM, messages: msgs, maxTokens: max || 24000, onRead: x => { read = x; } }, what); msgs.push(Object.assign({ role: "assistant", text }, read && !msgs.some(m => m.read) ? { read } : null)); 
          // an answer that is not JSON is sent back once
          try { return root.AiClient.extractJson(text); }
          catch (e) { if (again) throw e; msgs.push({ role: "user", text: "Your answer is not valid JSON. Give the same answer again as one valid JSON object, nothing else." }); return ask(what, max, true); }
        };
        const id = AP().readId(await ask(`${WHAT} · what it is`), { name: o.name, as: o.kind });
        const K = AP().KINDS[id.kind]; if (K.fam === "tube") id.uncertain = [];   // (its pads: the app has its sockets)
        const r = { id, file: names, K, notes: [], problems: id.problems.slice(), uncertain: id.uncertain.slice(), model: null, def: 0 };
        ai.add({ kind: "note", text: `**${id.name}**: ${K.name}${id.why ? ` (${id.why})` : ""}.${K.fam === "none" ? "" : " Reading what its model needs…"}` });
        let j = null;
        if (AP().step2(id)) { msgs.push({ role: "user", text: AP().step2(id) }); j = await ask(`${WHAT} · ${id.name}`); }
        if (j) { r.uncertain.push(...(Array.isArray(j.uncertain) ? j.uncertain : []).map(t => String(t).slice(0, 200))); if (K.fam !== "tube" && j.notes) r.notes.push(String(j.notes).slice(0, 400)); }
        if (K.fam === "tube") tubeFrom(r, j);
        else {
          await modelFrom(r, j, msgs, ask);
          ai.progress(""); setStatus("busy", `${WHAT}: drawing the ${id.name}'s symbol and footprints…`);
          const f = await AP().footprints(id, kicadFootprint);
          r.pkgs = f.pkgs; r.problems.push(...f.problems);
          // the first package, unless its footprint has a fault and another has none
          r.def = Math.max(0, r.pkgs.findIndex(k => !(k.faults && k.faults.length)));
          symbolFrom(r);
        }
        if (msgs.some(m => m.read)) r.notes.push("The AI got only the text of the PDF from OpenRouter, so its curves may be missing. A model that reads PDFs itself sees them, and OpenRouter then charges nothing per page.");
        D.found.push(r);
        r.entry = ai.add({ kind: "card", html: card(r, D.found.length - 1) });
        setStatus("ok", `${WHAT}: ${id.name} (${K.name}) is ready. Review it in the AI tab.`);
      } catch (e) { ai.fail(e); }
      finally { D.busy = false; ai.render(); }
    }
    // the symbol follows the default package: its pins are that package's
    function symbolFrom(r) {
      const k = r.pkgs[r.def], s = AP().symbol(r.id, k ? k.pkg : r.id.packages[0], drawing);
      r.sym = s; r.symProblems = s.problems;
    }
    // the model of its kind. What goes wrong is said on the card: the part is still made, not simulated
    async function modelFrom(r, j, msgs, ask) {
      const id = r.id, K = r.K, P = AP();
      try {
        if (K.fam === "semi") {
          const q = Object.assign({}, j, { name: id.name, kind: K.as || id.kind, package: "", pins: "" }), sr = root.SemiFit.read(q), fit = root.SemiFit.fit(sr);
          r.fit = fit; r.problems.push(...sr.problems); r.notes.push(...fit.notes);
          Object.entries({ ptot: "pmax", tjmax: "tjmax", rthjc: "rthjc", vmax: "vmax", imax: "imax" }).forEach(([a, b]) => { if (!id.ratings[b] && sr.ratings[a]) id.ratings[b] = sr.ratings[a]; });
          if (id.kind !== "bridge" && P.arrayOf(id, fit)) r.notes.push("The model has all of them, joined as they are in the package.");
          r.model = id.kind === "bridge" ? P.bridgeOf(id, fit) : P.arrayOf(id, fit) || { text: fit.text, sub: sr.name, order: root.SemiFit.PINS[sr.kind] };
        } else if (K.fam === "macro") { r.model = P.macro(id, j); r.notes.push(...r.model.notes); r.checks = P.measure(id, r.model); }
        else if (K.fam === "passive") {
          if (j && j.name && !r.id.asked) id.full = String(j.name).slice(0, 40);
          r.model = P.passive(id, j); r.notes.push(...r.model.notes); r.choices = (Array.isArray(j.choices) ? j.choices : []).slice(0, 12).map(t => String(t).slice(0, 60)); r.value = r.model.d.value;
        } else if (K.fam === "ai") {
          let m = null, bad = "";
          for (let k = 0; k < 2; k++) {
            bad = "";
            try { m = P.written(id, j); if (!m) break; const t = P.tryOut(id, m); if (!t.ok) bad = t.text; else r.volts = t.volts; } catch (e) { bad = e.message; m = null; }
            if (!bad || k) break;
            msgs.push({ role: "user", text: `The CAD could not use this subcircuit: ${bad}. Answer with the same JSON again, corrected.` });
            j = await ask(`${WHAT} · ${id.name}, model again`);
          }
          if (bad) { r.model = null; r.problems.push(`The model the AI wrote does not work (${bad}): the part is saved without one and is not simulated`); }
          else if (m) { r.model = m; if (m.does) r.notes.push(`The model: ${m.does}`); if (m.lacks) r.notes.push(`Left out of it: ${m.lacks}`); }
          else r.whyNone = String((j && j.why_none) || "").slice(0, 300);
        }
      } catch (e) { if (e.quiet) throw e; r.model = null; r.problems.push(`No model: ${e.message}. The part is saved without one and is not simulated`); }
    }
    // a tube goes to the tube library: its Koren model fitted to the curves, a rectifier's perveance to its drop
    function tubeFrom(r, j) {
      const id = r.id;
      if (id.kind === "rectifier") { r.tube = AP().rectifier(id, j); r.problems.push(...r.tube.problems); }
      else {
        const q = Object.assign({}, j, { name: id.name, kind: id.kind }), t = root.AiDatasheet.read(q); r.tube = t; r.tfit = root.AiDatasheet.model(t); r.problems.push(...t.problems);
      }
      const t = r.tube.tube;
      if ((root.TUBE_DATABASE || []).some(q => !q.custom && q.commonName.toLowerCase() === t.commonName.toLowerCase())) { const n = t.commonName + "-DS"; r.problems.push(`${t.commonName} is a built-in tube: this one is named ${n}`); t.commonName = t.nameGost = t.nameWestern = n; }
    }

    // ---- the review card ----
    const fmt = (v, u) => (root.CadLib && root.CadLib.fmtEng ? root.CadLib.fmtEng(v, u) : `${+(+v).toPrecision(3)} ${u || ""}`);
    const row = (a, b) => `<tr><td>${esc(a)}</td><td>${b}</td></tr>`;
    const FROM = { app: ["The app's own", "ps-app"], kicad: ["KiCad's library", "ps-kicad"], drawn: ["Drawn from the datasheet", "ps-drawn"] };
    // a 3D picture of a footprint with its part, made once on a canvas out of sight
    let view = null; const shots = new Map();
    function shot3d(fp) {
      const D3 = root.Board3D; if (!D3 || typeof root.Viewer3D === "undefined" || !fp) return "";
      const key = JSON.stringify([fp.name, fp.pads, fp.body3d]); if (shots.has(key)) return shots.get(key);
      let url = "";
      try {
        if (!view) { const cv = document.createElement("canvas"); cv.style.cssText = "position:fixed;left:-4000px;top:0;width:300px;height:220px;"; cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv); view = new root.Viewer3D(cv, { spin: false }); view.host = cv; }
        else document.body.appendChild(view.host);
        if (view.ok) { view.setScene(D3.preview({ key: "ps", ref: "", type: "part", members: [], fp: Object.assign({}, fp, { name: "LIB:" + fp.name, custom: true }), place: { x: 0, y: 0, rot: 0, side: "F" } }, { tubes: false }), null, true); url = view.png(); }
        view.host.remove();
      } catch (e) { url = ""; }
      shots.set(key, url); return url;
    }
    function fpSvg(f) {
      if (!f || !f.pads.length) return "";
      const [x1, y1, x2, y2] = f.box, w = x2 - x1, h = y2 - y1, s = Math.max(w, h) / 70;
      const pads = f.pads.map(p => { const one = p.num === "1" ? " one" : ""; return (p.shape === "rect" ? `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" class="${p.smd ? "smd" : "pad"}${one}"/>` : `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.w / 2}" ry="${p.h / 2}" class="pad${one}"/>`) + (p.drill ? `<circle cx="${p.x}" cy="${p.y}" r="${p.drill / 2}" class="drill"/>` : "")
        + `<text x="${p.x}" y="${p.y + Math.min(p.w, p.h) * 0.18}" font-size="${Math.min(p.w, p.h, s * 14) * 0.55}" text-anchor="middle" class="num">${esc(p.num)}</text>`; }).join("");
      const silk = (f.silk || []).map(g => (g.t === "line" ? `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>` : `<circle cx="${g.x}" cy="${g.y}" r="${g.r}"/>`)).join("");
      return `<svg class="addpart-fp ps-fp" viewBox="${x1 - s * 2} ${y1 - s * 2} ${w + s * 4} ${h + s * 4}" role="img" aria-label="Footprint ${esc(f.name)}, seen from the top"><g class="silk" stroke-width="${s}">${silk}</g>${pads}</svg>`;
    }
    const figure = (pic, cap, sub) => (pic ? `<figure class="ps-fig"><div>${pic}</div><figcaption>${esc(cap)}${sub ? `<span class="muted">${esc(sub)}</span>` : ""}</figcaption></figure>` : "");
    // the part as it would be placed, a drawing for each unit
    function placedParams(r) {
      const lib = { parts: [], footprints: {} }, made = AP().assemble(r.id, r, r.def, lib); Object.assign(lib.footprints, made.fps);
      return made.part.units.map((u, i) => root.PartLib.params(lib, made.part, i + 1));
    }
    const badge = from => `<span class="ps-from ${FROM[from][1]}">${FROM[from][0]}</span>`;
    function card(r, k) { return r.tube ? tubeCard(r, k) : partCard(r, k); }
    function lists(r) {
      const notes = [r.id.notes].concat(r.notes).filter(Boolean), bad = r.problems.concat(r.symProblems || []);
      return (r.uncertain.length ? `<p class="warn"><b>The AI was unsure of:</b></p><ul class="sf-unsure">${r.uncertain.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "")
        + (bad.length ? `<ul class="warn sf-unsure">${bad.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "") + notes.map(t => `<p class="muted">${esc(t)}</p>`).join("");
    }
    const again = k => `<button class="btn" data-act="ps-again" data-arg="${k}" title="Read the same datasheet again, telling the AI the part number or the kind of part">Read it again as…</button>`;
    function partCard(r, k) {
      const id = r.id, K = r.K, K0 = r.pkgs[r.def], units = placedParams(r), pics = units.slice(0, units.length > 6 ? 4 : 6).map(p => `<img alt="" src="${thumb("part", p, 150, 110, true)}">`).join("");
      const rate = [["vmax", K.fam === "semi" ? (/mos|jf/.test(id.kind) ? "VDS" : /^(npn|pnp)$/.test(id.kind) ? "VCEO" : "VRRM") : "V max", "V"], ["supply_min", "Supply from", "V"], ["supply_max", "Supply to", "V"], ["imax", "I max", "A"], ["pmax", "P max", "W"], ["tjmax", "Tj max", "°C"]].filter(x => id.ratings[x[0]]).map(x => `${x[1]} ${x[2] === "°C" ? Math.round(id.ratings[x[0]]) + " °C" : fmt(id.ratings[x[0]], x[2])}`).join(" · ");
      const pins = AP().pinKeys(K0 ? K0.pkg : id.packages[0]), nums = p => (K0 ? K0.pads[p.key] || p.nums : p.nums).join(", ");
      const model = !r.model ? `<b class="sf-q sf-fair">no model</b>: <span>${esc(r.whyNone || (K.fam === "none" ? "a part of this kind has nothing to simulate" : "the part is not simulated"))}</span>`
        : r.fit ? `<span>SPICE ${esc(r.fit.type)} fitted to the datasheet's typical values</span>: ${r.fit.err.map(e => `${esc(e.what)} ${e.v < 0.1 ? "±0.1" : `±${+e.v.toPrecision(2)}`} ${esc(e.unit)}`).join(", ")} (<b class="sf-q sf-${r.fit.quality}">${r.fit.quality}</b>)`
          : K.fam === "ai" ? `<span>a behavioural subcircuit written by the AI: it reads and finds an operating point in a test circuit</span>` : `<span>a subcircuit written by the app from the datasheet's numbers</span>`;
      const off = c => (c.want ? Math.abs(c.got / c.want - 1) : 0);
      const checks = (r.checks || []).length ? `<table class="ai-fixes ps-checks"><tr><th>Measured on the model</th><th>Datasheet</th><th>Model</th></tr>${r.checks.map(c => `<tr><td>${esc(c.what)}</td><td class="mono">${c.unit ? fmt(c.want, c.unit) : +c.want.toPrecision(3)}</td><td class="mono ${isFinite(c.got) && (off(c) < 0.1 || Math.abs(c.got - c.want) < 0.03) ? "rv-ok" : "rv-warn"}">${!isFinite(c.got) ? "—" : c.unit ? fmt(c.got, c.unit) : +c.got.toPrecision(3)}</td></tr>`).join("")}</table>` : "";
      const pk = r.pkgs.map((p, i) => `<tr><td><label><input type="radio" name="ps-pkg-${k}" data-ps-pkg="${k}:${i}"${i === r.def ? " checked" : ""}${r.saved ? " disabled" : ""}> ${esc(p.label)}</label></td><td class="mono">${esc(p.fp.name)}</td><td>${badge(p.from)}${p.faults.length ? ` <span class="warn">${p.faults.map(esc).join("; ")}</span>` : ""}${p.note ? `<div class="muted">${esc(p.note)}</div>` : ""}</td></tr>`).join("");
      return `<h4>${esc(id.name)} · <span>${esc(K.name)}</span></h4><p class="muted">${esc([id.desc, id.maker].filter(Boolean).join(" · "))}</p>`
        + `<div class="ps-figs">${figure(pics, "Symbol", units.length > 1 ? `${units.length} units${units.length > 6 ? ", the first 4 shown" : ""}` : "")}${K0 ? figure(fpSvg(K0.fp), "Footprint", K0.fp.name) + figure(shot3d(K0.fp) && `<img alt="" src="${shot3d(K0.fp)}">`, "3D body", "") : ""}</div>`
        + `<table class="ai-fixes ds-table">${rate ? row("Ratings", esc(rate)) : ""}${r.value ? row("Value", esc(fmt(r.value, { resistor: "Ω", capacitor: "F", electrolytic: "F", inductor: "H", crystal: "Hz", fuse: "A" }[id.kind])) + (id.full ? ` · ${esc(id.full)}` : "")) : ""}${row("Model", model)}</table>`
        + checks + (r.fit ? `<div class="sf-charts">${r.fit.curves.map(chart).join("")}</div>` : "")
        + (pk ? `<table class="ai-fixes ps-pkgs"><tr><th>Package</th><th>Footprint</th><th>Made from</th></tr>${pk}</table>` : "")
        + `<details class="ps-pins"${pins.length <= 8 ? " open" : ""}><summary>Pins and pads (${pins.length})</summary><div class="ps-pinlist">${pins.map(p => `<span><b>${esc(nums(p))}</b> ${p.name === nums(p) ? "" : esc(p.name)}${p.role && p.role !== p.name.toUpperCase() ? ` <i class="muted">${esc(p.role)}</i>` : ""}</span>`).join("")}</div></details>`
        + lists(r) + ((r.choices || []).length ? `<p class="muted"><span>Other values in this datasheet:</span> ${r.choices.map(esc).join(", ")}</p>` : "")
        + (r.model ? `<details class="sf-model"><summary>The model</summary><pre class="mono">${esc(r.model.text)}</pre></details>` : "")
        + `<p class="muted">Check the pins, the footprint and the ratings against the datasheet before you build with it: they were read by the AI. The model has typical values; your part will differ by its spread.</p>`
        + `<div class="ai-row"><button class="btn primary" data-act="ps-save" data-arg="${k}">${r.saved ? "Place it again" : "Save to My library and place"}</button>${r.saved ? `<button class="btn" data-act="ps-edit" data-arg="${k}" title="Open the part in Parts library…: its drawing, footprints, 3D body and model can be changed there">Edit in Parts library…</button>` : ""}${r.model ? `<button class="btn" data-act="ps-copy" data-arg="${k}">Copy the model</button>` : ""}${r.saved ? "" : again(k)}</div>`;
    }
    // a tube's symbol and socket: drawn while the tube is in the database, which it is only for that long
    function tubePics(t) {
      if (t._pics) return t._pics;
      const SM = root.SpiceModel, db = root.TUBE_DATABASE || [], was = db.find(q => q.commonName === t.commonName); let pic = "";
      try { SM.register(t); pic = thumb("tube", { tube: t.commonName }, 150, 110, true); } catch (e) { pic = ""; }
      finally { const at = db.indexOf(t); if (at >= 0) { if (was) db[at] = was; else db.splice(at, 1); } }
      const fpn = root.BoardCore.socketFor(t), f = fpn && root.BoardCore.footprint(fpn);
      const v = { sym: pic, fpn, fp: f ? Object.assign({}, f, { pads: f.pads.map(p => Object.assign({}, p, { num: String(p.num) })), silk: (f.silk || []).filter(g => g.t === "line" || g.t === "circle") }) : null };
      Object.defineProperty(t, "_pics", { value: v, enumerable: false, configurable: true });
      return v;
    }
    function tubeCard(r, k) {
      const T = r.tube, t = T.tube, f1 = (v, u) => (v ? `${+(+v).toPrecision(4)} ${u}` : "—"), P = tubePics(t), rect = T.kind === "rectifier", fit = r.tfit;
      const params = rect ? `${T.perv.toPrecision(3)} A/V^1.5` : Object.entries(t.koren.Pentode || t.koren.Triode).map(([a, b]) => `${a} ${b}`).join(", ");
      const q = fit ? (fit.r2 >= 0.98 ? "good" : fit.r2 >= 0.93 ? "fair" : "poor") : "";
      const pics = `<div class="ps-figs">${figure(P.sym && `<img alt="" src="${P.sym}">`, "Symbol", "")}${P.fp ? figure(fpSvg(P.fp), "Socket on the board", P.fpn) : ""}</div>`;
      return `<h4>${esc(t.commonName)} · <span>${esc(r.K.name)}</span></h4>` + pics
        + `<table class="ai-fixes ds-table">${row("Type", esc(t.type))}${row("Socket", esc(t.socket || "—") + (t.pinCount ? `, ${t.pinCount} pins` : "") + (P.fpn ? "" : " · <span>no board socket of the app: wire pads</span>"))}${row("Pinout", t.pinout.map(p => `${esc(p.pin)} ${esc(p.sym)}`).join(" · ") || "—")}`
        + row("Heater", `${f1(t.vh, "V")} / ${f1(t.ih, "A")}`) + row("Ratings", rect ? `Va ${f1(t.vaMax, "V")} · I ${f1(t.ikMax, "mA")}` : `Va ${f1(t.vaMax, "V")} · Pa ${f1(t.paMax, "W")} · Ik ${f1(t.ikMax, "mA")}` + (T.kind === "pentode" ? ` · Vg2 ${f1(t.vg2Max, "V")} · Pg2 ${f1(t.limits.pg2, "W")}` : ""))
        + row("Model", rect && T.kin ? `the ${esc(T.kin)}'s <span>(no curve in the datasheet)</span>` : rect ? `<span>a perveance fitted to the plate drop at ${T.points.length} point${T.points.length === 1 ? "" : "s"}</span>` : fit ? `Koren fitted to ${T.points.length} points${T.kind === "pentode" ? ` at Vg2 ${T.vg2} V` : ""}: R² ${fit.r2.toFixed(4)}, RMSE ${fit.rmse.toFixed(2)} mA (<b class="sf-q sf-${q}">${q}</b>)` : `the ${esc(t.custom.like)}'s (too few curve points)`)
        + row("Parameters", `<span class="mono">${esc(params)}</span>`) + `</table>`
        + (rect && T.kin ? "" : rect ? `<div class="sf-charts">${chart({ title: "Plate current against the drop", x: "V (V)", y: "I (A)", pts: T.points.map(p => [p.v, p.ma / 1000]), line: Array.from({ length: 41 }, (_, i) => { const v = i / 40 * Math.max(...T.points.map(p => p.v)) * 1.05; return [v, T.perv * v ** 1.5]; }) })}</div>` : fit ? tubeChart(T) : "")
        + lists(r) + (t.custom.notes ? `<p class="muted">${esc(t.custom.notes)}</p>` : "")
        + `<p class="muted">Check the pinout and ratings against the datasheet before you build with it: they were read by the AI.</p>`
        + `<div class="ai-row"><button class="btn primary" data-act="ps-save" data-arg="${k}">${r.saved ? "Place it again" : "Add to the tube library and place"}</button>${r.saved ? "" : again(k)}</div>`;
    }
    // a curve of the model against the datasheet's points; log axes where the datasheet draws them
    function chart(c) {
      const W = 300, H = 180, L = 44, B = 24, T = 18, floor = c.logy ? Math.min(...c.pts.map(p => p[1])) / 10 : -Infinity;
      const line = c.line.filter(p => p[1] >= floor), all = line.concat(c.pts);
      const tx = v => (c.logx ? Math.log10(v) : v), ty = v => (c.logy ? Math.log10(v) : v);
      const xs = all.map(p => tx(p[0])).filter(isFinite), ys = all.map(p => ty(p[1])).filter(isFinite);
      let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = c.logy ? Math.min(...ys) : Math.min(0, ...ys), y1 = Math.max(...ys);
      if (!(x1 > x0)) x1 = x0 + 1; if (!(y1 > y0)) y1 = y0 + 1;
      const X = v => L + (tx(v) - x0) / (x1 - x0) * (W - L - 8), Y = v => H - B - (ty(v) - y0) / (y1 - y0) * (H - B - T);
      const unit = t => (/\((V|A)\)/.exec(t) || [])[1] || "", lab = (v, t) => fmt(v) + unit(t);
      const inside = p => isFinite(X(p[0])) && isFinite(Y(p[1]));
      let h = `<svg class="pw-chart sf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}: the datasheet's points and the fitted model">`;
      h += `<text class="ax" x="${L}" y="12">${esc(c.title)}</text>`;
      h += `<polyline class="thd" points="${line.filter(inside).map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")}"/>`;
      c.pts.filter(inside).forEach(p => { h += `<circle class="sf-pt" cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="3"/>`; });
      const v = k => (c.logy ? Math.pow(10, k) : k), u = k => (c.logx ? Math.pow(10, k) : k);
      h += `<line class="g1" x1="${L}" y1="${T}" x2="${L}" y2="${H - B}"/><line class="g1" x1="${L}" y1="${H - B}" x2="${W - 8}" y2="${H - B}"/>`;
      h += `<text class="ax" x="${L - 3}" y="${T + 8}" text-anchor="end">${esc(lab(v(y1), c.y))}</text><text class="ax" x="${L - 3}" y="${H - B}" text-anchor="end">${esc(lab(v(y0), c.y))}</text>`;
      h += `<text class="ax" x="${L}" y="${H - 8}">${esc(lab(u(x0), c.x))}</text><text class="ax" x="${W - 8}" y="${H - 8}" text-anchor="end">${esc(lab(u(x1), c.x))}</text>`;
      h += `<text class="ax" x="${(W + L) / 2}" y="${H - 8}" text-anchor="middle">${esc(c.x.replace(/ \(.*\)$/, ""))}${c.logx ? " (log)" : ""}</text></svg>`;
      return h;
    }
    // a tube's plate curves, one for each grid voltage read
    function tubeChart(r) {
      const K = root.TubeSimEngine.Koren, m = r.tube.koren.Pentode || r.tube.koren.Triode;
      const W = 360, H = 200, vaMax = Math.max(...r.points.map(p => p.va)) * 1.05, iaMax = Math.max(...r.points.map(p => p.iaMa)) * 1.1 || 1;
      const X = v => 34 + v / vaMax * (W - 44), Y = i => H - 22 - i / iaMax * (H - 32);
      const vgs = [...new Set(r.points.map(p => p.vg))].sort((a, b) => b - a);
      const cols = ["var(--accent)", "var(--amber)", "#c792ea", "#3fb950", "#ff7b72", "#79c0ff", "#d2a8ff", "#ffa657"];
      let h = `<svg class="pw-chart ds-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Plate curves: the datasheet's points and the fitted model">`;
      vgs.forEach((vg, i) => {
        const c = cols[i % cols.length], pts = [];
        for (let k = 0; k <= 40; k++) { const va = vaMax * k / 40, ia = (r.kind === "pentode" ? K.pentodeIa(va, vg, r.vg2, m) : K.triodeIa(va, vg, m)) * 1000; pts.push(`${X(va).toFixed(1)},${Y(Math.min(ia, iaMax)).toFixed(1)}`); }
        h += `<polyline points="${pts.join(" ")}" style="stroke:${c}"/>`;
        r.points.filter(p => p.vg === vg).forEach(p => { h += `<circle cx="${X(p.va).toFixed(1)}" cy="${Y(p.iaMa).toFixed(1)}" r="2.6" style="fill:${c}"/>`; });
        const last = r.points.filter(p => p.vg === vg).sort((a, b) => b.va - a.va)[0];
        if (last) h += `<text class="ax" x="${Math.min(X(last.va) + 3, W - 30).toFixed(1)}" y="${(Y(last.iaMa) - 3).toFixed(1)}">${vg} V</text>`;
      });
      h += `<text class="ax" x="${W / 2}" y="${H - 4}" text-anchor="middle">Va → ${Math.round(vaMax)} V (dots: datasheet, lines: model)</text><text class="ax" x="4" y="12">${+iaMax.toPrecision(3)} mA</text></svg>`;
      return h;
    }

    // ---- what the card's buttons do ----
    const redraw = (r, k) => { r.entry.html = card(r, k); ai.render(); };
    function save(k) {
      const r = D.found[+k]; if (!r) return;
      try {
        if (r.tube) {
          const t = r.tube.tube; if (!r.saved) { root.SpiceModel.add(t); buildPalette(); }
          r.saved = t.commonName; redraw(r, +k); place("tube", { tube: t.commonName });
          setStatus("ok", `${t.commonName} is in the tube library: click where it goes.`); return;
        }
        let was = false;
        if (!r.saved || !library.get().parts.some(p => p.id === r.saved)) {
          const made = AP().assemble(r.id, r, r.def, library.get());
          was = library.get().parts.some(p => p.name.toLowerCase() === made.part.name.toLowerCase());
          r.saved = library.addPart(made.part, made.fps); redraw(r, +k);
        }
        place("part", library.paramsOf(r.saved, 1));   // (its other units go down with it: cad-app.js otherUnits)
        setStatus("ok", `${r.id.name} ${was ? "replaces the one" : "is"} in My library: click where it goes.`);
      } catch (e) { ai.add({ kind: "error", text: e.message }); }
    }
    function copy(k) {
      const r = D.found[+k]; if (!r || !r.model) return;
      const done = () => setStatus("ok", `${r.id.name}'s model copied`);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(r.model.text).then(done, () => setStatus("warn", "The browser did not let the model be copied: open The model and select it."));
    }
    function pick(el) {
      const [k, i] = el.dataset.psPkg.split(":").map(Number), r = D.found[k]; if (!r || r.saved) return;
      r.def = i; symbolFrom(r); redraw(r, k);
      const at = document.querySelector(`[data-ps-pkg="${k}:${i}"]`); if (at) { at.focus({ preventScroll: true }); at.scrollIntoView({ block: "nearest" }); }
    }

    // ---- the dialog ----
    function open(again) {
      const m = $("psheet-modal"); if (!m) return;
      const r = again && D.found[+again.k];
      D.files = r ? D.lastFiles : null;
      $("psheet-file").value = ""; $("psheet-name").value = r ? r.id.name : ""; $("psheet-kind").value = r && $("psheet-kind").querySelector(`[value="${r.id.kind}"]`) ? r.id.kind : "";
      $("psheet-kept").hidden = !(D.files && D.files.length); $("psheet-kept").textContent = D.files ? `The same file: ${[...D.files].map(f => f.name).join(", ")}` : "";
      m.hidden = false; setTimeout(() => $(r ? "psheet-kind" : "psheet-file").focus(), 0);
    }
    function go() {
      const own = $("psheet-file").files, f = own.length ? [...own] : D.files; if (!f || !f.length) { $("psheet-file").focus(); return; }
      $("psheet-modal").hidden = true; D.lastFiles = f;
      importFiles(f, { name: $("psheet-name").value.trim(), kind: $("psheet-kind").value });
    }
    function init(aiApi) {
      ai = aiApi;
      const bind = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
      bind("menu-ai-partsheet", () => open()); bind("btn-psheet-go", go); bind("btn-psheet-cancel", () => { $("psheet-modal").hidden = true; });
      const m = $("psheet-modal"); if (m) m.addEventListener("keydown", e => { if (e.key === "Escape") m.hidden = true; });
      const sel = $("psheet-kind"); if (sel) sel.innerHTML = `<option value="">Found by itself</option>` + Object.entries(AP().KINDS).filter(([k]) => k !== "other").map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join("");
      const log = $("ai-log"); if (log) log.addEventListener("change", e => { if (e.target.dataset && e.target.dataset.psPkg) pick(e.target); });
      ai.cardAction("ps-save", save); ai.cardAction("ps-copy", copy); ai.cardAction("ps-again", k => open({ k })); ai.cardAction("ps-edit", k => { const r = D.found[+k]; if (r && r.saved) library.open(r.saved); });
    }
    return { init, open, importFiles, save, drawing };
  }
  root.CadPartSheet = CadPartSheet;
})(window);
