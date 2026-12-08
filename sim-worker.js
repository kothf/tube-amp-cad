/* Runs the circuit engine off the UI thread; the CAD keeps one per processor core (sim-pool.js).
   Message in:  { seq, netlist, options }                      steady state (simulate)
                { seq, netlist, options, kind: "startup" }      power-on transient
                { seq, netlist, options, kind: "tran" }         free transient (transient: options.tStop, maxStep, uic, ic…)
                { seq, options, kind: "dcsweep" }               DC sweep (dcSweep: options.netlists, one per value, options.x the values)
                { seq, netlist, options, kind: "op" }           the operating point a frequency response is linearized at:
                                                                 a mains-fed circuit's averaged steady state ({ ok, op, opIm: transformers' magnetising currents })
                { seq, netlist, options, kind: "audio" }        the circuit playing a recording (audio: a source carries
                                                                 samples), from options.warm: { ok, rate, out: [Float32Array] }
                { seq, netlist, options, kind: "ac" }           frequency response (acSweep; options.op, and options.kFrom /
                                                                 kTo for a piece of the sweep, so several workers share it)
                { seq, netlist, options, kind: "loop" }         loop gain (loopGain; options.at, options.op)
                { seq, netlist, options, kind: "noise" }        noise at an output (noiseSweep; options.out, options.op)
                { seq, netlist, options, kind: "sparams" }      S-parameters between the RF ports (sParams), with options.nf: { from, to }
                                                                 the noise figure too ({ ok, sp, nf })
                { seq, kind: "live", op, … }                    Run live (transientLive), a session this worker keeps:
                                                                 op "start" (netlist, options), "run" (until, wallMs: runs on and
                                                                 answers with the piece's record and time), "patch" (list:
                                                                 resistors' new values), "serial" (id, text), "http" (id, q:
                                                                 a browser's request to a board's web server), "debug" (id, cmd:
                                                                 a sketch's breakpoints, pause, go on, step), "stop"
   Message out: { seq, result }, and { seq, progress } (0…1) along the way; a startup run with
   options.partial also sends { seq, partial } (the engine's onPartial snapshots). */
importScripts("spice-model.js" + self.location.search, "bsim3.js" + self.location.search, "bsim4.js" + self.location.search, "mcu-boards.js" + self.location.search, "mcu-sketch.js" + self.location.search, "sim-lcd.js" + self.location.search, "sim-chips.js" + self.location.search, "mcu-libs.js" + self.location.search, "avr8js.js" + self.location.search, "mcu-avr.js" + self.location.search, "sim-digital.js" + self.location.search, "sim-engine.js" + self.location.search, "rf-large.js" + self.location.search);   // same ?v= as the page, so caches never mix versions

// the linear solver as WebAssembly (wasm/solver.ts); until it is in, or if it cannot load, the engine solves in JavaScript
const solverReady = fetch("sim-solver.wasm" + self.location.search).then(r => (r.ok ? r.arrayBuffer() : null))
  .then(b => (b ? TubeSimEngine.loadWasm(new Uint8Array(b)) : false)).catch(() => false);

let liveRun = null;
function liveMessage(d) {
  const { seq, op } = d;
  try {
    if (op === "start") {
      liveRun = TubeSimEngine.transientLive(d.netlist, d.options);
      if (liveRun.ok === false) { const r = liveRun; liveRun = null; return self.postMessage({ seq, result: r }); }
      return self.postMessage({ seq, result: { ok: true, time: 0 } });
    }
    if (op === "stop") { liveRun = null; return self.postMessage({ seq, result: { ok: true } }); }
    if (!liveRun) return self.postMessage({ seq, result: { ok: false, error: "No live run" } });
    if (op === "patch") return self.postMessage({ seq, result: { ok: true, n: liveRun.patch(d.list) } });
    if (op === "serial") return self.postMessage({ seq, result: { ok: liveRun.serial(d.id, d.text) } });
    if (op === "debug") return self.postMessage({ seq, result: { ok: liveRun.debug(d.id, d.cmd), halted: liveRun.halted() } });
    if (op === "http") return self.postMessage({ seq, result: { ok: liveRun.http(d.id, d.q) } });
    const bad = liveRun.run(d.until, d.wallMs), r = liveRun.take();
    r.time = liveRun.time(); r.halted = liveRun.halted();
    if (bad) { r.ok = false; r.error = bad.error; r.stuck = bad.stuck; liveRun = null; }
    const transfer = [r.t.buffer];
    r.nodes.forEach(a => { if (a) transfer.push(a.buffer); }); Object.values(r.currents).forEach(a => transfer.push(a.buffer)); if (r.pinI) r.pinI.vals.forEach(a => transfer.push(a.buffer));
    self.postMessage({ seq, result: r }, transfer);
  } catch (err) {
    liveRun = null;
    self.postMessage({ seq, result: { ok: false, error: "Engine error: " + (err && err.message ? err.message : err) } });
  }
}

