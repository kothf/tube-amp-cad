/* The Board window's side panels: the parts list (search, unplaced parts, the pour round the parts),
   the inspector of whatever is selected (part, track, via, text, hole, pour, keep-out, several), the
   rule-check list and the layers panel, all redrawn by renderPanels() after each change. */
(function (root) {
  "use strict";
  // app: what this part needs from board-app.js; returns what board-app.js uses of it
  root.BoardPanels = function (app) {
    const { $, B, cons, dimui, toggleMount, CHECK_NAMES, LAYER_INFO, NOTE, S, alignParts, boardShape, centerOn, centreOnSheet, classOf, commit, defaultNet, deleteSel, errors, esc, fit, groundPlane, highlightNet, isLocked, isSel, kv, lockSel, lockedNote, moveOnSheet, netName, netOfTrack, onBoardKeys, onSheet, openRules, openSetup, partPreview, pourAround, render, selItems, selectPart, setLayer, showY, trackWidth } = app;
    // after Place all: the placed parts spread into the room the board has, held near where they landed (BoardPlace.spread)
    function spreadPlaced(keys) {
      if (!root.BoardPlace) return;
      try { root.BoardPlace.spread(S.board, B.model(S.board, S.netlist), keys, { clr: S.clr, hv: S.hv, netlist: S.netlist, conn: S.conn, wire: 0.3, anchor: 0.5 }); } catch (e) { console.warn("spread", e); }
    }
    function renderPanels() {
      const host = $("parts"), M = S.model;
      if (!M) { host.innerHTML = `<p class="help">The parts arrive from the Circuit CAD.</p>`; $("parts-count").textContent = ""; }
      else {
        const unplaced = new Set(S.drc.filter(d => d.kind === "unplaced").map(d => d.msg.split(" ")[0]));
        const row = g => `<button class="item${isSel("part", g.key) ? " active" : ""}" data-key="${esc(g.key)}" title="${esc(g.ref)} ${esc(g.value || "")} · ${esc(g.fp ? g.fp.name : "")}"><span>${esc(g.ref)}</span><em>${esc(g.value || (g.fp ? g.fp.name : ""))}</em></button>`;
        const q = (S.find || "").trim().toLowerCase(), hit = g => !q || [g.ref, g.value, g.fp && g.fp.name].some(t => String(t || "").toLowerCase().includes(q));
        // an exact reference first, then references that start with it, then anything that contains it
        const rank = g => { const r = g.ref.toLowerCase().replace(/'+$/, ""); return !q ? 0 : r === q ? 0 : r.startsWith(q) ? 1 : 2; };
        const on = M.parts.filter(g => !unplaced.has(g.ref) && hit(g)).sort((a, b) => rank(a) - rank(b)), off = M.parts.filter(g => unplaced.has(g.ref) && hit(g)).sort((a, b) => rank(a) - rank(b));
        host.innerHTML = (q && !on.length && !off.length ? `<p class="help">No part matches “${esc(S.find)}”.</p>` : "") + (off.length ? `<button class="btn" id="btn-arrange" style="width:100%;margin:2px 0 6px" title="Put the parts waiting below the board where they sit in the schematic (the schematic's extent mapped onto the board), each in the free spot nearest its place: a starting point that follows the signal">Place all on the board</button><h2>To place <small>${off.length}</small></h2>${off.map(row).join("")}` : "") + `<h2>On the board <small>${on.length}</small></h2>${on.map(row).join("")}`;
        $("parts-count").textContent = `${M.parts.length}`;
        host.querySelectorAll(".item").forEach(b => b.addEventListener("click", () => { const g = M.parts.find(x => x.key === b.dataset.key); selectPart(g); centerOn(g.place.x, g.place.y); renderPanels(); }));
        const ab = $("btn-arrange");
        if (ab) ab.onclick = () => { const left = B.arrange(S.board, M, off.map(g => g.key), S.netlist); spreadPlaced(off.map(g => g.key)); commit(left ? `${left} part${left > 1 ? "s" : ""} did not fit: make the board larger` : `Placed ${off.length} parts where they sit in the schematic, so the signal runs across the board as on the sheet`); fit(); };
      }
      renderInspector();
      const dh = $("drc"), list = S.drc.slice().sort((a, b) => NOTE.includes(a.kind) - NOTE.includes(b.kind) || String(a.kind).localeCompare(String(b.kind)));
      $("drc-count").textContent = list.length ? String(list.length) : "";
      // grouped by kind once the list grows: errors first, then warnings
      const KN = { ...CHECK_NAMES, damaged: "Damaged file", unplaced: "Parts not placed", check: "To check", short: "Shorts", edge: "Board edge" }, grouped = list.length > 6;
      let lastK = null;
      dh.innerHTML = list.length ? list.slice(0, 200).map((d, i) => {
        const head = grouped && d.kind !== lastK ? `<div class="drc-group"><span>${esc(KN[d.kind] || d.kind)}</span><span>${list.filter(x => x.kind === d.kind).length}</span></div>` : ""; lastK = d.kind;
        return head + `<button class="drc ${NOTE.includes(d.kind) && d.kind !== "unplaced" ? "check" : d.kind}" data-i="${i}" title="Click: show it on the board">${esc(d.msg)}${d.between ? ` <span class="help">(${esc(d.between.join(" – "))})</span>` : ""}</button>`;
      }).join("") : `<p class="help">${M ? "No problems." : ""}</p>`;
      // what the last routing run found would help it finish (while connections are open)
      if (S.tips && S.tips.length && S.conn && S.conn.unrouted) dh.insertAdjacentHTML("afterbegin", `<div class="tips" id="route-tips"><b>To finish routing</b><ul>${S.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>`);
      dh.querySelectorAll(".drc").forEach(b => b.addEventListener("click", () => { const d = list[+b.dataset.i]; if (S.view.scale < 8) S.view.scale = 8; centerOn(d.x, d.y); }));
      renderLayers(); renderNets();
    }
    // nets: class, pads, connections still to route, routed length; click to highlight
    function renderNets() {
      const host = $("nets"), M = S.model;
      if (!M || !S.conn) { host.innerHTML = `<p class="help">The nets arrive from the Circuit CAD.</p>`; $("nets-count").textContent = ""; return; }
      const nets = [...new Set(M.pads.filter(p => p.net !== null).map(p => p.net))], todo = {}, len = {};
      S.conn.rats.forEach(r => { todo[r.net] = (todo[r.net] || 0) + 1; });
      S.board.tracks.forEach((t, i) => { const n = netOfTrack(i); if (n === null) return; for (let k = 0; k + 1 < t.pts.length; k++) len[n] = (len[n] || 0) + Math.hypot(t.pts[k + 1][0] - t.pts[k][0], t.pts[k + 1][1] - t.pts[k][1]); });
      const pour = new Set(S.fills.filter(f => !f.tear).map(f => f.net));
      const rows = nets.map(n => ({ n, name: netName(n), cls: classOf(n), pads: M.pads.filter(p => p.net === n).length, todo: todo[n] || 0, len: len[n] || 0, I: (S.amps || {})[n] || 0 }))
        .filter(r => (r.pads > 1 || r.len) && (!(S.find || "").trim() || r.name.toLowerCase().includes(S.find.trim().toLowerCase()))).sort((a, b) => (b.todo > 0) - (a.todo > 0) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      // nets in a differential pair or a length group show their routed length
      const R = S.board.rules, lenTag = r => {
        const pr = B.pairOf(r.name, R), g = (R.lengths || []).find(g => g.nets.includes(r.name));
        return pr || g ? ` <small class="help" title="Routed length; ${pr ? `pair with ${esc(pr.partner)}, skew ${pr.skew} mm` : `length group "${esc(g.name)}", ± ${g.tol} mm`}">${r.len.toFixed(2)} mm · ${pr ? `pair ${esc(pr.partner)}` : esc(g.name)}</small>` : "";
      };
      $("nets-count").textContent = String(rows.length);
      host.innerHTML = `<p class="help">Click a net to highlight it (again: off), or point at a pad and press the key left of 1 (\`).</p>` + rows.map(r => `<button class="net${r.n === S.netHL ? " active" : ""}" data-n="${esc(r.n)}" title="${esc(r.name)}: ${r.pads} pads, ${r.len.toFixed(1)} mm of track${pour.has(r.n) ? ", copper pour" : ""}${r.I ? `, ${B.fmtA(r.I)} DC: ${B.currentWidth(r.I, S.board.rules, S.board.stackup)} mm wide at least` : ""}">
        <span class="nm">${esc(r.name)}${r.I >= 0.001 ? ` <small class="help">${B.fmtA(r.I)}</small>` : ""}${lenTag(r)}</span><span class="cls cls-${r.cls}">${r.cls}</span><span class="${r.todo ? "todo" : "done"}">${r.todo ? `${r.todo} to route` : pour.has(r.n) ? "pour ✓" : "✓"}</span></button>`).join("");
      host.querySelectorAll(".net").forEach(b => b.addEventListener("click", () => { const n = isNaN(+b.dataset.n) ? b.dataset.n : +b.dataset.n; highlightNet(n); }));
    }
    // layers: colour, visibility, active copper layer (click its name), "only" shows that layer alone
    function renderLayers() {
      const lh = $("layers");
      const CU = B.copperOf(S.board);
      lh.innerHTML = LAYER_INFO.filter(([k]) => !/^In\d\.Cu$/.test(k) || CU.includes(k)).map(([k, t, c]) => `<div class="layer${k === S.layer ? " active" : ""}" data-l="${k}"><input type="checkbox" ${S.show[k] ? "checked" : ""} aria-label="Show ${t}"><span class="sw" style="background:${c}"></span><span class="nm" title="${k.endsWith("Cu") ? "Make it the active layer for new tracks (V)" : t}">${t}</span>${k === S.layer ? `<span class="tag">active</span>` : "<span></span>"}<button class="solo" title="Show only this layer (again: show all)">only</button></div>`).join("");
      lh.querySelectorAll(".layer").forEach(row => {
        const k = row.dataset.l;
        row.querySelector("input").addEventListener("change", e => { S.show[k] = e.target.checked; render(); });
        row.querySelector(".nm").addEventListener("click", () => { if (k.endsWith("Cu")) { S.show[k] = true; setLayer(k); } });
        row.querySelector(".solo").addEventListener("click", () => {
          const only = LAYER_INFO.every(([j]) => S.show[j] === (j === k));
          LAYER_INFO.forEach(([j]) => { S.show[j] = only ? true : j === k; });
          if (!only && k.endsWith("Cu")) setLayer(k); else { renderLayers(); render(); }
        });
      });
    }
    function field(label, value, onSet, type) {
      const row = document.createElement("div"); row.className = "row";
      row.innerHTML = `<span>${label}</span>`;
      let el;
      // (an option's third element puts it under that heading, an <optgroup>)
      if (Array.isArray(type)) { el = document.createElement("select"); const grp = {}; type.forEach(([v, t, g]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; if (g) { if (!grp[g]) { grp[g] = document.createElement("optgroup"); grp[g].label = g; el.appendChild(grp[g]); } grp[g].appendChild(o); } else el.appendChild(o); }); el.value = String(value); el.addEventListener("change", () => onSet(el.value)); }
      else { el = document.createElement("input"); el.value = value; el.addEventListener("change", () => { const n = type === "text" ? el.value : parseFloat(String(el.value).replace(",", ".")); if (type !== "text" && !isFinite(n)) { el.classList.add("invalid"); return; } onSet(n); }); el.addEventListener("keydown", e => { if (e.key === "Enter") el.blur(); }); }
      row.appendChild(el); return row;
    }
    // the board's copper layers for a Layer field (signal: only the ones tracks may run on)
    const cuOpts = signal => (signal ? B.routeLayers(S.board) : B.copperOf(S.board)).map(L => [L, `${B.layerName(L)} copper${B.isPlane(S.board, L) ? ` (${B.innerOf(S.board, L).net} plane)` : ""}`]);
    const lockField = o => field("Position", o.locked ? "locked" : "free", v => { if (v === "locked") o.locked = true; else delete o.locked; commit(); }, [["free", "Free"], ["locked", "Locked (L)"]]);
    // SMD: the parts' surface-mount versions (their default SMD footprint) or back to through-hole.
    // Parts that stay through-hole (valves, transformers, power cases) leave it off and greyed.
    function smdField(gs) {
      const can = gs.filter(g => g.smdFp), on = can.filter(g => B.isSmd(S.board.parts[g.key].fp));
      const row = document.createElement("div"); row.className = "row";
      row.innerHTML = `<span>SMD${gs.length > 1 && can.length ? ` <small class="help">${can.length} of ${gs.length} can be</small>` : ""}</span>`;
      const lab = document.createElement("label"), el = document.createElement("input");
      lab.style.cssText = "display:flex;align-items:center;gap:6px"; el.type = "checkbox"; el.style.width = "auto";
      el.checked = can.length > 0 && on.length === can.length; el.indeterminate = on.length > 0 && on.length < can.length; el.disabled = !can.length;
      lab.title = can.length ? "Surface-mount: pads on the part's side only (no holes), the SMD package's 3D model, paste layers and a placement file in the Gerbers" : "This part has no SMD version here: it stays through-hole";
      lab.appendChild(el); lab.appendChild(document.createTextNode(can.length ? "surface-mount" : "through-hole only"));
      el.addEventListener("change", () => {
        can.forEach(g => { const bp = S.board.parts[g.key]; if (el.checked !== B.isSmd(bp.fp)) bp.fp = el.checked ? g.smdFp : g.defaultFp; });
        commit(`${can.length > 1 ? can.length + " parts" : can[0].ref}: ${el.checked ? "SMD" : "through-hole"}${el.checked ? " — check the tracks to them: SMD pads are on the part's side only" : ""}`);
      });
      row.appendChild(lab); return row;
    }
    // Mounting of axial resistors: Horizontal (lying down) | Vertical (standing up; Shift+V). Only for
    // the parts on an AXIAL footprint; the pads, silkscreen, courtyard and 3D model follow from the body.
    function mountField(gs) {
      const can = gs.filter(g => B.canStand(S.board.parts[g.key].fp)); if (!can.length) return null;
      const on = can.filter(g => S.board.parts[g.key].mount === "V"), mixed = on.length && on.length < can.length;
      const row = field(`Mounting${gs.length > 1 ? ` <small class="help">${can.length} of ${gs.length}</small>` : ""}`, mixed ? "" : on.length ? "V" : "H", v => { if (v) toggleMount(can.map(g => g.key), v); },
        (mixed ? [["", "Mixed"]] : []).concat([["H", "Horizontal (lying down)"], ["V", "Vertical (standing up)"]]));
      row.title = "Horizontal: the body lies between its pads. Vertical: it stands on pad 1 with the top lead bent down to pad 2; the lead spacing, silkscreen, courtyard and height come from the body and lead sizes (Shift+V swaps)";
      return row;
    }
    // The part number's result (the BOM's Part number, mpn.js) and the body's size: what the number
    // says, or the footprint's standard size, overridden here by hand (bp.body; empty: back to it)
    function partNoField(h, g, bp) {
      const pn = g.mpn, std = root.Board3D && root.Board3D.standardBody(bp.fp);
      if (pn) {
        const other = g.mpnFp && bp.fp !== g.mpnFp;
        h.insertAdjacentHTML("beforeend", `<p class="help${pn.warn.length || other ? " warn" : ""}" id="pn-note">Part number <b>${esc(g.members[0].params.partno)}</b>: ${esc(root.PartNo.describe(pn))}${pn.warn.map(w => " · " + esc(w)).join("")}${other ? ` · it names ${esc(g.mpnFp)} <button class="btn" id="pn-use" style="padding:0 6px">Use it</button>` : ""}</p>`);
        const use = $("pn-use"); if (use) use.onclick = () => { bp.fp = g.mpnFp; commit(`${g.ref}: ${g.mpnFp}, as its part number names`); };
      }
      if (!std) return;
      const stand = std.kind === "axial" && g.fp && g.fp.vert;
      if (stand) Object.assign(std, { lead: g.fp.vert.d, bend: g.fp.vert.R });
      const KEYS = stand ? [["l", "Body length"], ["d", "Body Ø"], ["lead", "Lead Ø"], ["bend", "Bend radius"]] : std.kind === "axial" ? [["l", "Body length"], ["d", "Body Ø"]] : std.kind === "box" ? [["l", "Body length"], ["w", "Body width"], ["h", "Body height"]] : [["d", "Can Ø"], ["h", "Can height"]];
      const now = { ...std, ...(g.body || {}), ...(bp.body || {}) }, from = k => (bp.body && bp.body[k] > 0 ? "set here" : g.body && g.body[k] > 0 ? "part number" : "standard");
      const row = document.createElement("div"); row.className = "row body-size";
      row.innerHTML = `<span title="The real part's size: the silkscreen outline and the 3D model follow it. From the part number when it has one, else the footprint's standard size; type a size to set it by hand, clear it to go back">Body (mm)</span><div style="display:flex;gap:4px;flex-wrap:wrap"></div>`;
      KEYS.forEach(([k, label]) => {
        const el = document.createElement("input"); el.value = +(+now[k]).toFixed(2); el.title = `${label}: ${from(k)}`; el.setAttribute("aria-label", label + " (mm)"); el.style.cssText = "width:50px" + (from(k) === "set here" ? ";border-color:var(--accent)" : "");
        el.addEventListener("keydown", e => { if (e.key === "Enter") el.blur(); });
        el.addEventListener("change", () => {
          const v = parseFloat(String(el.value).replace(",", "."));
          if (String(el.value).trim() === "") { if (bp.body) { delete bp.body[k]; if (!Object.keys(bp.body).length) delete bp.body; } commit(`${g.ref}: ${label.toLowerCase()} from the ${g.body && g.body[k] > 0 ? "part number" : "footprint"} again`); return; }
          if (!(v > 0 && v < 200)) { el.classList.add("invalid"); return; }
          bp.body = { ...(bp.body || {}), [k]: v }; commit(`${g.ref}: ${label.toLowerCase()} ${v} mm`);
        });
        const lab = document.createElement("label"); lab.style.cssText = "display:flex;align-items:center;gap:3px;color:var(--muted);font-size:11px";
        lab.append({ l: "L", d: "Ø", w: "W", h: "H", lead: "d", bend: "R" }[k], el); row.lastChild.appendChild(lab);
      });
      h.appendChild(row);
      if (stand) { const v = g.fp.vert; h.insertAdjacentHTML("beforeend", `<p class="help" id="stand-note" title="Lead spacing = max(D + d + 2R, ${v.least} mm: the least for the pads); height = L + R + 2d. The bend radius is IPC-A-610's least for the lead (1 × d under 0.8 mm, 1.5 × d to 1.2 mm, 2 × d over) unless set here">Standing: lead spacing <b>${v.P} mm</b>, height <b>${v.Z} mm</b>${S.board.rules.maxHeight > 0 ? ` (enclosure ${S.board.rules.maxHeight} mm)` : ""}</p>`); }
      if (bp.body) { const b = document.createElement("button"); b.className = "btn"; b.style.cssText = "margin:0 0 6px"; b.textContent = g.body ? "Size from the part number" : "Standard size"; b.onclick = () => { delete bp.body; commit(`${g.ref}: body size ${g.body ? "from its part number" : "standard"} again`); }; h.appendChild(b); }
    }
    const delBtn = () => { const b = document.createElement("button"); b.className = "btn"; b.textContent = "Delete (Del)"; b.onclick = deleteSel; return b; };
    function renderInspector() {
      const h = $("inspector"); h.innerHTML = "";
      const R = S.board.rules, o = S.board.outline, s = S.sel;
      if (s && s.kind === "cons" && cons && cons.inspector(h, { field, delBtn })) return;
      if (s && s.kind === "dim" && dimui && dimui.inspector(h, { field, delBtn })) return;
      const dimInfo = () => { if (dimui) dimui.bodyInfo(h); };
      if (s && s.kind === "part" && S.model) {
        const g = S.model.parts.find(x => x.key === s.key); if (!g) { S.sel = null; return renderInspector(); }
        const bp = S.board.parts[g.key];
        h.innerHTML = `<div class="insp-title">${esc(g.ref)} <small class="help">${esc(g.value)}</small></div>`;
        // the footprints of the kind it is now: through-hole, or SMD (the checkbox switches)
        const smd = B.isSmd(bp.fp);
        h.appendChild(smdField([g]));
        const ff = field("Footprint", bp.fp, v => { bp.fp = v; commit(); }, g.options.filter(n => B.isSmd(n) === smd).map(n => { const f = B.footprint(n); return [n, f ? `${n} — ${f.title.replace(/^(.{0,48}).*$/, "$1")}` : n]; })); ff.classList.add("wide"); h.appendChild(ff);
        const mf = mountField([g]); if (mf) h.appendChild(mf);
        if (B.canLift(bp.fp, bp)) { const lf = field("Height above board (mm)", +(+bp.lift > 0 ? +bp.lift : 0.4).toFixed(2), v => { if (v >= 0 && v <= 15) { if (v > 0.4 + 1e-9) bp.lift = +v; else delete bp.lift; commit(`${g.ref}: ${v > 0.4 + 1e-9 ? `raised ${v} mm off the board` : "lying on the board"}`); } }); lf.title = "The gap between the board and the lying body (0.4 mm usual). Raise a hot resistor 5–10 mm on its leads so air flows under it and the board under it stays cool: the 3D view, STEP, the height check and the thermal map follow"; h.appendChild(lf); }
        // the thermal map's heat path of a case made for a heatsink (a TO-220 standing, or bent over onto copper), or of an SMD power case
        if (/^(TO-(126|220|247|3P|264)|D2PAK|DPAK|SOT-223)/.test(bp.fp)) {
          const hp = field("Heat path", bp.heat || "auto", v => { if (v === "auto") { delete bp.heat; delete bp.rth; delete bp.hs; } else { bp.heat = v; if (v !== "heatsink") delete bp.hs; } commit(); }, [["auto", (hsAuto => (hsAuto ? `Auto: ${hsAuto.sink.maker} ${hsAuto.key} (from the schematic)` : "Auto (the schematic's Cooling, else free air)"))(!bp.heat && B.heatsinkOf ? B.heatsinkOf(Object.assign({}, g, { place: bp })) : null)], ["heatsink", "On a heatsink"], ["board", "Tab on the board's copper"], ["air", "Free air, no heatsink"], ["chassis", "On the chassis"]]);
          hp.title = "For the thermal map (3D view → Thermal). Auto: the Cooling set in the schematic, else free air: no heatsink is ever assumed, so a part that needs one shows hot until you give it one here. Tab on the board's copper: a part bent over (right-angle) with its tab soldered or bolted flat to the board";
          h.appendChild(hp);
          if (bp.heat === "heatsink") {
            // a catalogue heatsink (CadLib.HEATSINKS): its °C/W, and a board one stands behind the tab in 3D
            const HS = (window.CadLib && window.CadLib.HEATSINKS) || {};
            const hm = field("Heatsink", bp.hs && HS[bp.hs] ? bp.hs : "", v => { if (v) { bp.hs = v; delete bp.rth; } else delete bp.hs; commit(); }, window.CadLib.heatsinkOptions("Own value (°C/W below)"));
            hm.classList.add("wide"); hm.title = "A catalogue heatsink: its thermal resistance to still air for the thermal map; one that stands on the board (Aavid 5298/5300/5772, Fischer SK 104 / SK 95) is drawn behind the tab in 3D"; h.appendChild(hm);
            if (!(bp.hs && HS[bp.hs])) { const hr = field("Heatsink (°C/W)", bp.rth > 0 ? bp.rth : 1.5, v => { if (v > 0) { bp.rth = v; commit(); } }); hr.title = "The heatsink's thermal resistance to the air, for the thermal map"; h.appendChild(hr); }
          }
        }
        partNoField(h, g, bp);
        partPreview(h, g);
        h.appendChild(field("X (mm)", +bp.x.toFixed(3), v => { bp.x = v; commit(); }));
        h.appendChild(field("Y (mm)", +showY(bp.y).toFixed(3), v => { bp.y = showY(v); commit(); }));
        h.appendChild(field("Rotation", bp.rot || 0, v => { bp.rot = +v; commit(); }, [["0", "0°"], ["1", "90°"], ["2", "180°"], ["3", "270°"]]));
        h.appendChild(field("Side", bp.side || "F", v => { bp.side = v; commit(); }, [["F", "Top"], ["B", "Bottom (mirrored)"]]));
        // for the assembly house: a turn added in its placement file, where its library draws this part another way round
        const rf = field("Placement turn", String(+bp.rotFix || 0), v => { if (+v) bp.rotFix = +v; else delete bp.rotFix; commit(`${g.ref}: ${+v ? `turned ${v}° more` : "no extra turn"} in the placement file`); }, [["0", "None"], ["90", "+90°"], ["180", "180°"], ["270", "−90°"]]);
        rf.title = "Added to this part's rotation in the placement file of For the board maker… (Export ▾), on top of the maker's own correction by package: for a part the assembly house's preview shows turned"; h.appendChild(rf);
        dimInfo();
        h.appendChild(lockField(bp));
        // star grounding: which ground return this part's ground pads belong to
        const gr = S.gg && S.gg.byPart.get(g.key);
        if (gr) {
          const stages = [...new Set([...S.gg.byPart.values()].map(v => v.auto).concat(S.model.parts.filter(x => x.type === "tube").map(x => x.ref)))].filter(v => !B.RETURNS.includes(v)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          h.appendChild(field("Ground return", bp.ground || "", v => { if (v) bp.ground = v; else delete bp.ground; commit(`${g.ref}'s ground goes with ${v || gr.auto + " (auto)"} to the star point`); },
            [["", `Auto: ${gr.auto}`]].concat(B.RETURNS.concat(stages).map(v => [v, stages.includes(v) ? `Stage ${v}` : v]))));
        }
        const pinCheck = B.PINOUT[g.members[0].params.model];
        h.insertAdjacentHTML("beforeend", `<p class="help">${esc(g.fp.title)}${B.isOffboard(g) ? " — a chassis-mounted part: wire it to these pads" : ""}.</p>` +
          (pinCheck && pinCheck[1] === "verify" ? `<p class="help warn">Check pinout: makers differ for the ${esc(g.members[0].params.model)}.</p>` : "") +
          `<h2>Pads</h2><div class="pads">${S.model.pads.filter(p => p.part === g.key).map(p => `<div><span>${esc(p.num)}${p.name !== p.num ? " " + esc(p.name) : ""}</span><span>${esc(p.netName || "—")}</span></div>`).join("")}</div>`);
        return;
      }
      if (s && s.kind === "track") {
        const t = S.board.tracks[s.i]; if (!t) { S.sel = null; return renderInspector(); }
        const it = S.conn && S.conn.items.find(x => x.kind === "track" && x.ti === s.i), net = it ? it.net : null;
        let len = 0; for (let k = 0; k + 1 < t.pts.length; k++) len += Math.hypot(t.pts[k + 1][0] - t.pts[k][0], t.pts[k + 1][1] - t.pts[k][1]);
        h.innerHTML = `<div class="insp-title">Track</div>` + kv("Net", esc(net === null ? "not connected" : netName(net)), net === "short" ? "bad" : "") + kv("Class", `${classOf(net)} · ${trackWidth(net)} mm`) + kv("Length", len.toFixed(2) + " mm");
        h.appendChild(field("Layer", t.layer, v => { t.layer = v; commit(); }, cuOpts(true)));
        h.appendChild(field("Width (mm)", t.w, v => { if (v > 0) { t.w = v; commit(); } }));
        const I = net !== null && net !== "short" ? (S.amps || {})[net] : 0, need = B.currentWidth(I, R, S.board.stackup, t.layer);
        if (I) h.insertAdjacentHTML("beforeend", kv("DC current", `${B.fmtA(I)} · needs ${need} mm`, need > t.w ? "bad" : "ok"));
        h.appendChild(lockField(t)); h.appendChild(delBtn()); return;
      }
      if (s && s.kind === "multi") {
        const ts = s.tracks.map(i => S.board.tracks[i]).filter(Boolean), n = selItems().length, nl = selItems().filter(([k, id]) => isLocked(k, id)).length;
        const what = [[s.parts.length, "part"], [ts.length, "track"], [s.vias.length, "via"], [s.texts.length, "text"], [s.holes.length, "hole"]].filter(([c]) => c).map(([c, w]) => `${c} ${w}${c > 1 ? "s" : ""}`).join(", ");
        h.innerHTML = `<div class="insp-title">${n} selected</div><p class="help">${what}${nl ? ` · ${nl} locked` : ""}. Drag one to move them all; Space turns them, arrows nudge (Shift: ×10), L locks.</p>`;
        if (s.holes.length && cons) cons.multiHoles(h, s.holes, { field });
        if (s.parts.length && S.model) { const gs = s.parts.map(k => S.model.parts.find(g => g.key === k)).filter(g => g && S.board.parts[g.key]); if (gs.length) { h.appendChild(smdField(gs)); const mf = mountField(gs); if (mf) h.appendChild(mf); } }
        if (s.parts.length >= 2) {
          h.insertAdjacentHTML("beforeend", `<h2>Align parts</h2><div class="align">${[["left", "⇤ Left"], ["hcenter", "↔ Centre"], ["right", "Right ⇥"], ["top", "⤒ Top"], ["vcenter", "↕ Middle"], ["bottom", "Bottom ⤓"]].map(([k, t]) => `<button class="btn" data-al="${k}">${t}</button>`).join("")}</div>` +
            (s.parts.length >= 3 ? `<div class="align">${[["hdist", "Spread across"], ["vdist", "Spread down"]].map(([k, t]) => `<button class="btn" data-al="${k}">${t}</button>`).join("")}</div>` : ""));
          h.querySelectorAll("[data-al]").forEach(b => { b.onclick = () => alignParts(b.dataset.al); });
          const pa = document.createElement("button"); pa.className = "btn"; pa.style.cssText = "width:100%;margin-top:4px";
          pa.textContent = `+ ${defaultNet()} pour round these parts`; pa.title = `A copper pour of ${defaultNet()} on the active layer (${S.layer}), round the selected parts 2 mm out; it keeps clear of other nets' copper by itself, so it shorts nothing`;
          pa.onclick = () => { const P = pourAround(s.parts); if (!P) return; S.board.zones.push({ net: defaultNet(), layer: S.layer, pts: P, thermal: true, gap: 0.5, spoke: 0.8 }); S.sel = { kind: "zone", i: S.board.zones.length - 1 }; commit(`${defaultNet()} pour round ${s.parts.length} parts on ${S.layer}: drag its corners to shape it`); };
          h.appendChild(pa);
        }
        if (ts.length) {
          const len = ts.reduce((a, t) => a + t.pts.slice(1).reduce((b, p, k) => b + Math.hypot(p[0] - t.pts[k][0], p[1] - t.pts[k][1]), 0), 0);
          h.insertAdjacentHTML("beforeend", kv("Track length", len.toFixed(1) + " mm") + kv("Widths", [...new Set(ts.map(t => t.w))].join(", ") + " mm"));
          h.appendChild(field("Set track width (mm)", ts[0].w, v => { if (v > 0) { ts.forEach(t => { t.w = v; }); commit(`Width ${v} mm on ${ts.length} tracks`); } }));
        }
        const row = document.createElement("div"); row.style.cssText = "display:flex;gap:6px;margin-top:8px";
        const lk = document.createElement("button"); lk.className = "btn"; lk.textContent = nl === n ? "Unlock (L)" : "Lock (L)"; lk.onclick = lockSel;
        row.appendChild(lk); row.appendChild(delBtn()); h.appendChild(row); return;
      }
      if (s && s.kind === "keepout") {
        const k = S.board.keepouts[s.i]; if (!k) { S.sel = null; return renderInspector(); }
        const L = B.koLayers(k), yes = [["yes", "Not allowed"], ["no", "Allowed"]];
        h.innerHTML = k.rule ? `<div class="insp-title">Rule area</div><p class="help">Copper inside it (or touching it) keeps the area's own clearance and track width instead of the net classes': a neck-down between fine-pitch pins, more room round a mains entry. The check, both routers, pours and the KiCad export follow it; the voltage clearance (IPC-2221B) still holds. Empty: the class's value.</p>`
          : `<div class="insp-title">Keep-out area</div><p class="help">Nothing it forbids may enter it: the check reports it, routing refuses it, pours leave it empty. Typical: under a power transformer, round a mains entry, by a heater.</p>`;
        const kind = field("Kind", k.rule ? "rule" : "keepout", v => {
          if (v === "rule" && !k.rule) { const R = S.board.rules; k.rule = { clearance: R.clearance, track: R.track, minTrack: R.minTrack }; Object.assign(k, { tracks: false, vias: false, pour: false, parts: false }); }
          else if (v === "keepout" && k.rule) { delete k.rule; Object.assign(k, { tracks: true, vias: true, pour: true, parts: false }); }
          commit();
        }, [["keepout", "Keep-out: forbids tracks, vias, pour or parts"], ["rule", "Rule area: its own clearance and width"]]);
        kind.title = "A keep-out forbids copper or parts; a rule area lets copper in but with its own clearance and track width"; h.appendChild(kind);
        h.appendChild(field("Name", k.name || "", v => { k.name = v; commit(); }, "text"));
        h.appendChild(field("Layers", L.length > 1 ? "all" : L[0], v => { if (v === "all") delete k.layers; else k.layers = [v]; commit(); }, [["all", "Every copper layer"]].concat(cuOpts())));
        if (k.rule) [["clearance", "Clearance (mm)", "Between copper of different nets when either piece lies in the area"], ["track", "Track width (mm)", "The width a track inside the area should have (the class check asks it)"], ["minTrack", "Minimum width (mm)", "No track inside the area may be narrower"]].forEach(([key, t, tip]) => {
          const f = field(t, k.rule[key] > 0 ? k.rule[key] : "", v => { const x = parseFloat(String(v).replace(",", ".")); if (x > 0) k.rule[key] = x; else delete k.rule[key]; commit(); }, "text"); f.title = tip; h.appendChild(f);
        });
        else [["tracks", "Tracks"], ["vias", "Vias"], ["pour", "Copper pour"], ["parts", "Parts"]].forEach(([key, t]) => h.appendChild(field(t, (key === "parts" ? !!k.parts : k[key] !== false) ? "yes" : "no", v => { k[key] = v === "yes"; commit(); }, yes)));
        h.insertAdjacentHTML("beforeend", `<p class="help">Drag a corner to move it; drag the <b>+</b> on an edge to add one; double-click a corner to remove it.</p>`);
        dimInfo();
        h.appendChild(lockField(k)); h.appendChild(delBtn()); return;
      }
      if (s && s.kind === "zone") {
        const z = S.board.zones[s.i]; if (!z) { S.sel = null; return renderInspector(); }
        const f = S.fills.find(x => x.zone === s.i), nets = S.model ? [...new Set(S.model.pads.filter(p => p.net !== null).map(p => p.netName))].sort((a, b) => (b === "GND") - (a === "GND") || a.localeCompare(b, undefined, { numeric: true })) : [z.net];
        if (!nets.includes(z.net)) nets.unshift(z.net);
        h.innerHTML = `<div class="insp-title">Copper pour</div>` + (f ? kv("Pieces", f.pieces + (f.islands ? ` · ${f.islands} island${f.islands > 1 ? "s" : ""} removed` : "")) : "");
        h.appendChild(field("Net", z.net, v => { z.net = v; const inn = z.plane && /^In(\d)\.Cu$/.exec(z.layer), st = S.board.stackup; if (inn && st.inner && st.inner[+inn[1] - 1]) st.inner[+inn[1] - 1].net = v; commit(); }, nets.map(n => [n, n])));
        if (z.plane) h.insertAdjacentHTML("beforeend", `<p class="help">The ${esc(B.layerName(z.layer).toLowerCase())} layer's plane (Board setup). Every pin and via of its net joins it; other nets' holes pass through with the clearance round them. A pour of higher priority on this layer makes a split plane.</p>`);
        h.appendChild(field("Layer", z.layer, v => { z.layer = v; commit(); }, cuOpts()));
        if (B.copperOf(S.board).length > 2 || z.priority) { const pr = field("Priority", +z.priority || 0, v => { if (v > 0) z.priority = Math.round(v); else delete z.priority; commit(); }); pr.title = "Split planes: a pour of higher priority on the same layer is kept whole; lower ones of other nets go round it (0: none)"; h.appendChild(pr); }
        h.appendChild(field("Area", z.pts ? "poly" : "board", v => { if (v === "board") { z.pts = null; } else if (!z.pts) z.pts = boardShape(); commit(); }, [["board", "The whole board (follows its size)"], ["poly", "Its own outline (drag the corners)"]]));
        if (z.pts) h.insertAdjacentHTML("beforeend", kv("Corners", z.pts.length));
        const shp = document.createElement("div"); shp.className = "align"; shp.style.gridTemplateColumns = "1fr 1fr";
        [["around", "Round the parts", "The smallest outline round every part on the board, 2 mm out; the pour keeps clear of the other nets' copper by itself"],
         ["rect", "Board rectangle", "A rectangle over the whole board, with four corners to drag"]].forEach(([k, t, tip]) => {
          const b = document.createElement("button"); b.className = "btn"; b.textContent = t; b.title = tip;
          b.onclick = () => { if (z.locked) { lockedNote(); return; } const P = k === "around" ? pourAround(onBoardKeys()) : boardShape(); if (P) { z.pts = P; commit(k === "around" ? `Pour round the parts: ${P.length} corners` : "Pour over the whole board: drag its corners"); } };
          shp.appendChild(b);
        });
        h.appendChild(shp);
        h.insertAdjacentHTML("beforeend", `<p class="help">Drag a corner to move it; drag the <b>+</b> in the middle of an edge to add a corner; double-click a corner (or drop it onto its neighbour) to remove it. Drag the outline, or inside the selected pour, to move it all.</p>`);
        h.appendChild(field("Pads of its net", z.thermal === false ? "solid" : "thermal", v => { z.thermal = v === "thermal"; commit(); }, [["thermal", "Thermal reliefs (easy to solder)"], ["solid", "Solid (more current)"]]));
        h.appendChild(field("Thermal gap (mm)", z.gap || 0.5, v => { if (v > 0) { z.gap = v; commit(); } }));
        h.appendChild(field("Spoke width (mm)", z.spoke || 0.8, v => { if (v > 0) { z.spoke = v; commit(); } }));
        h.appendChild(lockField(z));
        h.insertAdjacentHTML("beforeend", `<p class="help">Keeps each other net's clearance (by its class), the edge clearance and the mounting holes clear. Pieces that reach nothing are removed.</p>`);
        h.appendChild(delBtn()); return;
      }
      if (s && s.kind === "via") {
        const v = S.board.vias[s.i]; if (!v) { S.sel = null; return renderInspector(); }
        h.innerHTML = `<div class="insp-title">Via</div>`;
        h.appendChild(field("X (mm)", v.x, n => { v.x = n; commit(); })); h.appendChild(field("Y (mm)", showY(v.y), n => { v.y = showY(n); commit(); }));
        h.appendChild(field("Drill (mm)", v.drill || R.viaDrill, n => { if (n > 0) { v.drill = n; commit(); } })); h.appendChild(field("Pad (mm)", v.pad || R.viaPad, n => { if (n > 0) { v.pad = n; commit(); } }));
        h.appendChild(lockField(v));
        dimInfo();
        if (S.model) { const nets = [""].concat([...new Set(S.model.pads.filter(p => p.net !== null).map(p => p.netName))].sort()); h.appendChild(field("Net (stitching)", v.net || "", n => { v.net = n || undefined; commit(); }, nets.map(n => [n, n || "from its tracks"]))); }
        h.appendChild(delBtn()); return;
      }
      if (s && s.kind === "hole") {
        const hl = S.board.holes[s.i]; if (!hl) { S.sel = null; return renderInspector(); }
        h.innerHTML = `<div class="insp-title">Mounting hole</div>`;
        h.appendChild(field("X (mm)", hl.x, n => { hl.x = n; commit(); })); h.appendChild(field("Y (mm)", showY(hl.y), n => { hl.y = showY(n); commit(); }));
        h.appendChild(field("Diameter (mm)", hl.d, n => { if (n > 0) { hl.d = n; commit(); } }));
        h.appendChild(field("Plating", hl.plated ? "yes" : "no", v => { if (v === "yes") hl.plated = true; else { delete hl.plated; delete hl.pad; delete hl.net; } commit(); }, [["no", "Not plated (NPTH)"], ["yes", "Plated, with a copper ring (PTH)"]]));
        if (hl.plated) {
          h.appendChild(field("Ring Ø (mm)", B.holeRing(hl), n => { if (n > hl.d) { hl.pad = n; commit(); } }));
          const nets = S.model ? [...new Set(Object.values(S.model.names))].sort((a, b) => (a === "GND" ? -1 : b === "GND" ? 1 : a.localeCompare(b))) : [];
          h.appendChild(field("Net", hl.net || "", v => { if (v) hl.net = v; else delete hl.net; commit(); }, [["", "None (the screw only)"]].concat(nets.map(n => [n, n]))));
          h.insertAdjacentHTML("beforeend", `<p class="help">Plated: a copper ring on both sides, bare of solder mask, drilled with the plated holes. Give it a net (GND for a grounded chassis screw) and a pour of that net joins it; otherwise it keeps every net's clearance as chassis copper.</p>`);
        } else h.insertAdjacentHTML("beforeend", `<p class="help">Not plated: drilled separately (NPTH). The dashed ring is the copper clearance (the screw is at chassis potential).</p>`);
        if (cons) cons.holeExtra(h, hl, { field });
        dimInfo();
        h.appendChild(lockField(hl)); h.appendChild(delBtn()); return;
      }
      if (s && s.kind === "text") {
        const t = S.board.texts[s.i]; if (!t) { S.sel = null; return renderInspector(); }
        h.innerHTML = `<div class="insp-title">Text</div>`;
        h.appendChild(field("Text", t.text, v => { if (v) { t.text = v; commit(); } }, "text"));
        h.appendChild(field("Height (mm)", t.size, v => { if (v > 0.3) { t.size = v; commit(); } }));
        h.appendChild(field("Layer", t.layer, v => { t.layer = v; commit(); }, [["F.SilkS", "Top silkscreen"], ["B.SilkS", "Bottom silkscreen (mirrored)"], ["F.Cu", "Top copper"], ["B.Cu", "Bottom copper (mirrored)"]]));
        h.appendChild(field("Rotation", t.rot || 0, v => { t.rot = +v; commit(); }, [["0", "0°"], ["1", "90°"], ["2", "180°"], ["3", "270°"]]));
        dimInfo();
        h.appendChild(lockField(t)); h.appendChild(delBtn()); return;
      }
      const M = S.model, c = S.conn, errs = errors();
      h.innerHTML = `<div class="insp-title">Board</div>` + kv("Size", `${+(+o.w).toFixed(2)} × ${+(+o.h).toFixed(2)} mm${o.shape ? (window.BoardOutline.describe(o).startsWith("round") ? ", round" : ", own shape") + (o.shape.length > 1 ? `, ${o.shape.length - 1} cut-out${o.shape.length > 2 ? "s" : ""}` : "") : o.r ? `, r ${o.r}` : ""}`) +
        kv("Stack", `${B.copperOf(S.board).length} layers · ${S.board.stackup.thickness} mm · ${S.board.stackup.copper} µm`) + (B.copperOf(S.board).length > 2 ? kv("Inner layers", B.copperOf(S.board).slice(1, -1).map(L => (B.isPlane(S.board, L) ? `${B.innerOf(S.board, L).net} plane` : "signal")).join(" · ")) : "") +
        (M ? kv("Parts", `${M.parts.length - S.drc.filter(d => d.kind === "unplaced").length} placed of ${M.parts.length}`) + kv("Tracks · vias · holes", `${S.board.tracks.length} · ${S.board.vias.length} · ${S.board.holes.length}`) +
          kv("To route", c ? c.unrouted : "—", c && c.unrouted ? "" : "ok") + kv("Rule violations", errs, errs ? "bad" : "ok") : "") +
        `<h2>Rules in force</h2>` + kv("Clearance · HV", `${R.clearance} · ${R.hvClearance} mm`) + kv("Tracks: signal · power", `${R.track} · ${R.power} mm`) + kv(`High-voltage nets (> ${R.hvVolts} V)`, S.hv.size);
      const wrap = document.createElement("div"); wrap.style.cssText = "display:flex;gap:6px;margin-top:8px";
      const b1 = document.createElement("button"); b1.className = "btn"; b1.textContent = "Board setup…"; b1.onclick = openSetup;
      const b2 = document.createElement("button"); b2.className = "btn"; b2.textContent = "Design rules…"; b2.onclick = openRules;
      wrap.appendChild(b1); wrap.appendChild(b2); h.appendChild(wrap);
      const at = onSheet();
      if (at) {
        h.insertAdjacentHTML("beforeend", `<h2>On the sheet</h2><p class="help">Where the origin (the board's bottom-left corner) lies from the sheet's bottom-left corner. Drag the board's edge to move it; that locks the sheet.</p>`);
        h.appendChild(field("X (mm)", at[0], v => moveOnSheet(v, at[1])));
        h.appendChild(field("Y (mm)", at[1], v => moveOnSheet(at[0], v)));
        const c = document.createElement("button"); c.className = "btn"; c.textContent = "Centre on the sheet"; c.title = "Put the board back in the middle of the sheet, above the title block"; c.onclick = centreOnSheet; if ((S.board.sheet || {}).locked) h.appendChild(c);
      }
      if (M) {
        const gp = document.createElement("button"); gp.className = "btn"; gp.style.marginTop = "6px";
        gp.textContent = `+ ${defaultNet()} plane (bottom)`;
        gp.title = "A copper pour of the ground net over the whole bottom layer, with clearance to everything else and thermal reliefs on its pads";
        gp.onclick = () => groundPlane("B.Cu");
        const gr = document.createElement("button"); gr.className = "btn"; gr.style.marginTop = "6px";
        gr.textContent = `+ ${defaultNet()} pour round the parts`;
        gr.title = `A ${defaultNet()} pour on the active layer (${S.layer}) round every part on the board, 2 mm out; it keeps every other net's clearance, so it shorts nothing. Drag its corners to shape it`;
        gr.onclick = () => { const P = pourAround(onBoardKeys()); if (!P) return; S.board.zones.push({ net: defaultNet(), layer: S.layer, pts: P, thermal: true, gap: 0.5, spoke: 0.8 }); S.sel = { kind: "zone", i: S.board.zones.length - 1 }; commit(`${defaultNet()} pour round the parts on ${S.layer}: drag its corners, or the + on an edge for a new corner`); };
        const gw = document.createElement("div"); gw.style.cssText = "display:flex;flex-wrap:wrap;gap:6px"; gw.appendChild(gp); gw.appendChild(gr); h.appendChild(gw);
      }
    }
    return { renderLayers, renderNets, renderPanels };
  };
})(window);
