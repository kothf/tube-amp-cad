/* Shared plumbing for the oscilloscope and spectrum analyzer windows:
   receives simulation results from the Tube Amp CAD and picks a scope part. */
(function () {
  "use strict";
  const Inst = {
    result: null,
    at: 0,
    scopeId: new URLSearchParams(location.search).get("scope"),
    listeners: [],
    // this window's version, from its own script URL (?v=x.y.z), to compare with the CAD's
    version: (() => { const sc = document.currentScript; const q = sc && sc.src.split("?")[1]; return q ? "?" + q : ""; })(),
    cad: null,        // last status line of the CAD { kind, text, busy }
    problem: null     // why the CAD does not respond, shown instead of the normal status
  };
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("tube_cad_v2") : null;
  if (bc) {
    bc.onmessage = e => {
      if (!e.data) return;
      const d = e.data;
      if (d.version !== undefined) Inst.problem = d.version === Inst.version ? null
        : `The Circuit CAD tab runs another version (${(d.version || "?").replace("?v=", "")}, this window ${(Inst.version || "?").replace("?v=", "")}): reload both tabs.`;
      if (d.type === "SIM_RESULT") { Inst.result = d; Inst.at = Date.now(); }
      else if (d.type === "TRANSIENT_RESULT") Inst.transient = d;   // power-on transient from the CAD
      else if (d.type === "AC_RESULT") Inst.ac = d;                 // frequency response (Bode plotter)
      else if (d.type === "LOOP_RESULT") Inst.loop = d;             // loop gain (Bode plotter's Loop gain mode)
      else if (d.type === "SIM_STATUS") Inst.cad = Object.assign({ at: Date.now() }, d);
      else if (d.type === "SELECT_SCOPE") { if (d.target === (window.name || (window.ToolWindows && window.ToolWindows.myName)) && d.id) Inst.selectScope(d.id); return; }
      else if (d.type === "ACK") { if (pending[d.id]) { clearTimeout(pending[d.id]); delete pending[d.id]; } }
      else return;
      Inst.listeners.forEach(f => f());
    };
    bc.postMessage({ type: "REQUEST_STATE" });
  }

  Inst.transient = null;
  Inst.ac = null;
  Inst.loop = null;
  /** Ask the CAD: { type: "RUN_SIM" } | { type: "RUN_TRANSIENT", tStop } | { type: "STOP_TRANSIENT" } */
  // A request the CAD must acknowledge within 2 s; a CAD tab opened before an
  // update ignores requests it does not know, and the window says so.
  const pending = {};
  let reqId = 0;
  Inst.send = msg => {
    if (!bc) return;
    const id = ++reqId;
    pending[id] = setTimeout(() => {
      delete pending[id];
      Inst.problem = Inst.result ? "The Circuit CAD did not answer: it is probably an older version still open. Reload the CAD tab (Ctrl+Shift+R) and try again."
        : "No Circuit CAD is open: open it, load the circuit, then try again.";
      Inst.listeners.forEach(f => f());
    }, 2000);
    bc.postMessage(Object.assign({ id }, msg));
  };
  Inst.transientScope = () => { const t = Inst.transient; if (!t || !t.scopes) return null; const id = (Inst.scope() || {}).id || Inst.scopeId; return t.scopes.find(x => x.id === id) || t.scopes[0] || null; };
  Inst.onUpdate = f => Inst.listeners.push(f);
  Inst.scopes = () => (Inst.result && Inst.result.ok && Inst.result.scopes) || [];
  Inst.scope = () => { const s = Inst.scopes(); return s.find(x => x.id === Inst.scopeId) || s[0] || null; };
  Inst.selectScope = id => {
    Inst.scopeId = id;
    const u = new URL(location.href); u.searchParams.set("scope", id); history.replaceState(null, "", u);
    Inst.listeners.forEach(f => f());
  };
  // Fill a <select> with the scope parts of the circuit
  Inst.bindScopeSelect = sel => {
    const fill = () => {
      const list = Inst.scopes(), cur = Inst.scope();
      sel.innerHTML = list.length ? list.map(s => `<option value="${s.id}">${s.label}</option>`).join("") : `<option>no scope in circuit</option>`;
      sel.disabled = !list.length;
      if (cur) sel.value = cur.id;
    };
    sel.addEventListener("change", () => Inst.selectScope(sel.value));
    Inst.onUpdate(fill); fill();
  };
  // the status pill: text, plus a readiness bar along its bottom while the CAD simulates
  Inst.showStatus = el => {
    const st = Inst.status(), bar = typeof st.progress === "number";
    el.className = "status " + st.cls + (bar ? " progress" : ""); el.textContent = st.text;
    el.style.setProperty("--progress", bar ? (st.progress * 100).toFixed(1) + "%" : "0%");
  };
  Inst.status = () => {
    if (Inst.problem) return { cls: "bad", text: Inst.problem };
    if (Inst.cad && Inst.cad.busy) return { cls: "idle", text: "CAD: " + Inst.cad.text, progress: Inst.cad.progress };
    const r = Inst.result;
    if (!r) return { cls: "idle", text: "Waiting for the Circuit CAD…" };
    if (!r.ok) return { cls: "bad", text: r.error || "Circuit not simulated" };
    if (!Inst.scopes().length) return { cls: "idle", text: "Add an Oscilloscope part to the circuit and wire its inputs" };
    const c = Inst.cad, recent = c && !c.busy && c.kind !== "idle" && Date.now() - (c.at || 0) < 15000;
    return { cls: "ok", text: "Live from CAD · " + Inst.scope().label + (recent ? " · " + c.text : "") };
  };

  // RMS voltage as dBV (0 dBV = 1 Vrms), e.g. 0.1 -> "−20.0 dBV"
  Inst.dbv = vrms => !(vrms > 1e-12) ? "−∞ dBV" : (20 * Math.log10(vrms)).toFixed(1).replace(/^-/, "−") + " dBV";
  // Engineering format, e.g. 0.0021 -> "2.1m"
  Inst.fmt = (v, unit, digits) => {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    if (Math.abs(v) < 1e-9) v = 0;
    const a = Math.abs(v);
    for (const [f, p] of [[1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"]]) {
      if (a >= f * 0.9995 || f === 1e-9) {
        const n = v / f, d = digits !== undefined ? digits : (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2);
        return parseFloat(n.toFixed(d)) + p + (unit || "");
      }
    }
    return String(v);
  };
  Inst.niceStep = v => {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-12))));
    for (const m of [1, 2, 5, 10]) if (m * p >= v * 0.9999) return m * p;
    return 10 * p;
  };
  // Amplitude/phase of one frequency over a whole-period capture
  Inst.dft = (arr, f, dt) => {
    const N = arr.length - 1;
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) { const ph = 2 * Math.PI * f * i * dt; re += arr[i] * Math.cos(ph); im -= arr[i] * Math.sin(ph); }
    return { amp: 2 * Math.hypot(re, im) / N, phase: Math.atan2(im, re) };
  };

  // --- reference traces: a kept copy of this window's result, or a measured file, drawn dimmed
  // under the live traces. Kept per instrument in localStorage (tubecad_ref_<key>), at most 4.
  Inst.REF_COLORS = ["#e6edf3", "#a5d6a7", "#ffab91", "#ce93d8"];
  // numbers from a measurement program's text export: REW .txt/.frd ("freq dB phase", '*' comments),
  // CSV with , ; or tab, a header line or two. Rows that don't start with a number are skipped;
  // with ';' as the separator a ',' is a decimal comma.
  Inst.parseColumns = text => {
    const rows = [];
    String(text || "").split(/\r?\n/).forEach(line => {
      const l = line.trim(); if (!l || /^[*#%;]/.test(l)) return;
      let parts;
      if (l.includes(";")) parts = l.split(";").map(x => x.replace(",", "."));
      else if (l.includes("\t")) parts = l.split("\t");
      else if (l.includes(",")) parts = l.split(",");
      else parts = l.split(/\s+/);
      const nums = parts.map(x => x.trim()).filter(x => x !== "").map(Number);
      if (nums.length < 2 || !nums.every(isFinite)) return;
      rows.push(nums);
    });
    return rows;
  };
  Inst.refStore = key => {
    const k = "tubecad_ref_" + key;
    const list = () => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
    const save = l => { try { localStorage.setItem(k, JSON.stringify(l)); return true; } catch (e) { return false; } };
    return {
      list,
      add: ref => { const l = list(); l.push(ref); while (l.length > 4) l.shift(); return save(l); },
      remove: i => { const l = list(); l.splice(i, 1); save(l); },
      clear: () => { try { localStorage.removeItem(k); } catch (e) { /* no storage */ } }
    };
  };
  // the Reference card in a window's side panel. o: { key, keep() → ref | string (why not),
  // load(rows, fileName) → ref | string, describe(ref, i) → html, csv() → { name, text } | null,
  // change(), hint }. A ref is { name, kind: "sim" | "file", at, … } plus the window's own data.
  Inst.refCard = (host, o) => {
    const store = Inst.refStore(o.key);
    const card = document.createElement("div");
    card.className = "card ref-card"; card.id = "ref-card";
    card.innerHTML = `<h3>Reference traces</h3>
      <div class="ref-btns" style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn" id="ref-keep" title="Keep what the screen shows now as a dimmed reference trace, to compare after a change to the circuit">Keep as reference</button>
        <button class="btn" id="ref-load" title="${o.loadHint || "Load a measured response to draw under the simulation"}">Load measured…</button>
        <button class="btn" id="ref-csv" title="Save what the screen shows as a CSV file (a measurement program can load it)">Save CSV</button>
      </div>
      <input type="file" id="ref-file" accept=".txt,.csv,.frd,.dat,.tsv,text/plain,text/csv" hidden>
      <div id="ref-list" style="margin-top:8px"></div>
      <p class="muted" id="ref-note" style="margin:6px 0 0"></p>`;
    host.appendChild(card);
    const $c = s => card.querySelector(s), note = t => { $c("#ref-note").textContent = t || o.hint || ""; };
    const render = () => {
      const l = store.list();
      $c("#ref-list").innerHTML = l.map((r, i) => `<div class="row ref-row" style="align-items:flex-start"><span style="flex:1;min-width:0"><span class="key" style="display:inline-block;width:14px;height:3px;vertical-align:middle;margin-right:6px;background:${Inst.REF_COLORS[i % 4]}"></span><b style="color:var(--text)">${String(r.name).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])}</b><br><small>${o.describe ? o.describe(r, i) : ""}</small></span><button class="btn ref-del" data-i="${i}" title="Remove this reference" aria-label="Remove">×</button></div>`).join("")
        + (l.length > 1 ? `<button class="btn" id="ref-clear" style="width:100%">Remove all references</button>` : "");
      card.querySelectorAll(".ref-del").forEach(b => { b.onclick = () => { store.remove(+b.dataset.i); render(); o.change(); }; });
      const cl = $c("#ref-clear"); if (cl) cl.onclick = () => { store.clear(); render(); o.change(); };
      if (!l.length) note();
    };
    const put = r => {
      if (typeof r === "string") { note(r); return; }
      r.at = Date.now();
      if (!store.add(r)) { note("The browser's storage is full: remove a reference first."); return; }
      note(""); render(); o.change();
    };
    $c("#ref-keep").onclick = () => put(o.keep());
    $c("#ref-load").onclick = () => $c("#ref-file").click();
    $c("#ref-file").onchange = e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      f.text().then(t => { const rows = Inst.parseColumns(t); put(rows.length < 2 ? "No numbers found in " + f.name + ": the file needs columns of numbers (frequency, level …)." : o.load(rows, f.name)); });
      e.target.value = "";
    };
    $c("#ref-csv").onclick = () => {
      const c = o.csv && o.csv(); if (!c) { note("Nothing on the screen to save."); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([c.text], { type: "text/csv" })); a.download = c.name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    render(); note();
    return { list: store.list, render, store, keep: () => put(o.keep()), load: (text, name) => { const rows = Inst.parseColumns(text); put(rows.length < 2 ? "No numbers found" : o.load(rows, name || "measured")); } };
  };
  // a clock time for a kept reference's name, e.g. "14:05"
  Inst.clock = at => { const d = at ? new Date(at) : new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  window.Instrument = Inst;
})();