self.onmessage = async (e) => {
  await solverReady;
  if (e.data.kind === "live") return liveMessage(e.data);
  const { seq, netlist, options, kind } = e.data;
  const onProgress = f => self.postMessage({ seq, progress: f });
  let result;
  try {
    if (kind === "op") {
      const r = TubeSimEngine.simulate(netlist, Object.assign({}, options, { onProgress }));
      result = r.ok ? { ok: true, op: r.dc.nodes, opIm: TubeSimEngine.opMagnetising(r), tj: r.tj } : { ok: false, error: r.error };
    } else if (kind === "ac") {
      const ac = TubeSimEngine.acSweep(netlist, options);
      result = ac.ok ? { ok: true, freqs: ac.freqs, probes: ac.probes, elapsedMs: ac.elapsedMs } : ac;
    } else if (kind === "loop") result = TubeSimEngine.loopGain(netlist, options);
    else if (kind === "noise") result = TubeSimEngine.noiseSweep(netlist, options);
    else if (kind === "sparams") {
      const sp = TubeSimEngine.sParams(netlist, options);
      result = !sp.ok ? sp : { ok: true, sp, nf: options.nf ? TubeSimEngine.noiseFigure(netlist, Object.assign({}, options, options.nf)) : null };
    }
    else if (kind === "rflarge") {
      // a large-signal RF test (rf-large.js): sweep, twoTone, mixer or osc
      const fn = RfLarge[options.test];
      result = fn ? fn(TubeSimEngine, netlist, Object.assign({}, options, { onProgress })) : { ok: false, error: "Unknown RF test " + options.test };
      if (result.ok && result.at) delete result.at;
    }
    else if (kind === "audio") result = TubeSimEngine.audio(netlist, Object.assign({}, options, { onProgress }));
    else if (kind === "tran") result = TubeSimEngine.transient(netlist, Object.assign({}, options, { onProgress }));
    else if (kind === "dcsweep") result = TubeSimEngine.dcSweep(options.netlists, Object.assign({}, options, { netlists: undefined, onProgress }));
    else if (kind === "startup") result = TubeSimEngine.startup(netlist, Object.assign({}, options, { onProgress, onPartial: options.partial ? p => self.postMessage({ seq, partial: p }) : undefined }));
    else result = TubeSimEngine.simulate(netlist, Object.assign({}, options, { onProgress }));
  } catch (err) {
    result = { ok: false, error: "Engine error: " + (err && err.message ? err.message : err) };
  }
  const transfer = [];
  if (result.tran) {
    result.tran.nodes.forEach(a => transfer.push(a.buffer));
    Object.values(result.tran.devices).forEach(d => { transfer.push(d.i.buffer); if (d.ig2) transfer.push(d.ig2.buffer); });
  }
  if (result.out) result.out.forEach(a => transfer.push(a.buffer));
  if ((kind === "tran" || kind === "dcsweep") && result.ok) { transfer.push(result.t.buffer); result.nodes.forEach(a => { if (a) transfer.push(a.buffer); }); Object.values(result.currents).forEach(a => transfer.push(a.buffer)); if (result.pinI) result.pinI.vals.forEach(a => transfer.push(a.buffer)); }
  if (result.min) { result.min.forEach(a => transfer.push(a.buffer)); result.max.forEach(a => transfer.push(a.buffer)); }
  if (result.probes && result.freqs) { transfer.push(result.freqs.buffer); result.probes.forEach(p => { transfer.push(p.re.buffer, p.im.buffer); }); }
  self.postMessage({ seq, result }, transfer);
};
