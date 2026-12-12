/* =============================================================================
   The user's parts library — the CAD's side (part-lib.js is the data).
   The library lives in this browser (IndexedDB) and travels as a file; the parts panel lists it
   as "My library", and a part placed from it carries its drawing, footprint and model with it.
   The dialog (the panel's Parts library… button): add symbols from KiCad's .kicad_sym files and
   footprints from .kicad_mod files, give a part its designator letter, footprint and SPICE
   model, save the library as a file or open one.
   Depends on: part-lib.js, kicad-import.js, spice-part.js (the Model… dialog), cad-symedit.js (the drawing), cad-fpedit.js (the footprint)
   ============================================================================= */
(function (root) {
  "use strict";
  const DB = "tubecad-library", STORE = "lib", KEY = "main";
  const esc = t => String(t === undefined || t === null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

  function CadLibrary(o) {
    // o: { thumb(type, params, w, h, big), setStatus(kind, text), changed() (the panel is drawn again), place(params), findModel(name, cb(model)) (Add part… looking up only the model) }
    //      sheet: { placed(id) → { n, old } (how many of the part are on the sheet, how many differ from the library), update(id) → n }
    const P = root.PartLib;
    let lib = P.empty(), dbp = null, sel = null, offer = null, find = "";
    const $ = id => document.getElementById(id);

    // ---- storage: one record, the whole library ----
    function db() {
      if (!dbp) dbp = new Promise((res, rej) => {
        if (!root.indexedDB) { rej(new Error("no IndexedDB")); return; }
        const r = root.indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      return dbp;
    }
    async function tx(mode, fn) {
      const d = await db();
      return new Promise((res, rej) => { const t = d.transaction(STORE, mode), r = fn(t.objectStore(STORE)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    }
    let kept = true;
    async function save() {
      try { await tx("readwrite", st => st.put(JSON.parse(P.toFile(lib)), KEY)); kept = true; }
      catch (e) { if (kept) o.setStatus("warn", "This browser would not store the parts library: it stays until the page is closed. Save it as a file."); kept = false; }
    }
    const ready = (async () => { try { const d = await tx("readonly", st => st.get(KEY)); if (d) lib = P.check(d); } catch (e) { /* no storage, or nothing kept yet */ } o.changed(); })();
    function changed() { o.changed(); return save(); }

    // ---- what the parts panel shows ----
    const paramsOf = (part, unit) => P.params(lib, part, unit || 1);
    function entries() {
      return lib.parts.map(p => {
        let cache = null;
        return { g: "My library", label: p.name, value: p.fp ? "" : "no footprint", type: "part", lib: p.id, desc: [p.desc, p.fp ? `Footprint ${p.fp}` : "No footprint yet", p.spice ? `SPICE model ${p.spice.sub}` : "", p.units.length > 1 ? `${p.units.length} units in the package` : ""].filter(Boolean).join("\n"),
          find: `${p.name} ${p.desc} ${p.keywords} library`, get params() { return cache || (cache = paramsOf(p)); } };
      });
    }

    // ---- adding ----
    /** files: [{ name, text }] of .kicad_sym, .kicad_mod, or a library file of this app. Symbol libraries are
        offered for picking (returned as { offer }), footprints and library files are added at once. */
    function read(files) {
      const fps = {}, syms = [], notes = [], others = new Map(), lost = new Map(); let whole = null;
      // every symbol of every symbol file first: a KiCad 10 library is a folder of one-symbol files whose parts extend each other
      files.forEach(f => { if (/\.kicad_sym$/i.test(f.name)) { try { root.KicadImport.rawSymbols(f.text).forEach((v, k) => { if (!others.has(k)) others.set(k, v); }); } catch (e) { /* said below */ } } });
      files.forEach(f => {
        try {
          if (/\.kicad_mod$/i.test(f.name)) { const d = P.footprint(f.text, f.name); fps[d.name] = d; }
          else if (/\.kicad_sym$/i.test(f.name)) P.symbols(f.text, f.name, others).forEach(s => { if (s.missing) lost.set(s.missing, (lost.get(s.missing) || []).concat(s.name)); else syms.push(s); });
          else { const l = P.fromFile(f.text); whole = whole || P.empty(); P.add(whole, l.parts, l.footprints); }
        } catch (e) { notes.push(`${f.name}: ${e.message}`); }
      });
      // a symbol drawn by a parent that was not given is left out, with the file to add
      lost.forEach((names, up) => notes.push(`${names.join(", ")} ${names.length === 1 ? "is" : "are"} drawn by ${up} in KiCad (extends): add ${up}.kicad_sym too, or the whole folder`));
      return { fps, syms, whole, notes };
    }
    function addFiles(files, pickAll) {
      const r = read(files), n = { parts: 0, footprints: 0 };
      if (r.whole) { const a = P.add(lib, r.whole.parts, r.whole.footprints); n.parts += a.parts; n.footprints += a.footprints; }
      if (Object.keys(r.fps).length) n.footprints += P.add(lib, [], r.fps).footprints;
      if (r.syms.length && (pickAll || r.syms.length === 1)) { n.parts += P.add(lib, r.syms.map(s => s.read()), {}).parts; r.syms.length = 0; }
      offer = r.syms.length ? { syms: r.syms, ticked: new Set(), find: "" } : null;
      const said = [n.parts ? `${n.parts} part${n.parts === 1 ? "" : "s"}` : "", n.footprints ? `${n.footprints} footprint${n.footprints === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
      if (said) { o.setStatus("ok", `Parts library: ${said} added.`); changed(); }
      if (r.notes.length) o.setStatus("warn", `Parts library: ${r.notes.join("; ")}`);
      return Object.assign(n, { offered: r.syms.length, notes: r.notes });
    }
    // the most footprints taken in one go: KiCad's whole footprint library is some 14 000 files, far more than a
    // browser's store should hold; a .pretty folder or a maker's ZIP is a few hundred at most
    const MOST = 3000;
    /** What a selection, a folder or a drop holds: [{ name, text }] of its .kicad_sym, .kicad_mod and library files,
        those inside its ZIPs too. list: File objects (a folder's files come with their folders in webkitRelativePath);
        picked: the files were chosen one by one, so a file of another name is taken for a library file of this app. */
    async function gather(list, picked) {
      const out = [], notes = []; let fps = 0, cut = 0;
      const push = f => { if (/\.kicad_mod$/i.test(f.name) && ++fps > MOST) { cut++; return; } out.push(f); };
      for (const f of list) {
        const name = String(f.name || "");
        if (/(^|\/)(__MACOSX|\.[^/]*)\//.test(f.webkitRelativePath || "") || /-backups\//.test(f.webkitRelativePath || "")) continue;
        try {
          if (/\.zip$/i.test(name)) (await P.unzip(await f.arrayBuffer())).forEach(push);
          else if (picked || P.LIB_FILE.test(name) || /\.json$/i.test(name)) push({ name, text: await f.text() });
        } catch (e) { notes.push(`${name}: ${e.message}`); }
      }
      if (cut) notes.push(`only the first ${MOST} footprints were taken (${cut} left out): add one .pretty folder at a time`);
      return { files: out, notes };
    }
    /** Add what a selection, a folder or a drop holds (File objects); what: how to call it when it holds nothing of use */
    async function addFrom(list, what, picked) {
      list = [...list];
      if (list.length > 20) o.setStatus("", `Parts library: reading ${list.length} files…`);
      const g = await gather(list, picked);
      if (!g.files.length) { o.setStatus("warn", g.notes.length ? `Parts library: ${g.notes.join("; ")}` : `Parts library: no KiCad symbol library (.kicad_sym) or footprint (.kicad_mod) in ${what}.`); return { parts: 0, footprints: 0, offered: 0, notes: g.notes }; }
      const n = addFiles(g.files);
      if (g.notes.length) { n.notes = n.notes.concat(g.notes); o.setStatus("warn", `Parts library: ${n.notes.join("; ")}`); }
      render();
      // what was left out is said in the dialog too, over the list (the status bar is under it, easy to miss)
      if (n.notes.length && $("plib-body")) { const p = document.createElement("p"); p.className = "plib-warn"; p.id = "plib-notes"; p.textContent = `⚠ ${n.notes.join("; ")}.`; $("plib-body").prepend(p); }
      return n;
    }
    // the files of what was dropped: files themselves, and every file of the folders (and their folders)
    async function dropped(dt) {
      const entries = [...(dt.items || [])].map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
      if (!entries.length) return [...(dt.files || [])];
      const out = [], file = e => new Promise(res => e.file(res, () => res(null)));
      const all = async r => { const got = []; for (;;) { const part = await new Promise(res => r.readEntries(res, () => res([]))); if (!part.length) return got; got.push(...part); } };
      const walk = async e => { if (out.length > 20000) return; if (e.isFile) { if (P.LIB_FILE.test(e.name) || /\.(zip|json)$/i.test(e.name)) { const f = await file(e); if (f) out.push(f); } } else if (e.isDirectory && !/^(\.|__MACOSX)/.test(e.name) && !/-backups$/.test(e.name)) for (const c of await all(e.createReader())) await walk(c); };
      for (const e of entries) await walk(e);
      return out;
    }
    function takeOffered(names) {
      if (!offer) return 0;
      const take = offer.syms.filter(s => names.has(s.name)), a = P.add(lib, take.map(s => s.read()), {});
      offer = null;
      if (take.length) { sel = (lib.parts.find(p => p.name === take[0].name) || {}).id || sel; o.setStatus("ok", `Parts library: ${a.parts} part${a.parts === 1 ? "" : "s"} added.`); changed(); }
      return a.parts;
    }

    // ---- the dialog ----
    function build() {
      const m = document.createElement("div"); m.className = "modal"; m.id = "plib-modal"; m.hidden = true;
      m.innerHTML = `<div class="modal-box plib">
        <div class="insp-title">Parts library</div>
        <p class="insp-help">Your own parts, kept in this browser: each is a drawing with pins, a footprint and, if you give it one, a SPICE model. Add symbols from KiCad's symbol libraries (<code>.kicad_sym</code>) and footprints from its footprint files (<code>.kicad_mod</code>): pick the files, a whole folder (a <code>.pretty</code> folder, or a library's folder with everything in it) or a ZIP, or drop them here. A part placed on the sheet takes a copy of everything, so the circuit opens anywhere.</p>
        <div class="plib-bar">
          <button class="btn active" id="plib-add" title="KiCad symbol libraries (.kicad_sym) and footprints (.kicad_mod), several at once, or a ZIP of them">Add from KiCad files…</button>
          <button class="btn" id="plib-folder" title="A whole folder at once: a .pretty folder of footprints, or a library's folder with its symbol libraries and footprint folders inside">Add a folder…</button>
          <button class="btn" id="plib-new" title="A part you draw yourself: a box with its pins to start with, then lines, circles, text and pins">New part…</button>
          <button class="btn" id="plib-open" title="Add the parts of a library file saved here or by somebody else">Open a library file…</button>
          <button class="btn" id="plib-save" title="All the parts and footprints as one file, to keep or to pass on">Save as a file</button>
          <input type="file" id="plib-file" multiple accept=".kicad_sym,.kicad_mod,.json,.tubelib,.zip" hidden>
          <input type="file" id="plib-dir" webkitdirectory multiple hidden>
          <span class="insp-help" id="plib-count"></span>
        </div>
        <div id="plib-body"></div>
        <div class="modal-actions"><button class="btn" id="plib-close">Close</button></div>
      </div>`;
      document.body.appendChild(m);
      $("plib-close").onclick = close;
      m.addEventListener("mousedown", e => { if (e.target === m) close(); });
      $("plib-add").onclick = () => { $("plib-file").accept = ".kicad_sym,.kicad_mod,.zip"; $("plib-file").click(); };
      $("plib-folder").onclick = () => $("plib-dir").click();
      $("plib-dir").onchange = async e => { const list = [...e.target.files]; e.target.value = ""; await addFrom(list, "the folder"); };
      // files, folders and ZIPs dropped on the dialog
      const box = m.querySelector(".modal-box");
      box.addEventListener("dragover", e => { if ([...(e.dataTransfer.types || [])].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; box.classList.add("plib-drop"); } });
      box.addEventListener("dragleave", e => { if (!box.contains(e.relatedTarget)) box.classList.remove("plib-drop"); });
      box.addEventListener("drop", async e => { e.preventDefault(); e.stopPropagation(); box.classList.remove("plib-drop"); await addFrom(await dropped(e.dataTransfer), "what was dropped"); });
      $("plib-open").onclick = () => { $("plib-file").accept = ".json,.tubelib"; $("plib-file").click(); };
      $("plib-file").onchange = async e => {
        const list = [...e.target.files]; e.target.value = "";
        await addFrom(list, "the files", true);
      };
      $("plib-new").onclick = () => {
        offer = null;
        let name = "New part"; for (let k = 2; lib.parts.some(x => x.name.toLowerCase() === name.toLowerCase()); k++) name = `New part ${k}`;
        P.add(lib, [P.blank(name)], {}); sel = lib.parts.find(x => x.name === name).id; changed(); render(); draw(sel);
      };
      $("plib-save").onclick = () => {
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([P.toFile(lib, "My parts")], { type: "application/json" })); a.download = "my-parts.tubelib";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      };
    }
    // the symbol editor on a part's drawing (cad-symedit.js)
    function draw(id) {
      const p = lib.parts.find(x => x.id === id); if (!p) return;
      root.SymbolEditor.open(p.name, p.units, units => { p.units = units; if (p.spice) { const ids = new Set(units.flatMap(u => u.pins.map(q => q.id))); p.spice.map = (p.spice.map || []).map(m => (m === "0" || ids.has(m) ? m : "")); } if (p.fp && P.unmatched(p, lib.footprints[p.fp]).length && P.best(p, lib.footprints)) p.fp = P.best(p, lib.footprints); changed(); render(); });
    }
    // the footprint editor (cad-fpedit.js) on a part's footprint, or on a new one made for its pins
    function footprintOf(id, fresh) {
      const p = lib.parts.find(x => x.id === id); if (!p) return;
      const was = !fresh && p.fp && lib.footprints[p.fp] ? p.fp : "", nums = [...new Set(p.units.flatMap(u => u.pins.map(q => String(q.num || q.id))))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      let name = p.name; for (let k = 2; !was && lib.footprints[name]; k++) name = `${p.name} ${k}`;
      root.FootprintEditor.open(was ? lib.footprints[was] : P.fpFor(p, name), f => { P.fpStore(lib, f, was); p.fp = f.name; changed(); render(); },
        { pins: nums, taken: Object.keys(lib.footprints).filter(k => k !== was), used: was ? lib.parts.filter(x => x.fp === was).length : 0 });
    }
    function close() { const m = $("plib-modal"); if (m) m.hidden = true; offer = null; }
    function open(id) {
      if (!$("plib-modal")) build();
      if (id) sel = id;
      $("plib-modal").hidden = false; render();
    }
    // a footprint as a small picture: pads, silkscreen, holes
    function fpSvg(f) {
      const [x1, y1, x2, y2] = f.box, w = Math.max(x2 - x1, 1), h = Math.max(y2 - y1, 1), s = Math.max(w, h) / 80;
      const pads = f.pads.map(p => (p.shape === "rect" ? `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" class="${p.smd ? "smd" : "pad"}"/>` : `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.w / 2}" ry="${p.h / 2}" class="${p.smd ? "smd" : "pad"}"/>`) + (p.drill ? `<circle cx="${p.x}" cy="${p.y}" r="${p.drill / 2}" class="drill"/>` : "")).join("");
      const silk = (f.silk || []).map(g => (g.t === "line" ? `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>` : `<circle cx="${g.x}" cy="${g.y}" r="${g.r}"/>`)).join("");
      const holes = (f.holes || []).map(q => `<circle cx="${q.x}" cy="${q.y}" r="${q.d / 2}" class="drill"/>`).join("");
      return `<svg class="plib-fp" viewBox="${x1 - s * 4} ${y1 - s * 4} ${w + s * 8} ${h + s * 8}" role="img" aria-label="Footprint ${esc(f.name)}"><g class="silk" stroke-width="${s}">${silk}</g>${pads}${holes}</svg>`;
    }
    function renderOffer() {
      const q = offer.find.toLowerCase().split(/\s+/).filter(Boolean), shown = offer.syms.filter(s => q.every(w => `${s.name} ${s.desc} ${s.keywords}`.toLowerCase().includes(w)));
      $("plib-body").innerHTML = `<div class="plib-offer">
        <div class="plib-bar"><b>${offer.syms.length} symbols found: tick the ones to add</b><input type="search" id="plib-ofind" placeholder="Find…" value="${esc(offer.find)}">
          <button class="btn active" id="plib-take">Add the ticked (${offer.ticked.size})</button><button class="btn" id="plib-all" title="Every symbol found">Add all ${offer.syms.length}</button><button class="btn" id="plib-skip">Cancel</button></div>
        <div class="plib-olist">${shown.slice(0, 400).map(s => `<label><input type="checkbox" value="${esc(s.name)}" ${offer.ticked.has(s.name) ? "checked" : ""}><b>${esc(s.name)}</b><span>${esc(s.desc || "")}</span></label>`).join("") || `<p class="muted">Nothing found.</p>`}
        ${shown.length > 400 ? `<p class="muted">First 400 of ${shown.length}: type in Find to narrow it down.</p>` : ""}</div></div>`;
      const f = $("plib-ofind");
      f.oninput = () => { offer.find = f.value; const at = f.selectionStart; renderOffer(); const g = $("plib-ofind"); g.focus(); g.setSelectionRange(at, at); };
      $("plib-body").querySelectorAll(".plib-olist input").forEach(c => { c.onchange = () => { if (c.checked) offer.ticked.add(c.value); else offer.ticked.delete(c.value); $("plib-take").textContent = `Add the ticked (${offer.ticked.size})`; }; });
      $("plib-take").onclick = () => { takeOffered(offer.ticked); render(); };
      $("plib-all").onclick = () => { takeOffered(new Set(offer.syms.map(s => s.name))); render(); };
      $("plib-skip").onclick = () => { offer = null; render(); };
    }
    function render() {
      if (!$("plib-modal") || $("plib-modal").hidden) return;
      const nf = Object.keys(lib.footprints).length;
      $("plib-count").textContent = `${lib.parts.length} part${lib.parts.length === 1 ? "" : "s"}, ${nf} footprint${nf === 1 ? "" : "s"}`;
      $("plib-save").disabled = !lib.parts.length && !nf;
      if (offer) { renderOffer(); return; }
      if (!lib.parts.length) {
        $("plib-body").innerHTML = `<p class="plib-empty">No parts yet. Press <b>Add from KiCad files…</b> and choose a symbol library, for instance <code>Amplifier_Operational.kicad_sym</code> from KiCad's own libraries, and the footprints the parts need. Or press <b>New part…</b> and draw one.${nf ? ` ${nf} footprint${nf === 1 ? " is" : "s are"} waiting for their parts.` : ""}</p>`;
        return;
      }
      if (!lib.parts.some(p => p.id === sel)) sel = lib.parts[0].id;
      const q = find.toLowerCase().split(/\s+/).filter(Boolean), list = lib.parts.filter(p => q.every(w => `${p.name} ${p.desc} ${p.keywords}`.toLowerCase().includes(w)));
      const p = lib.parts.find(x => x.id === sel), fits = P.fits(p, lib.footprints), others = Object.keys(lib.footprints).filter(k => !fits.includes(k)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const fp = p.fp && lib.footprints[p.fp], miss = P.unmatched(p, fp), pins = p.units.reduce((n, u) => n + u.pins.length, 0), unused = P.unused(lib);
      const um = P.unitMaps(p), many = p.units.length > 1;
      const on = (o.sheet && o.sheet.placed(p.id)) || { n: 0, old: 0 };
      $("plib-body").innerHTML = `<div class="plib-grid">
        <div class="plib-left"><input type="search" id="plib-find" placeholder="Find a part…" value="${esc(find)}">
          <div class="plib-list" role="listbox" aria-label="Parts">${list.map(x => `<button type="button" role="option" aria-selected="${x.id === sel}" class="${x.id === sel ? "on" : ""}" data-id="${esc(x.id)}"><b>${esc(x.name)}</b><span>${esc(x.fp || "no footprint")}</span></button>`).join("") || `<p class="muted">Nothing found.</p>`}</div>
          ${unused.length ? `<button class="btn" id="plib-clean" title="Footprints no part uses: ${esc(unused.slice(0, 12).join(", "))}${unused.length > 12 ? "…" : ""}">Remove ${unused.length} unused footprint${unused.length === 1 ? "" : "s"}</button>` : ""}</div>
        <div class="plib-right">
          <div class="plib-pics"><div class="plib-sym">${p.units.map((u, i) => `<img alt="Unit ${i + 1}" src="${o.thumb("part", paramsOf(p, i + 1), 150, 110, true)}">`).join("")}</div>${fp ? fpSvg(fp) : `<div class="plib-nofp">No footprint</div>`}</div>
          <div class="plib-form">
            <span>Name</span><input type="text" id="plib-name" value="${esc(p.name)}">
            <span title="The letters of its designator on the sheet: DA1, VT3, X2">Designator</span><input type="text" id="plib-prefix" maxlength="4" value="${esc(p.prefix)}">
            <span>Description</span><input type="text" id="plib-desc" value="${esc(p.desc)}">
            <span title="The pads on the board. A pin goes to the pad of its number.">Footprint</span><div class="plib-fprow"><select id="plib-fp"><option value="">None: a row of pads on the board</option>${fits.length ? `<optgroup label="Fit this part">${fits.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join("")}</optgroup>` : ""}${others.length ? `<optgroup label="Other footprints">${others.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join("")}</optgroup>` : ""}</select><button class="btn" id="plib-fpedit" title="Change this footprint: pads, holes, silkscreen. Every part that uses it follows."${fp ? "" : " disabled"}>Edit…</button><button class="btn" id="plib-fpnew" title="Draw a footprint for this part: a usual package from a few numbers, or pad by pad">Draw…</button></div>
            <span title="How the part is simulated">SPICE model</span><div class="plib-model"><span>${p.spice ? esc(p.spice.sub) + (um && p.units.length > 1 ? (um.pack ? ": one model for the whole package" : `: one for each of units ${Object.keys(um.maps).map(k => String.fromCharCode(64 + +k)).join(", ")}`) : "") : "none: left out of the simulation"}</span><button class="btn" id="plib-model">Model…</button>${p.spice ? `<button class="btn" id="plib-nomodel">Remove</button>` : o.findModel ? `<button class="btn" id="plib-findmodel" title="Look ${esc(p.name)} up in the public KiCad SPICE library, as Add part… does, and give the model's pins to this part's pins">Find ${esc(p.name)}'s model online…</button>` : ""}</div>
          </div>
          ${(p.pkgs || []).length > 1 ? `<p class="insp-help plib-pkgs" title="The packages the part comes in (Add part…): a placed part changes package in its inspector, keeping its drawing and wires. The Footprint above is the default.">Packages: ${p.pkgs.map(k => `${esc(k.label)}${k.fp === p.fp ? " (default)" : ""}`).join(" · ")}${p.provenance === "ai" ? " · model AI fitted" : ""}</p>` : ""}
          <p class="insp-help">${pins} pin${pins === 1 ? "" : "s"}${p.units.length > 1 ? ` in ${p.units.length} units` : ""}${p.src ? ` · from ${esc(p.src)}` : ""}${p.fpHint ? ` · KiCad names the footprint ${esc(p.fpHint)}` : p.filters ? ` · KiCad's footprints for it: ${esc(p.filters)}` : ""}</p>
          ${miss.length ? `<p class="plib-warn">⚠ The footprint has no pad ${miss.length === 1 ? "number" : "numbers"} ${esc(miss.slice(0, 12).join(", "))}${miss.length > 12 ? "…" : ""}: ${miss.length === 1 ? "that pin stays" : "those pins stay"} unconnected on the board.</p>` : ""}
          ${on.old ? `<p class="plib-warn plib-stale">${on.old === 1 ? "1 of this part on the sheet was" : `${on.old} of this part on the sheet were`} placed before your changes. <button class="btn" id="plib-update" title="The drawing, footprint and model of the ones on the sheet become the library's. Their values and wires stay; a wire to a pin that moved has to be joined again. One Undo takes it back.">Update ${on.old === 1 ? "it" : "them"}</button></p>` : on.n ? `<p class="insp-help plib-onsheet">${on.n} on the sheet, up to date.</p>` : ""}
          <div class="plib-bar"><button class="btn active" id="plib-place" title="Close and place it on the sheet">Place on the sheet</button><button class="btn" id="plib-draw" title="Change the drawing and the pins: lines, rectangles, circles, text, pins, units">Edit drawing…</button><button class="btn" id="plib-copy" title="A second part with the same drawing, footprint and model, to change">Duplicate</button><button class="btn" id="plib-del">Delete the part</button></div>
        </div></div>`;
      $("plib-fp").value = p.fp || "";
      const f = $("plib-find");
      f.oninput = () => { find = f.value; const at = f.selectionStart; render(); const g = $("plib-find"); g.focus(); g.setSelectionRange(at, at); };
      $("plib-body").querySelectorAll(".plib-list button").forEach(b => { b.onclick = () => { sel = b.dataset.id; render(); }; });
      const set = (id, fn) => { $(id).onchange = () => { fn($(id).value.trim()); changed(); render(); }; };
      set("plib-name", v => { if (v && !lib.parts.some(x => x !== p && x.name.toLowerCase() === v.toLowerCase())) p.name = v; });
      set("plib-prefix", v => { p.prefix = v.replace(/[^A-Za-zА-Яа-я]/g, "").toUpperCase() || "U"; });
      set("plib-desc", v => { p.desc = v; });
      set("plib-fp", v => { p.fp = v; });
      if ($("plib-clean")) $("plib-clean").onclick = () => { unused.forEach(k => delete lib.footprints[k]); changed(); render(); };
      // the Model… dialog over this part's pins, with a model in it (its own, one found online) or empty to paste one
      const model = (given, roles) => root.SpicePart.open(given,
        r => { p.spice = { text: r.text, sub: r.sub, map: r.map }; changed(); render(); }, { pins: p.units.flatMap((u, k) => u.pins.map(q => ({ id: q.id, name: q.name || "", unit: many ? String.fromCharCode(65 + k) : "" }))),
          note: many ? "A model of one amplifier: give its pins to unit A and the supply pins where they are; every unit drawn like A gets its own. A model of the whole package: give its pins to all the units." : "", roles });
      if ($("plib-model")) $("plib-model").onclick = () => model(p.spice ? { text: p.spice.text, sub: p.spice.sub, name: p.spice.sub, sym: "own", map: p.spice.map } : null);
      if ($("plib-findmodel")) $("plib-findmodel").onclick = () => o.findModel(p.name, m => model({ text: m.text, sub: m.sub, name: m.sub, sym: "own" }, m.roles));
      if ($("plib-nomodel")) $("plib-nomodel").onclick = () => { delete p.spice; changed(); render(); };
      if ($("plib-update")) $("plib-update").onclick = () => { const n = o.sheet.update(p.id); o.setStatus("ok", `${p.name}: ${n} part${n === 1 ? "" : "s"} on the sheet updated from the library.`); render(); };
      $("plib-draw").onclick = () => draw(p.id);
      $("plib-fpedit").onclick = () => footprintOf(p.id, false);
      $("plib-fpnew").onclick = () => footprintOf(p.id, true);
      $("plib-copy").onclick = () => {
        const q = JSON.parse(JSON.stringify(p)); q.id = ""; q.src = `a copy of ${p.name}`;
        let name = `${p.name} copy`; for (let k = 2; lib.parts.some(x => x.name.toLowerCase() === name.toLowerCase()); k++) name = `${p.name} copy ${k}`;
        q.name = name; P.add(lib, [q], {}); sel = lib.parts.find(x => x.name === name).id; changed(); render();
      };
      $("plib-del").onclick = () => {
        // the ones on the sheet hold a copy of everything: they stay as they are, and the status says so
        const n = on.n; P.remove(lib, p.id); sel = null; changed(); render();
        o.setStatus("ok", n ? `${p.name} is deleted from the library; the ${n} on the sheet keep${n === 1 ? "s" : ""} ${n === 1 ? "its" : "their"} own copy.` : `${p.name} is deleted from the library.`);
      };
      $("plib-place").onclick = () => { close(); o.place(paramsOf(p)); };
    }

    return {
      // a part made elsewhere (Add part…): into the library with its footprint (one of that name already here stays); returns its id
      // fp: one footprint, or { name: footprint } for a part with several packages; a footprint of a name already here stays
      addPart(part, fp) { const all = fp && Array.isArray(fp.pads) ? { [fp.name]: fp } : fp || {}; P.add(lib, [part], Object.fromEntries(Object.entries(all).filter(([k]) => !lib.footprints[k]))); const q = lib.parts.find(x => x.name.toLowerCase() === String(part.name).toLowerCase()); changed(); return q ? q.id : null; },
      ready, open, close, entries, addFiles, addFrom, gather, draw, footprintOf, differs: params => P.differs(lib, params), refreshed: params => P.refreshed(lib, params), takeOffered: names => takeOffered(new Set(names)),
      get: () => lib, part: id => lib.parts.find(p => p.id === id) || null, paramsOf: (id, unit) => { const p = lib.parts.find(x => x.id === id); return p ? paramsOf(p, unit) : null; },
      offered: () => (offer ? offer.syms.map(s => s.name) : []),
      clear() { lib = P.empty(); sel = null; return changed(); }
    };
  }
  root.CadLibrary = CadLibrary;
})(typeof window !== "undefined" ? window : globalThis);
