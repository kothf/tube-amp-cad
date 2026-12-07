/* =============================================================================
   DIGITAL — the event-driven logic simulator inside the free transient (sim-engine.js).

   Digital nets carry a state (0, 1, X) and a strength (strong, resistive, high impedance,
   undetermined), as ngspice's XSPICE has them; a net with several drivers takes XSPICE's
   resolution table. Gates and flip-flops change their outputs after their delays, through a
   queue of events per output (a new event drops the ones pending at or after its time, XSPICE's
   transport delay). The analogue side meets them through bridges:
     ADC  an analogue node read as a level: below lo 0, above hi 1, between X (XSPICE's
          adc_bridge), or with hysteresis (hyst: holds its level between lo and hi). With rail
          nodes, lo and hi are shares of the rail's voltage (a CMOS input's thresholds).
     DAC  a level driven as a voltage: v(out) − (1 − s)·v(lo) − s·v(hi) = c. Without rails (lo = hi,
          the reference) c moves from level to level at the slopes out of t_rise and t_fall, as
          XSPICE's dac_bridge; with rails, s moves between 0 and 1 the same way (a CMOS output
          swinging rail to rail).
   The engine asks for the next event time (a breakpoint for its steps), for where an input
   crossed a threshold within a step (the step is cut there), and hands over each accepted time
   (advance), after which the DACs it drives may have started new ramps.

   Primitives: XSPICE's and, nand, or, nor, xor, xnor, buffer, inverter, open_c, open_e,
   tristate, pullup, pulldown, lut, dff, jkff, tff, srff, dlatch, srlatch, fdiv, and the
   app's own counter (a ripple binary counter), johnson (a 4017 decade counter), clock and
   pattern (sources).

   Element forms (as the netlist has them, nets as strings):
     { kind: "DIG", type, in: [net|null], out: [net|null], inv: { in: [bool], out: [bool] }, p: {…} }
     { kind: "ADC", nodes: [in] or [in, lo, hi], out: net, p: { lo, hi, rise, fall, hyst } }
     { kind: "DAC", nodes: [out, ref] or [out, lo, hi], in: net, p: { lo, hi, undef, trise, tfall } }
   ============================================================================= */
(function (root) {
  "use strict";
  const ZERO = 0, ONE = 1, UNK = 2;
  const STRONG = 0, RESIST = 1, HIZ = 2, UNDET = 3;
  // XSPICE's resolution of two drivers (idn_digital_resolve), indexed strength·3 + state
  const RESOLVE = [
    [0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2],
    [2, 1, 2, 1, 1, 1, 1, 1, 1, 2, 1, 2],
    [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    [0, 1, 2, 3, 5, 5, 3, 3, 3, 9, 11, 11],
    [0, 1, 2, 5, 4, 5, 4, 4, 4, 11, 10, 11],
    [0, 1, 2, 5, 5, 5, 5, 5, 5, 11, 11, 11],
    [0, 1, 2, 3, 4, 5, 6, 8, 8, 9, 11, 11],
    [0, 1, 2, 3, 4, 5, 8, 7, 8, 11, 10, 11],
    [0, 1, 2, 3, 4, 5, 8, 8, 8, 11, 11, 11],
    [0, 2, 2, 9, 11, 11, 9, 11, 11, 9, 11, 11],
    [2, 1, 2, 11, 10, 11, 11, 10, 11, 11, 10, 11],
    [2, 2, 2, 11, 11, 11, 11, 11, 11, 11, 11, 11]];
  const toggle = v => (v === UNK ? UNK : 1 - v);
  const D = 1e-9;   // XSPICE's default delays

  // the ports of each primitive, inputs then outputs (the SPICE line's order, spice-net.js)
  const PORTS = {
    and: [["in*"], ["out"]], nand: [["in*"], ["out"]], or: [["in*"], ["out"]], nor: [["in*"], ["out"]],
    xor: [["in*"], ["out"]], xnor: [["in*"], ["out"]], buffer: [["in"], ["out"]], inverter: [["in"], ["out"]],
    open_c: [["in"], ["out"]], open_e: [["in"], ["out"]], tristate: [["in", "enable"], ["out"]],
    pullup: [[], ["out"]], pulldown: [[], ["out"]], lut: [["in*"], ["out"]],
    dff: [["data", "clk", "set", "reset"], ["out", "Nout"]], jkff: [["j", "k", "clk", "set", "reset"], ["out", "Nout"]],
    tff: [["t", "clk", "set", "reset"], ["out", "Nout"]], srff: [["s", "r", "clk", "set", "reset"], ["out", "Nout"]],
    dlatch: [["data", "enable", "set", "reset"], ["out", "Nout"]], srlatch: [["s", "r", "enable", "set", "reset"], ["out", "Nout"]],
    fdiv: [["freq_in"], ["freq_out"]],
    sr595: [["ds", "shcp", "stcp", "reset", "enable"], ["q0", "q1", "q2", "q3", "q4", "q5", "q6", "q7", "q7s"]],
    encoder: [[], ["a", "b", "s"]], servo: [["sig"], ["move"]], irrecv: [[], ["o"]], sonar: [["trig"], ["echo"]], presence: [["enable*"], ["o"]]
  };
  const GATES = new Set(["and", "nand", "or", "nor", "xor", "xnor", "buffer", "inverter", "open_c", "open_e"]);

  function create(els) {
    const nets = new Map(), devs = [], adcs = [], dacs = new Map(), outs = [];
    const netOf = key => {
      if (key === null || key === undefined) return null;
      let n = nets.get(key);
      if (!n) { n = { key, v: ZERO, s: UNDET, drv: [], fan: [], rt: [0], rv: [ZERO] }; nets.set(key, n); }
      return n;
    };
    const mkOut = (dev, k, key, inv) => {
      const net = netOf(key); if (!net) return null;
      const o = { dev, k, net, inv: !!inv, st: ZERO, sg: UNDET, pend: [] };
      net.drv.push(o); outs.push(o); return o;
    };
    els.forEach(e => {
      if (e.kind === "DIG") {
        const d = { id: e.id, type: e.type, p: Object.assign({}, e.p), ins: [], outs: [], wake: Infinity };
        // (what a live run moves by hand starts where the sheet has it: a ranger's object, cm)
        if (e.live && typeof e.live.pos === "number") d.p.live0 = e.live.pos;
        (e.in || []).forEach((key, k) => { const net = netOf(key); d.ins.push(net ? { net, inv: !!(e.inv && e.inv.in && e.inv.in[k]) } : null); if (net) net.fan.push(d); });
        (e.out || []).forEach((key, k) => d.outs.push(mkOut(d, k, key, e.inv && e.inv.out && e.inv.out[k])));
        devs.push(d);
      } else if (e.kind === "ADC") {
        const p = Object.assign({ lo: 0.1, hi: 0.9, rise: D, fall: D }, e.p);
        const a = { id: e.id, type: "adc", nodes: e.nodes, rail: e.nodes.length >= 3, p, lvl: UNK, ins: [], outs: [] };
        a.outs.push(mkOut(a, 0, e.out, e.inv)); adcs.push(a); devs.push(a);
      } else if (e.kind === "DAC") {
        const p = Object.assign({ lo: 0, hi: 1, trise: D, tfall: D }, e.p);
        if (p.undef === undefined) p.undef = (p.lo + p.hi) / 2;
        const net = netOf(e.in);
        const d = { id: e.id, type: "dac", rail: e.nodes.length >= 3 && e.nodes[1] !== e.nodes[2], p, ins: [net ? { net, inv: !!e.inv } : null], outs: [], drive: UNK, t0: 0, v0: p.undef };
        if (net) net.fan.push(d);
        dacs.set(e.id, d); devs.push(d);
      }
    });
    // microcontroller boards (mcu-boards.js, mcu-sketch.js): each runs its sketch on the simulation's clock
    const mcus = new Map();
    const sim = { nets, devs, adcs, dacs, mcus, kick: false, t: 0, x: null, mcuHold: false };
    const eps = t => Math.abs(t) * 1e-12 + 1e-21;

    // --- the queue -----------------------------------------------------------------
    const pending = new Set();
    function post(o, st, sg, t) {
      if (!o) return;
      if (o.inv && sg !== HIZ) st = toggle(st);
      while (o.pend.length && o.pend[o.pend.length - 1].t >= t) o.pend.pop();
      o.pend.push({ t, st, sg }); pending.add(o);
    }
    function resolve(net) {
      const dr = net.drv;
      if (!dr.length) return [ZERO, UNDET];
      let r = dr[0].sg * 3 + dr[0].st;
      for (let i = 1; i < dr.length; i++) r = RESOLVE[r][dr[i].sg * 3 + dr[i].st];
      return [r % 3, Math.floor(r / 3)];
    }
    const inp = (d, k) => { const q = d.ins[k]; if (!q) return null; return q.inv ? toggle(q.net.v) : q.net.v; };

    // --- the primitives --------------------------------------------------------------
    // a gate's output: changed only when its value does, after the rise or fall delay (to X: by the old value)
    function gateOut(d, val, sg, t, dc, rise, fall) {
      if (val === d.o && sg === d.os) return;
      const dl = val === ZERO ? fall : val === ONE ? rise : d.o === ZERO ? rise : fall;
      d.o = val; d.os = sg;
      post(d.outs[0], val, sg, dc ? t : t + dl);
    }
    function gate(d, t, dc) {
      const p = d.p, n = d.ins.length, rise = p.rise_delay !== undefined ? p.rise_delay : D, fall = p.fall_delay !== undefined ? p.fall_delay : D;
      let v;
      switch (d.type) {
        case "and": case "nand": v = ONE; for (let k = 0; k < n; k++) { const x = inp(d, k); if (x === ZERO) { v = ZERO; break; } if (x === UNK) v = UNK; } if (d.type === "nand") v = toggle(v); break;
        case "or": case "nor": v = ZERO; for (let k = 0; k < n; k++) { const x = inp(d, k); if (x === ONE) { v = ONE; break; } if (x === UNK) v = UNK; } if (d.type === "nor") v = toggle(v); break;
        case "xor": case "xnor": v = ZERO; for (let k = 0; k < n; k++) { const x = inp(d, k); if (x === UNK) { v = UNK; break; } if (x === ONE) v = toggle(v); } if (d.type === "xnor") v = toggle(v); break;
        case "buffer": v = inp(d, 0); break;
        case "inverter": v = toggle(inp(d, 0)); break;
        case "open_c": { v = inp(d, 0); const od = p.open_delay !== undefined ? p.open_delay : D; gateOut(d, v, v === ZERO ? STRONG : v === ONE ? HIZ : UNDET, t, dc, od, fall); return; }
        case "open_e": { v = inp(d, 0); const od = p.open_delay !== undefined ? p.open_delay : D; gateOut(d, v, v === ONE ? STRONG : v === ZERO ? HIZ : UNDET, t, dc, rise, od); return; }
      }
      gateOut(d, v, STRONG, t, dc, rise, fall);
    }
    // flip-flops and latches: XSPICE's set/reset, then clock (or enable) rules, the rise or fall
    // delay added to the clock's (set's, reset's) own
    function ffEval(d, t, dc) {
      const p = d.p, ty = d.type, ni = d.ins.length;
      const set = d.ins[ni - 2] ? inp(d, ni - 2) : ZERO, reset = d.ins[ni - 1] ? inp(d, ni - 1) : ZERO;
      const latch = ty === "dlatch" || ty === "srlatch";
      const clkK = ty === "dff" || ty === "dlatch" ? 1 : ty === "tff" ? 1 : 2, clk = inp(d, clkK);
      const pv = (k, def) => (p[k] !== undefined ? p[k] : def);
      const next = q => {
        switch (ty) {
          case "dff": case "dlatch": return inp(d, 0);
          case "tff": { const x = inp(d, 0); return x === ONE ? toggle(q) : x === ZERO ? q : UNK; }
          case "jkff": { const j = inp(d, 0), k = inp(d, 1); if (j === UNK || k === UNK) return UNK; return j ? (k ? toggle(q) : ONE) : (k ? ZERO : q); }
          default: { const s = inp(d, 0), r = inp(d, 1); if (s === UNK || r === UNK) return UNK; return s ? (r ? UNK : ONE) : (r ? ZERO : q); }   // srff, srlatch
        }
      };
      const keep = () => { d.oset = set; d.oreset = reset; d.oclk = clk; d.od0 = inp(d, 0); d.od1 = ni > 4 ? inp(d, 1) : null; };
      if (dc) {
        let q = Math.round(pv("ic", 0)); q = q === 1 ? ONE : q === 0 ? ZERO : UNK;
        if (latch && clk === ONE) q = next(q);
        if (set === ONE && reset === ZERO) q = ONE; else if (set === ZERO && reset === ONE) q = ZERO; else if (set === ONE && reset === ONE) q = UNK;
        d.q = q; post(d.outs[0], q, STRONG, t); post(d.outs[1], toggle(q), STRONG, t); keep(); return;
      }
      const old = d.q;
      let q = old, dl = 0;
      if (set !== d.oset) {
        dl = pv("set_delay", D);
        if (set === ONE) q = reset !== ONE ? ONE : UNK;
        else if (reset === ONE) q = ZERO;
      } else if (reset !== d.oreset) {
        dl = pv("reset_delay", D);
        if (reset === ONE) q = set !== ONE ? ZERO : UNK;
        else if (set === ONE) q = ONE;
      } else if (reset !== ONE && set !== ONE) {
        if (!latch) {
          if (clk !== d.oclk && clk === ONE) { q = next(old); dl = pv("clk_delay", D); }
        } else if (clk !== d.oclk) {
          if (clk === ONE) { q = next(old); dl = pv("enable_delay", D); }
        } else if (clk === ONE && (inp(d, 0) !== d.od0 || (ni > 4 && inp(d, 1) !== d.od1))) {
          q = next(old); dl = pv(ty === "dlatch" ? "data_delay" : "sr_delay", D);
        }
      }
      keep();
      if (q === old) return;
      const rise = pv("rise_delay", D), fall = pv("fall_delay", D);
      const up = q === ONE || (q === UNK && old === ZERO);
      d.q = q;
      post(d.outs[0], q, STRONG, t + dl + (up ? rise : fall));
      post(d.outs[1], toggle(q), STRONG, t + dl + (up ? fall : rise));
    }
    // the shift registers of the logic ICs (cad-components.js LOGIC_ICS, kind "shreg"), by p.chip; inputs
    // and outputs in the order SHREG_IO there lists them, every input at its pin's own level (an active-low
    // pin is read low = on here). Bit 0 of d.c is the first stage (Q0, Q1 of a CD4000 part), each shift
    // moving the stages one up with the serial input into bit 0 (a 74HC299 shifting left: one down)
    //   164  DSA DSB CP MR | Q0…Q7               SIPO, DSA AND DSB in, MR low clears
    //   165  DS CP CE PL D0…D7 | Q7 Q7N          PISO, PL low loads at once, clock = CP OR CE
    //   166  DS CP CE PE MR D0…D7 | Q7          PISO, PE low loads on the clock, MR low clears
    //   4021 SER CLK PS PI1…PI8 | Q6 Q7 Q8      PISO, PS high loads at once
    //   4015 DATA CLK RST | Q1…Q4                SIPO, RST high clears
    //   4094 DATA CLK STR OE | Q1…Q8 QS QSN      SIPO, latch open while STR high, Q1…Q8 3-state (OE high:
    //                                            on), QS the last stage, QSN (Q'S) the last stage taken on the falling clock
    //   299  DSR DSL CP S0 S1 MR OE1 OE2 IO0…IO7 | IO0…IO7 Q0 Q7   universal: S1 S0 = 00 hold, 01 shift
    //                                            right, 10 shift left, 11 load from the I/O pins (their outputs off)
    // and, also by p.chip, the 3-state buffers and the TPIC power shift registers:
    //   125  OE A | Y                               Y follows A while OE is low, else 3-state
    //   244  1OE 1A1…1A4 2OE 2A1…2A4 | 1Y1…1Y4 2Y1…2Y4   two groups of four, each with its OE
    //   541  OE1 OE2 A1…A8 | Y1…Y8                  both OE low: on
    //   245  DIR OE A1…A8 B1…B8 | A1…A8 B1…B8        OE low: DIR high drives B from A, low A from B
    //   5916 SDI CLK LE OE | OUT0…OUT7 SDO      the TLC5916: shift on CLK, latch open while LE is high, an OUT's
    //                                            net 1 (its current sink on) while its bit is 1 and OE low; p.ondelay, p.offdelay
    //   6B595, 6C595  SERIN SRCK CLR RCK G | DRAIN0…DRAIN7 SEROUT   a 595 with open-drain outputs: a drain is on
    //                                            (low, strong) while its register bit is 1 and G low, else open
    //                                            (high impedance); RCK copies the stages as they were before a
    //                                            simultaneous SRCK edge
    // p.delay: clock to output (a buffer's data to output); p.edelay: a buffer's or a TPIC's enable to its outputs;
    // p.pdelay: RCK to a TPIC's drains;
    // p.delay: clock to output; p.pdelay: clock to the 4094's parallel outputs, p.sdelay: strobe to them, p.edelay: OE to them,
    // p.ndelay: the falling clock to Q'S
    function shreg(d, t, dc) {
      const p = d.p, ch = String(p.chip), nIn = d.ins.length, I = k => (d.ins[k] ? inp(d, k) : null);
      const v = new Array(nIn); for (let k = 0; k < nIn; k++) v[k] = I(k);
      const old = d.old || v, up = k => v[k] === ONE && old[k] === ZERO, dn = k => v[k] === ZERO && old[k] === ONE;
      const one = k => (v[k] === ONE ? 1 : 0), word = (k0, n) => { let w = 0; for (let i = 0; i < n; i++) if (v[k0 + i] === ONE) w |= 1 << i; return w; };
      const dl = dc ? 0 : p.delay !== undefined ? p.delay : D;
      if (dc || d.c === undefined) { d.c = 0; d.lat = 0; d.qsn = 0; d.ob = []; }
      let pdl = dl;   // the delay of this change on the parallel outputs
      // the clock: rising edges of CP OR CE (the 165 and 166 gate their clock with CE that way)
      const orClk = (a, b) => (v[a] === ONE || v[b] === ONE ? ONE : v[a] === ZERO && v[b] === ZERO ? ZERO : UNK);
      switch (ch) {
        case "164":
          if (v[3] === ZERO) d.c = 0;
          else if (up(2)) d.c = ((d.c << 1) | (one(0) & one(1))) & 255;
          break;
        case "165": {
          const ck = orClk(1, 2);
          if (v[3] === ZERO) d.c = word(4, 8);
          else if (ck === ONE && d.ock === ZERO) d.c = ((d.c << 1) | one(0)) & 255;
          d.ock = ck;
          break;
        }
        case "166": {
          const ck = orClk(1, 2);
          if (v[4] === ZERO) d.c = 0;
          else if (ck === ONE && d.ock === ZERO) d.c = v[3] === ZERO ? word(5, 8) : ((d.c << 1) | one(0)) & 255;
          d.ock = ck;
          break;
        }
        case "4021":
          if (v[2] === ONE) d.c = word(3, 8);
          else if (up(1)) d.c = ((d.c << 1) | one(0)) & 255;
          break;
        case "4015":
          if (v[2] === ONE) d.c = 0;
          else if (up(1)) d.c = ((d.c << 1) | one(0)) & 15;
          break;
        case "4094": {
          // the stages show a clock edge's shift only after the clock's delay (d.cAt); the latch takes what
          // they show, so a strobe falling before then keeps the old byte (as XSPICE's d_dlatch behind d_dff)
          const seen = () => (t >= d.cAt - eps(t) ? d.c : d.cPrev), pd = p.pdelay !== undefined ? p.pdelay : dl, sd = p.sdelay !== undefined ? p.sdelay : dl;
          if (d.cAt === undefined) { d.cAt = 0; d.cPrev = 0; }
          if (dn(1)) { const b = (seen() >> 7) & 1; if (b !== d.qsn) { d.qsn = b; post(d.outs[9], b, STRONG, t + (p.ndelay !== undefined ? p.ndelay : dl)); } }
          if (up(1)) { d.cPrev = seen(); d.c = ((d.c << 1) | one(0)) & 255; d.cAt = t + dl; }
          if (v[2] === ONE) {
            if (up(2)) { d.lat = d.c; pdl = t < d.cAt ? Math.max(sd, d.cAt - t + pd - dl) : sd; }
            else if (up(1)) { d.lat = d.c; pdl = pd; }
          } else if (dn(2) && d.lat !== seen()) { d.lat = seen(); pdl = 0; }
          if (dc) pdl = 0;
          break;
        }
        case "5916":
          // the stages on CLK rising; the latch open while LE is high
          if (up(1)) d.c = ((d.c << 1) | one(0)) & 255;
          if (v[2] === ONE) d.lat = d.c;
          break;
        case "6B595": case "6C595":
          // (the register first: RCK takes the stages as they were before this SRCK edge)
          if (up(3)) { d.lat = d.c; d.rck = true; } else d.rck = false;
          if (v[2] === ZERO) d.c = 0;
          else if (up(1)) d.c = ((d.c << 1) | one(0)) & 255;
          break;
        case "299": {
          const s0 = v[3], s1 = v[4];
          if (v[5] === ZERO) d.c = 0;
          else if (up(2)) {
            if (s0 === ONE && s1 === ZERO) d.c = ((d.c << 1) | one(0)) & 255;
            else if (s0 === ZERO && s1 === ONE) d.c = (d.c >> 1) | (one(1) << 7);
            else if (s0 === ONE && s1 === ONE) d.c = word(8, 8);
          }
          break;
        }
      }
      // the outputs: [level, strength, delay] each, posted when they change
      const sg3 = en => (en === true ? STRONG : en === false ? HIZ : UNDET), bit = (w, i) => (w >> i) & 1;
      const o = [];
      switch (ch) {
        case "164": for (let i = 0; i < 8; i++) o.push([bit(d.c, i), STRONG]); break;
        case "165": o.push([bit(d.c, 7), STRONG], [1 - bit(d.c, 7), STRONG]); break;
        case "166": o.push([bit(d.c, 7), STRONG]); break;
        case "4021": o.push([bit(d.c, 5), STRONG], [bit(d.c, 6), STRONG], [bit(d.c, 7), STRONG]); break;
        case "4015": for (let i = 0; i < 4; i++) o.push([bit(d.c, i), STRONG]); break;
        case "4094": { const en = sg3(v[3] === ONE ? true : v[3] === ZERO ? false : null); for (let i = 0; i < 8; i++) o.push([bit(d.lat, i), en]); o.push([bit(d.c, 7), STRONG]); break; }
        case "125": o.push([v[1], sg3(v[0] === ZERO ? true : v[0] === ONE ? false : null)]); break;
        case "244": {
          const e1 = sg3(v[0] === ZERO ? true : v[0] === ONE ? false : null), e2 = sg3(v[5] === ZERO ? true : v[5] === ONE ? false : null);
          for (let i = 0; i < 4; i++) o.push([v[1 + i], e1]);
          for (let i = 0; i < 4; i++) o.push([v[6 + i], e2]);
          break;
        }
        case "541": { const en = sg3(v[0] === ZERO && v[1] === ZERO ? true : v[0] === ONE || v[1] === ONE ? false : null); for (let i = 0; i < 8; i++) o.push([v[2 + i], en]); break; }
        case "245": {
          const oe = v[1], dir = v[0], ab = sg3(oe === ONE || dir === ZERO ? false : oe === ZERO && dir === ONE ? true : null), ba = sg3(oe === ONE || dir === ONE ? false : oe === ZERO && dir === ZERO ? true : null);
          for (let i = 0; i < 8; i++) o.push([v[10 + i], ba]);
          for (let i = 0; i < 8; i++) o.push([v[2 + i], ab]);
          break;
        }
        case "5916": {
          // an output's logic net turns its current sink on (1) or off
          for (let i = 0; i < 8; i++) o.push([(d.lat >> i) & 1 && v[3] === ZERO ? 1 : 0, STRONG]);
          o.push([bit(d.c, 7), STRONG]);
          break;
        }
        case "6B595": case "6C595": {
          const g = v[4];
          for (let i = 0; i < 8; i++) o.push([0, (d.lat >> i) & 1 ? sg3(g === ZERO ? true : g === ONE ? false : null) : HIZ]);
          o.push([bit(d.c, 7), STRONG]);
          break;
        }
        case "299": {
          const off = v[6] === ONE || v[7] === ONE || (v[3] === ONE && v[4] === ONE), on = v[6] === ZERO && v[7] === ZERO && !(v[3] === ONE && v[4] === ONE);
          const en = sg3(on ? true : off ? false : null);
          for (let i = 0; i < 8; i++) o.push([bit(d.c, i), en]);
          o.push([bit(d.c, 0), STRONG], [bit(d.c, 7), STRONG]);
          break;
        }
      }
      o.forEach(([b, sg], k) => {
        const was = d.ob[k];
        if (!dc && was && was[0] === b && was[1] === sg) return;
        // an enable changing alone: the enable's delay
        const ed = p.edelay !== undefined ? p.edelay : dl;
        const own = ch === "4094" && k < 8 ? (was && was[0] === b ? ed : pdl) : /^(125|244|541|245)$/.test(ch) ? (was && was[0] === b ? ed : dl)
          : (ch === "6B595" || ch === "6C595") && k < 8 ? (d.rck ? (p.pdelay !== undefined ? p.pdelay : dl) : ed)
            : ch === "5916" && k < 8 ? (b ? p.ondelay : p.offdelay) : dl;
        d.ob[k] = [b, sg];
        post(d.outs[k], b, sg, t + (dc ? 0 : own));
      });
      if (dc && ch === "4094") post(d.outs[9], 0, STRONG, t);
      d.old = v;
    }
    function evalDev(d, t, dc) {
      const p = d.p;
      if (GATES.has(d.type)) return gate(d, t, dc);
      switch (d.type) {
        case "tristate": {
          const en = inp(d, 1), sg = en === ZERO ? HIZ : en === ONE ? STRONG : UNDET, v = inp(d, 0);
          if (v === d.o && sg === d.os) return;
          d.o = v; d.os = sg; post(d.outs[0], v, sg, dc ? t : t + (p.delay !== undefined ? p.delay : D));
          return;
        }
        case "pullup": case "pulldown": if (dc) post(d.outs[0], d.type === "pullup" ? ONE : ZERO, RESIST, t); return;
        case "lut": {
          let idx = 0, v = ZERO;
          for (let k = 0; k < d.ins.length; k++) { const x = inp(d, k); if (x === UNK) { v = UNK; break; } if (x === ONE) idx += 1 << k; }
          if (v !== UNK) { const ch = String(p.table_values || "0")[idx]; v = ch === "1" ? ONE : ch === "0" ? ZERO : UNK; }
          gateOut(d, v, STRONG, t, dc, p.rise_delay !== undefined ? p.rise_delay : D, p.fall_delay !== undefined ? p.fall_delay : D);
          return;
        }
        case "dff": case "jkff": case "tff": case "srff": case "dlatch": case "srlatch": return ffEval(d, t, dc);
        case "fdiv": {
          const div = Math.round(p.div_factor || 2), high = Math.round(p.high_cycles !== undefined ? p.high_cycles : 1), x = inp(d, 0);
          if (dc) {
            let c = Math.round(p.i_count || 0);
            if (div <= c || c < 0) { c = 0; post(d.outs[0], ZERO, STRONG, t); }
            if (c > 0 && c <= high) post(d.outs[0], ONE, STRONG, t);
            d.c = c; d.oin = x; return;
          }
          if (x !== d.oin && x === ONE) {
            d.c++;
            if (d.c === div + 1 || d.c === 1) { d.c = 1; post(d.outs[0], ONE, STRONG, t + (p.rise_delay !== undefined ? p.rise_delay : D)); }
            else if (d.c === high + 1) post(d.outs[0], ZERO, STRONG, t + (p.fall_delay !== undefined ? p.fall_delay : D));
          }
          d.oin = x; return;
        }
        case "counter": {
          // a ripple binary counter: counts on the clock's falling (or rising) edge, its bits
          // following one another by stage; reset (high) clears it
          const bits = d.outs.length, clk = inp(d, 0), rst = d.ins[1] ? inp(d, 1) : ZERO, mask = Math.pow(2, bits);
          const emit = (c, dl, stage) => { for (let i = 0; i < bits; i++) { const b = Math.floor(c / Math.pow(2, i)) % 2; if (dc || b !== Math.floor(d.c / Math.pow(2, i)) % 2) post(d.outs[i], b, STRONG, dc ? t : t + dl + stage * i); } d.c = c; };
          if (dc) { d.c = 0; emit(0, 0, 0); d.oclk = clk; d.orst = rst; return; }
          if (rst === ONE) { if (d.c !== 0) emit(0, p.reset_delay !== undefined ? p.reset_delay : D, 0); }
          else if (rst === ZERO && clk !== d.oclk && (p.edge === "rise" ? clk === ONE && d.oclk === ZERO : clk === ZERO && d.oclk === ONE)) emit((d.c + 1) % mask, p.delay !== undefined ? p.delay : D, p.stage || 0);
          d.oclk = clk; d.orst = rst; return;
        }
        case "sr595": {
          // a 74HC595: eight bits shifted in on the shift clock's rising edge (the newest in Q0's stage), copied
          // to the outputs' register on the storage clock's rising edge; reset clears the shift stages only;
          // the outputs let go (high impedance) while not enabled; Q7S is the last stage, for the next chip
          const ds = inp(d, 0), sh = inp(d, 1), stc = inp(d, 2), rst = d.ins[3] ? inp(d, 3) : ZERO, en = d.ins[4] ? inp(d, 4) : ONE, dl = dc ? 0 : p.delay !== undefined ? p.delay : D;
          const sg = en === ONE ? STRONG : en === ZERO ? HIZ : UNDET;
          const outQ = force => { for (let i = 0; i < 8; i++) { const b = (d.st >> i) & 1; if (force || b !== ((d.sto >> i) & 1) || sg !== d.sg) post(d.outs[i], b, sg, t + dl); } d.sto = d.st; d.sg = sg; };
          if (dc) { d.c = 0; d.st = 0; d.sto = 0; d.sg = sg; outQ(true); post(d.outs[8], ZERO, STRONG, t); d.osh = sh; d.ostc = stc; return; }
          const was7 = (d.c >> 7) & 1, stRise = stc === ONE && d.ostc === ZERO, before = d.c;
          if (rst === ONE) d.c = 0;
          else if (rst === ZERO && sh === ONE && d.osh === ZERO) d.c = ((d.c << 1) | (ds === ONE ? 1 : 0)) & 255;
          if (((d.c >> 7) & 1) !== was7) post(d.outs[8], (d.c >> 7) & 1, STRONG, t + dl);
          // both clocks tied together: the outputs take what the shift stages held before this edge
          if (stRise) d.st = before;
          if (stRise || sg !== d.sg) outQ(false);
          d.osh = sh; d.ostc = stc; return;
        }
        case "shreg": return shreg(d, t, dc);
        case "johnson": {
          // a CD4017: counts on the clock's rising edge with clock-enable low (or enable falling
          // with the clock high); one of ten outputs high, carry high for counts 0 to 4
          const clk = inp(d, 0), ce = d.ins[1] ? inp(d, 1) : ZERO, rst = d.ins[2] ? inp(d, 2) : ZERO, dl = dc ? 0 : p.delay !== undefined ? p.delay : D;
          const emit = c => { for (let i = 0; i < 10; i++) if (dc || i === c || i === d.c) post(d.outs[i], i === c ? ONE : ZERO, STRONG, t + dl); if (dc || (c < 5) !== (d.c < 5)) post(d.outs[10], c < 5 ? ONE : ZERO, STRONG, t + dl); d.c = c; };
          if (dc) { d.c = 0; emit(0); }
          else if (rst === ONE) { if (d.c !== 0) emit(0); }
          else if (rst === ZERO && ((clk === ONE && d.oclk === ZERO && ce === ZERO) || (ce === ZERO && d.oce === ONE && clk === ONE))) emit((d.c + 1) % 10);
          d.oclk = clk; d.oce = ce; return;
        }
        case "clock": {
          // high for duty·period from delay, each period
          const per = p.period, hi = per * (p.duty !== undefined ? p.duty : 0.5), t0 = p.delay || 0;
          // (the phase within the period to the time's own rounding: % on a long run's time loses a pulse now and then)
          const level = tt => { if (tt < t0 - eps(tt)) return ZERO; const k = Math.floor((tt - t0) / per + 1e-9), ph = tt - t0 - k * per; return ph < hi - eps(tt) || per - ph < eps(tt) ? ONE : ZERO; };
          const nextEdge = tt => { if (tt < t0 - eps(tt)) return t0; const k = Math.floor((tt - t0) / per + 1e-9), a = t0 + k * per + hi; return a > tt + eps(tt) ? a : t0 + (k + 1) * per; };
          post(d.outs[0], level(t), STRONG, t);
          d.wake = nextEdge(t);
          return;
        }
        case "pattern": {
          // bits one after another, tbit each, from delay (repeat: from the start again)
          const bits = String(p.bits || "0"), tb = p.tbit, t0 = p.delay || 0, n = bits.length;
          const ofs = tt => { if (tt < t0 - eps(tt)) return -1; const k = Math.floor((tt - t0) / tb + 1e-9); return p.repeat ? k % n : Math.min(k, n - 1); };
          const k = ofs(t), ch = k < 0 ? String(p.idle || "0") : bits[k];
          post(d.outs[0], ch === "1" ? ONE : ch === "0" ? ZERO : UNK, STRONG, t);
          if (t < t0 - eps(t)) d.wake = t0;
          else { const kk = Math.floor((t - t0) / tb + 1e-9) + 1; d.wake = p.repeat || kk < n ? t0 + kk * tb : Infinity; }
          return;
        }
        case "encoder": {
          // a rotary encoder's contacts (1: closed): A and B to the common, and the push switch. Its plan
          // (encPlan) holds the changes to come, in time order; a live run adds to it (sim.poke)
          if (dc || !d.q) { d.q = encPlan(p); d.st = [0, 0, p.down ? 1 : 0]; d.pos = 0; d.end = d.q.length ? d.q[d.q.length - 1][0] : 0; for (let k = 0; k < 3; k++) post(d.outs[k], d.st[k] ? ONE : ZERO, STRONG, t); }
          if (!dc) while (d.q.length && d.q[0][0] <= t + eps(t)) {
            const ev = d.q.shift(); d.st[ev[1]] = ev[2]; if (ev[3]) d.pos += ev[3]; post(d.outs[ev[1]], ev[2] ? ONE : ZERO, STRONG, t);
            // an optical encoder's index (p.ppr cycles a turn): Z on for the quarter of a cycle after each whole turn
            if (p.ppr && ev[1] !== 2) {
              const z = ev[3] !== 0 ? (((d.pos % p.ppr) + p.ppr) % p.ppr === 0 ? 1 : 0) : 0;
              if (z !== d.st[2]) { d.st[2] = z; if (z) d.turns = (d.turns || 0) + 1; post(d.outs[2], z ? ONE : ZERO, STRONG, t); }
            }
          }
          d.wake = !dc && d.q.length ? d.q[0][0] : Infinity;
          return;
        }
        case "irrecv": {
          // an infrared receiver's output stage (1: pulled low, a burst of the carrier is seen): its plan holds
          // the edges of the frames to come, [t, on, frame]; a live run adds to it (sim.poke). A key held goes
          // on repeating until it is let go
          if (dc || !d.q) { d.q = []; d.end = 0; d.n = 0; d.last = null; d.held = null; d.st = 0; (p.sends || []).forEach(s => irSend(d, s, s.at || 0, s.hold || 0)); d.q.sort((a, b) => a[0] - b[0]); post(d.outs[0], ZERO, STRONG, t); }
          if (!dc) {
            if (d.held && d.held.next <= t + 0.02) irNext(d);
            while (d.q.length && d.q[0][0] <= t + eps(t)) { const ev = d.q.shift(); d.st = ev[1]; if (ev[2]) { d.n++; d.last = ev[2]; } post(d.outs[0], ev[1] ? ONE : ZERO, STRONG, t); }
          }
          d.wake = !dc && d.q.length ? d.q[0][0] : !dc && d.held ? d.held.next - 0.02 : Infinity;
          return;
        }
        case "sonar": {
          // an ultrasonic ranger: a pulse on TRIG (p.trig or longer) starts a measurement; after p.delay ECHO goes
          // high for the sound's time there and back to the object (d.cm away, at p.c m/s), or p.none when
          // nothing is in range. A trigger while it is still measuring is not seen
          const tg = inp(d, 0);
          if (dc || d.cm === undefined) { d.cm = p.live0 !== undefined ? p.live0 : 50; d.ot = tg; d.up = null; d.busy = -Infinity; d.q = []; d.n = 0; d.w = 0; d.st = 0; d.notes = []; d.said = new Set(); post(d.outs[0], ZERO, STRONG, t); if (dc) return; }
          if (tg !== d.ot) {
            if (tg === ONE) d.up = t;
            else if (tg === ZERO && d.ot === ONE && d.up !== null) {
              const w = t - d.up;
              if (w < p.trig) { if (!d.said.has("short")) { d.said.add("short"); d.notes.push(`a pulse of ${(w * 1e6).toFixed(1)} µs on TRIG is too short to start it (10 µs or more)`); } }
              else if (t < d.busy) { if (!d.said.has("busy")) { d.said.add("busy"); d.notes.push("TRIG pulsed while it was still measuring: not seen. Wait for ECHO to fall (60 ms between measurements is safe)"); } }
              else {
                const cm = d.cm, echo = !(cm > 0) || cm > p.max * 1.05 ? p.none : 2 * Math.max(cm, p.min) / 100 / p.c;
                d.q = [[t + p.delay, 1], [t + p.delay + echo, 0]]; d.busy = t + p.delay + echo; d.n++; d.w = echo;
              }
            }
            d.ot = tg;
          }
          while (d.q.length && d.q[0][0] <= t + eps(t)) { const ev = d.q.shift(); d.st = ev[1]; post(d.outs[0], ev[1] ? ONE : ZERO, STRONG, t); }
          d.wake = d.q.length ? d.q[0][0] : Infinity;
          return;
        }
        case "presence": {
          // a motion sensor: OUT high once something moves (the plan's [t, 1] … [t, 0], or a hand in Run live),
          // for p.hold after the movement ends (p.retrig: a movement while high starts the hold again; else one
          // pulse, then p.block blind); a low on its enable input (CDS) stops it looking
          const en = d.ins.length && d.ins[0] ? inp(d, 0) !== ZERO : true;
          if (dc || d.q === undefined) { d.q = []; (p.events || []).forEach(([a, b]) => d.q.push([a, 1], [b, 0])); d.q.sort((a, b) => a[0] - b[0]); d.mv = 0; d.st = 0; d.until = -Infinity; d.blockTo = -Infinity; d.n = 0; post(d.outs[0], ZERO, STRONG, t); if (dc) return; }
          while (d.q.length && d.q[0][0] <= t + eps(t)) { const ev = d.q.shift(); if (d.mv && !ev[1] && d.st && p.retrig && en) d.until = Math.max(d.until, ev[0] + p.hold); d.mv = ev[1]; }
          if (d.mv && en) {
            if (!d.st) { if (t >= d.blockTo - eps(t)) { d.st = 1; d.n++; d.until = t + p.hold; post(d.outs[0], ONE, STRONG, t); } }
            else if (p.retrig) d.until = Math.max(d.until, t + p.hold);
          }
          if (d.st && t >= d.until - eps(t)) { d.st = 0; d.blockTo = t + (p.block || 0); post(d.outs[0], ZERO, STRONG, t); if (d.mv && en && !p.block) { d.st = 1; d.n++; d.until = t + p.hold; post(d.outs[0], ONE, STRONG, t); } }
          d.wake = Math.min(d.q.length ? d.q[0][0] : Infinity, d.st ? d.until : d.mv && en && d.blockTo > t ? d.blockTo : Infinity);
          return;
        }
        case "servo": {
          // a hobby servo: the width of each pulse on its signal pin sets where the horn goes; it turns there
          // at its speed, drawing its running current on the way (the output "move"); with no pulse for
          // 60 ms it lets go and stays where it is
          const sig = inp(d, 0);
          if (dc || d.ang === undefined) { d.ang = p.rest !== undefined ? p.rest : 90; d.t0 = t; d.to = d.ang; d.us = 0; d.per = 0; d.up = null; d.last = -Infinity; d.osig = sig; d.track = [[t, d.ang]]; d.n = 0; d.said = new Set(); d.on = false; d.mv = false; d.notes = []; post(d.outs[0], ZERO, STRONG, t); if (dc) return; }
          const now = servoAt(d, t);
          if (p.cont) {
            // a continuous-rotation servo (FS90R): the pulse sets its speed and way, not a place; 1.5 ms (its
            // neutral, within a dead band) stops it
            if (d.rate === undefined) d.rate = 0;
            if (sig !== d.osig) {
              if (sig === ONE) { if (d.up !== null) d.per = t - d.up; d.up = t; }
              else if (sig === ZERO && d.osig === ONE && d.up !== null) {
                const us = (t - d.up) * 1e6, c = p.cont;
                d.us = us; d.last = t; d.n++;
                if (us >= (p.usMin || 500) - 250 && us <= (p.usMax || 2400) + 250) {
                  const off = us - c.neutral, x = Math.abs(off) <= c.dead ? 0 : Math.sign(off) * Math.min(1, (Math.abs(off) - c.dead) / (c.full - c.dead)), rate = x * (p.speed || 600);
                  if (Math.abs(rate - d.rate) > 0.5 || !d.on) { d.ang = now; d.t0 = t; d.rate = rate; d.track.push([t, now]); }
                  d.on = true;
                } else if (!d.said.has("width")) { d.said.add("width"); d.notes.push(`a pulse of ${us < 10 ? us.toFixed(1) : Math.round(us)} µs is not a servo pulse (about ${p.usMin || 500} to ${p.usMax || 2400} µs every 20 ms): it does not follow it`); }
              }
              d.osig = sig;
            }
            if (d.on && t - d.last > 0.06) { d.on = false; d.ang = now; d.t0 = t; d.rate = 0; d.track.push([t, now]); }
            const moving = d.on && d.rate !== 0;
            d.to = moving ? now + d.rate : now;
            if (moving !== !!d.mv) { d.mv = moving; post(d.outs[0], moving ? ONE : ZERO, STRONG, t); }
            d.wake = d.on ? d.last + 0.06 + 1e-9 : Infinity;
            return;
          }
          if (sig !== d.osig) {
            if (sig === ONE) { if (d.up !== null) d.per = t - d.up; d.up = t; }
            else if (sig === ZERO && d.osig === ONE && d.up !== null) {
              const us = (t - d.up) * 1e6;
              d.us = us; d.last = t; d.n++;
              if (us >= (p.usMin || 500) - 250 && us <= (p.usMax || 2400) + 250) {
                const span = p.span || 180, want = (us - (p.usMin || 500)) / ((p.usMax || 2400) - (p.usMin || 500)) * span, to = Math.max(0, Math.min(span, want));
                if (Math.abs(want - to) > 2 && !d.said.has("end")) { d.said.add("end"); (d.notes = d.notes || []).push(`a pulse of ${Math.round(us)} µs asks for a place past its end stop: a real one pushes against the stop there, hot and at its stall current`); }
                if (Math.abs(to - d.to) > 0.05 || !d.on) { d.ang = now; d.t0 = t; d.to = to; d.track.push([t, now]); }
                d.on = true;
              } else if (!d.said.has("width")) { d.said.add("width"); (d.notes = d.notes || []).push(`a pulse of ${us < 10 ? us.toFixed(1) : Math.round(us)} µs is not a servo pulse (about ${p.usMin || 500} to ${p.usMax || 2400} µs every 20 ms): it does not follow it`); }
            }
            d.osig = sig;
          }
          if (d.on && t - d.last > 0.06) { d.on = false; d.ang = now; d.t0 = t; d.to = now; d.track.push([t, now]); }
          const arrive = d.on && d.to !== d.ang ? d.t0 + Math.abs(d.to - d.ang) / (p.speed || 600) : -Infinity, moving = d.on && t < arrive - eps(t);
          if (d.on && !moving && d.to !== d.ang && (d.track[d.track.length - 1][1] !== d.to)) d.track.push([arrive, d.to]);
          if (moving !== !!d.mv) { d.mv = moving; post(d.outs[0], moving ? ONE : ZERO, STRONG, t); }
          d.wake = moving ? arrive : d.on ? d.last + 0.06 + 1e-9 : Infinity;
          return;
        }
        case "mcu": if (!dc) mcuEdges(d, t); return;
        case "dac": {
          const v = inp(d, 0) === null ? UNK : inp(d, 0);
          // a three-state output's bridge lets go while nothing drives its net
          const z = p.sw ? v !== ONE : !!(p.tri && d.ins[0] && d.ins[0].net.s === HIZ); if (z !== !!d.z) { d.z = z; sim.kick = true; if (p.sw) sim.snap = true; }
          if (dc) { d.drive = v; d.t0 = 0; d.v0 = dacLevel(d, v); return; }
          if (v === d.drive) return;
          d.v0 = dacAt(d, t); d.t0 = t; d.drive = v; sim.kick = true;
          return;
        }
      }
    }
    // where a servo's horn is at t (degrees): from ang at t0 toward its place at its speed
    const servoAt = (d, t) => { if (d.p.cont) return d.on && d.rate ? d.ang + d.rate * (t - d.t0) : d.ang; if (!d.on || d.to === d.ang) return d.on ? d.to : d.ang; const g = (t - d.t0) * (d.p.speed || 600); return g >= Math.abs(d.to - d.ang) ? d.to : d.ang + Math.sign(d.to - d.ang) * g; };
    // An encoder's changes, [t, contact (0 A, 1 B, 2 push), closed, detent step]: a detent is one full cycle of
    // both contacts (as an EC11's), A first when turned clockwise; each change bounces if p.bounce is set
    function encDetent(q, t0, tau, cw, bounce) {
      const first = cw ? 0 : 1, b = Math.min(bounce || 0, tau / 5);
      [[0, first, 1], [0.25, 1 - first, 1], [0.5, first, 0], [0.75, 1 - first, 0]].forEach(([f, k, on], i) => {
        const t = t0 + f * tau;
        q.push([t, k, on, i === 3 ? (cw ? 1 : -1) : 0]);
        if (b > 0) q.push([t + 0.25 * b, k, 1 - on, 0], [t + 0.5 * b, k, on, 0], [t + 0.7 * b, k, 1 - on, 0], [t + b, k, on, 0]);
      });
    }
    function encPress(q, t, down, bounce) { q.push([t, 2, down ? 1 : 0, 0]); if (bounce > 0) q.push([t + 0.25 * bounce, 2, down ? 0 : 1, 0], [t + 0.5 * bounce, 2, down ? 1 : 0, 0]); }
    function encPlan(p) {
      const q = [], tau = 1 / Math.max(p.rate || 10, 0.01), n = Math.max(0, Math.round(p.count || 0)), t0 = p.start || 0;
      if (p.motion === "cw" || p.motion === "ccw") for (let k = 0; k < n; k++) encDetent(q, t0 + k * tau, tau, p.motion === "cw", p.bounce);
      else if (p.motion === "both") for (let k = 0; k < 2 * n; k++) encDetent(q, t0 + k * tau, tau, k < n, p.bounce);
      if (p.press > 0) { encPress(q, p.press, true, p.bounce); encPress(q, p.press + (p.hold || 0.1), false, p.bounce); }
      return q.sort((a, b) => a[0] - b[0]);
    }
    // A remote control's frame as the receiver's output shows it: [t, on] edges from t0 (seconds), and when
    // it ends. NEC: 9 ms + 4.5 ms, 32 bits of 560 µs marks (space 560 µs: 0, 1690 µs: 1), address, its inverse
    // (or a 16-bit address), command, its inverse, each low bit first; held: 9 ms + 2.25 ms + 560 µs every
    // 110 ms. Samsung: 4.5 ms + 4.5 ms, the address twice, the whole frame again every 108 ms. Sony SIRC:
    // 2.4 ms, then 7 command and 5 address bits of 1.2 ms (1) or 600 µs (0) marks, 600 µs apart, every 45 ms
    // and three times at least
    const IR = { nec: { per: 0.110 }, samsung: { per: 0.108 }, sony: { per: 0.045, min: 3 } };
    function irFrame(s, t0, rep) {
      const ev = []; let t = t0;
      const mark = us => { ev.push([t, 1]); t += us * 1e-6; ev.push([t, 0]); }, space = us => { t += us * 1e-6; };
      const bits = (v, n) => { for (let k = 0; k < n; k++) { mark(560); space((v >> k) & 1 ? 1690 : 560); } };
      if (s.proto === "sony") { mark(2400); space(600); const v = (s.cmd & 0x7f) | ((s.addr & 0x1f) << 7); for (let k = 0; k < 12; k++) { mark((v >> k) & 1 ? 1200 : 600); space(600); } }
      else if (s.proto === "samsung") { mark(4500); space(4500); bits(s.addr & 0xff, 8); bits(s.addr & 0xff, 8); bits(s.cmd & 0xff, 8); bits(~s.cmd & 0xff, 8); mark(560); }
      else if (rep) { mark(9000); space(2250); mark(560); }
      else { mark(9000); space(4500); bits(s.addr & 0xff, 8); bits(s.addr > 0xff ? (s.addr >> 8) & 0xff : ~s.addr & 0xff, 8); bits(s.cmd & 0xff, 8); bits(~s.cmd & 0xff, 8); mark(560); }
      ev[0].push({ proto: s.proto || "nec", addr: s.addr, cmd: s.cmd, name: s.name || "", repeat: !!rep });
      return ev;
    }
    // a key pressed at t0 and held for so long (0: a short press); hold === true: until it is let go (a live run)
    function irSend(d, s, t0, hold) {
      const f = IR[s.proto] || IR.nec, t1 = Math.max(t0, d.end || 0), n = hold === true ? f.min || 1 : Math.max(f.min || 1, 1 + Math.floor((hold || 0) / f.per + 1e-9));
      for (let k = 0; k < n; k++) irFrame(s, t1 + k * f.per, k > 0).forEach(e => d.q.push(e));
      d.end = t1 + n * f.per;
      d.held = hold === true ? { s, next: d.end } : null;
    }
    function irNext(d) { const h = d.held, f = IR[h.s.proto] || IR.nec; irFrame(h.s, h.next, true).forEach(e => d.q.push(e)); h.next += f.per; d.end = h.next; d.q.sort((a, b) => a[0] - b[0]); }
    const dacLevel = (d, v) => { const p = d.rail ? { lo: 0, hi: 1, undef: 0.5 } : d.p; return v === ONE ? p.hi : v === ZERO ? p.lo : p.undef; };
    // the value the DAC drives at t: from v0 at t0 toward its level at XSPICE's slopes
    function dacAt(d, t) {
      const target = dacLevel(d, d.drive);
      if (d.v0 === target || t <= d.t0) return t <= d.t0 ? d.v0 : target;
      const span = d.rail ? 1 : d.p.hi - d.p.lo || 1, up = target > d.v0, slope = span / Math.max(up ? d.p.trise : d.p.tfall, 1e-15);
      const v = d.v0 + (up ? 1 : -1) * slope * (t - d.t0);
      return up ? Math.min(v, target) : Math.max(v, target);
    }
    function dacEnd(d) {
      const target = dacLevel(d, d.drive);
      if (d.v0 === target) return -Infinity;
      const span = d.rail ? 1 : d.p.hi - d.p.lo || 1, up = target > d.v0, slope = span / Math.max(up ? d.p.trise : d.p.tfall, 1e-15);
      return d.t0 + Math.abs(target - d.v0) / slope;
    }

    // --- the analogue side's reading of an ADC ------------------------------------------
    const vAt = (x, k) => (k > 0 ? x[k - 1] : 0);
    function adcU(a, x) {
      const v = vAt(x, a.nodes[0]);
      if (!a.rail) return v;
      const lo = vAt(x, a.nodes[1]), span = vAt(x, a.nodes[2]) - lo;
      return span > 1e-3 ? (v - lo) / span : 0;
    }
    function adcClass(a, u, last) {
      if (a.p.hyst) return u >= a.p.hi ? ONE : u <= a.p.lo ? ZERO : last === UNK ? (u >= (a.p.lo + a.p.hi) / 2 ? ONE : ZERO) : last;
      return u <= a.p.lo ? ZERO : u >= a.p.hi ? ONE : UNK;
    }
    function adcCheck(t, x, dc) {
      for (const a of adcs) {
        const v = adcClass(a, adcU(a, x), a.lvl);
        if (v === a.lvl) continue;
        const dl = dc ? 0 : v === ZERO ? a.p.fall : v === ONE ? a.p.rise : a.lvl === ONE ? a.p.fall : a.p.rise;
        a.lvl = v; post(a.outs[0], v, STRONG, t + dl);
      }
    }

    // --- microcontroller boards ---------------------------------------------------------
    // Element: { kind: "MCU", id, board, code, nodes: [gnd, vcc, reset, aref, pin…], keys: [pin key…], has: { reset, aref } }
    // (exact: true with hex, sym: the board runs its built program, mcu-avr.js; auto: true lets the interpreter stand in)
    // Each wired pin is two conductances, to the chip's supply (gh) and to its ground (gl): an output drives
    // through its resistance, a pull-up is its resistor, an input is open. The sketch runs between the
    // analogue steps: it reads the last accepted solution and sleeps until its wake time, which the engine
    // lands on (softTime: a time to step to, not a corner); a pin that changes its drive kicks the analogue side.
    const Z = 0, PU = 1, PD = 2, OUT = 3, DACM = 4;
    const Q_MIN = 10e-6, Q_MAX = 1e-3, Q_IRQ = 100e-6;   // the sketch's time slice; Q_IRQ the most while interrupts are on
    function mcuMake(e) {
      const board = root.McuBoards ? root.McuBoards.get(e.board) : null;
      if (!board || !root.McuSketch) throw new Error("the microcontroller boards (mcu-boards.js, mcu-sketch.js) are not loaded");
      const m = { id: e.id, type: "mcu", e, board, ins: [], outs: [], wake: Infinity, soft: Infinity, alarm: Infinity, kept: {}, pins: new Map(), run: null, off: 0, q: Q_MIN, powered: false, comp: null, log: [], floats: new Set(), resets: 0, t: 0 };
      board.pins.forEach(p => m.pins.set(p.key, mcuPin(p.key, -1)));
      (e.keys || []).forEach((key, k) => { const p = m.pins.get(key); if (p && (!e.wired || e.wired[k])) p.node = e.nodes[4 + k]; });
      // exact AVR mode (mcu-avr.js): the board runs its built program in an emulator, not the sketch's interpreter
      // (auto: with no program yet the interpreter runs the sketch; with a program older than the sketch it does too,
      // when it can run the sketch as it is now)
      let ex = !!e.exact;
      if (ex && e.auto && (!e.hex || e.stale)) {
        const ic = root.McuSketch.compile(String(e.code || ""), board);
        if (!e.hex || ic.ok) { ex = false; m.comp = ic; m.fell = e.hex ? "stale" : "none"; }
      }
      if (!m.comp) m.comp = ex ? (root.McuAvr ? root.McuAvr.compile(e, board) : { ok: false, errors: [{ line: 0, col: 0, msg: "the AVR emulator (mcu-avr.js) is not loaded" }], warnings: [], exact: true }) : root.McuSketch.compile(String(e.code || ""), board);
      // the chip's own resistors on its strapping pins are on from reset until the sketch sets the pin
      m.boot = undefined; m.dcBoot = undefined; m.doubt = undefined;
      m.bus = []; m.roles = new Map(); m.rxq = []; m.webq = [];
      m.bootPull = new Map(board.pins.filter(p => p.boot && p.boot.pull).map(p => [p.key, p.boot.pull]));
      // the hardware serial ports and their pins (mcu-boards.js, uarts); so: how much of the port's output has gone out
      // a bare chip set for a crystal: the crystal between its two clock pins (cad-components.js, crystal), or none
      if (board.bare && board.bare.xtal && e.xtal) {
        const q = els.find(x => x.xtal && x.nodes && ((x.nodes[0] === e.xtal[0] && x.nodes[1] === e.xtal[1]) || (x.nodes[0] === e.xtal[1] && x.nodes[1] === e.xtal[0])));
        const mhz = f => (f >= 1e6 ? `${f / 1e6} MHz` : `${f / 1000} kHz`);
        m.noClock = q ? "" : `the chip has no clock: it is set for a ${mhz(board.bare.xtal)} crystal, and there is none between XTAL1 and XTAL2. Put a ${mhz(board.bare.xtal)} crystal between them with 22 pF from each to ground, or take the chip's entry with the internal clock`;
        m.offClock = q && Math.abs(q.xtal - board.bare.xtal) > 1 ? `the crystal is ${mhz(q.xtal)}, the chip's sketch is built for ${mhz(board.bare.xtal)}: on the real chip delay(), millis() and Serial run ${q.xtal > board.bare.xtal ? "faster" : "slower"} by ${+(Math.max(q.xtal, board.bare.xtal) / Math.min(q.xtal, board.bare.xtal)).toFixed(2)} times (here they keep the ${mhz(board.bare.xtal)} times)` : "";
      }
      m.uarts = Object.keys(board.uarts || {}).map(n => ({ port: +n, name: "Serial" + (+n || ""), rx: board.uarts[n][0], tx: board.uarts[n][1], so: { k: 0, n: 0 }, heard: new Set(), idle: false }));
      return m;
    }
    const mcuPin = (key, node) => ({ key, node, mode: Z, s0: 0, target: 0, t0: -1, pwm: null, lvl: 0, rd: 0, rt: [0], rv: [UNK], used: false, touched: false });
    // an output's share of the supply at t: from s0 at t0 to its target over the edge time
    function pinS(m, p, t) {
      if (p.s0 === p.target) return p.target;
      const te = m.board.elec.edge, u = (t - p.t0) / te;
      return u >= 1 ? p.target : u <= 0 ? p.s0 : p.s0 + (p.target - p.s0) * u;
    }
    // a pin's record: its changes, at most PIN_CAP of them (p.full: the time it filled up)
    const PIN_CAP = 400000;
    function pinNote(p, t, v) {
      p.used = p.used || v !== UNK;
      const k = p.rt.length - 1;
      if (p.rv[k] === v) return;
      if (p.rt[k] >= t) { p.rv[k] = v; if (k > 0 && p.rv[k - 1] === v) { p.rt.pop(); p.rv.pop(); } }
      else if (k < PIN_CAP) { p.rt.push(t); p.rv.push(v); }
      else if (p.full === undefined) p.full = t;
    }
    // The pins a library's transfer uses (m.bus) are recorded as a logic analyser sees them: every edge at
    // the sketch's own time inside the transfer, and the line's level while the pin lets it go (a slave's
    // ACK, its data, a 1-Wire presence pulse), so that the transfer can be decoded (logic-decode.js)
    const noteTime = m => (!sim.steady && m.burst && m.run ? m.off + m.run.$.t : m.t);
    const busPin = (m, p) => { if (!p.bus) { p.bus = true; m.bus.push(p); } };
    function busLevel(m, p, virt) {
      if (p.node < 0) return p.mode === PU ? ONE : p.mode === PD ? ZERO : UNK;
      if (virt && sim.pulledLow && sim.pulledLow(p.node)) return ZERO;
      if (virt && sim.drivenHigh && sim.drivenHigh(p.node)) return ONE;
      if (virt && p.mode === PU) return ONE;
      const vcc = mcuVcc(m), u = vcc > 0.5 ? (xv(p.node) - xv(m.e.nodes[0])) / vcc : 0.5, el = m.board.elec;
      return u >= el.vih ? ONE : u <= el.vil ? ZERO : p.rv[p.rv.length - 1];
    }
    function busNote(m, t, virt) {
      for (const p of m.bus) if (p.mode !== OUT && p.mode !== DACM && (virt || t > p.rt[p.rt.length - 1])) pinNote(p, t, busLevel(m, p, virt));
    }
    function pinSet(m, p, mode, level, t, tn) {
      const was = p.mode, s = was === OUT || was === DACM ? pinS(m, p, t) : level;
      if (mode === OUT || mode === DACM) {
        if (was === mode && p.target === level && !p.pwm) return;
        // a pin that was an input starts at its level at once; an output moves there over its edge time
        p.s0 = was === OUT && mode === OUT ? s : level; p.t0 = t; p.target = level;
      } else if (was === mode) return;
      p.mode = mode; sim.kick = true;
      pinNote(p, tn === undefined ? t : tn, mode === OUT ? (level >= 0.5 ? ONE : ZERO) : UNK);
      driveNote(m, p, t);
    }
    // A pin's part in the circuit: its conductance to the chip's supply and to its ground (less the leakage) when
    // an output stands at the share s of the supply. The one place that says so, for the stamp and for the record.
    function pinG(m, p, s) {
      const el = m.board.elec;
      if (p.mode === OUT || p.mode === DACM) { const r = p.mode === DACM ? el.dacR || 1000 : el.rout; return [s / r, (1 - s) / r]; }
      if (p.mode === PU) return [1 / el.rpu, 0];
      if (!p.touched && m.bootPull.has(p.key)) return m.bootPull.get(p.key) === "up" ? [1 / el.rpu, 0] : [0, 1 / (el.rpd || el.rpu)];
      if (p.mode === PD && (el.rpd > 0 || el.rpd1 > 0)) return [0, 1 / (el.rpd || el.rpd1)];
      return [0, 0];
    }
    // A run's record of what each wired pin drove, for the SPICE export (ngspice cannot run the sketch): one entry
    // per change, [t, gh, gl at t, gh, gl after the edge time]; at most DRIVE_CAP of them (p.drFull: when it filled up)
    const DRIVE_CAP = 20000;
    function driveNote(m, p, t) {
      if (sim.steady || !p.dr || p.node < 0) return;
      const a = pinG(m, p, p.mode === OUT || p.mode === DACM ? pinS(m, p, t) : 0), b = pinG(m, p, p.target), d = p.dr, q = d.length ? d[d.length - 1] : null;
      if (q && q[3] === b[0] && q[4] === b[1] && a[0] === b[0] && a[1] === b[1]) return;
      if (q && q[0] >= t) { q[1] = a[0]; q[2] = a[1]; q[3] = b[0]; q[4] = b[1]; }
      else if (d.length < DRIVE_CAP) d.push([t, a[0], a[1], b[0], b[1]]);
      else if (p.drFull === undefined) p.drFull = t;
    }
    // PWM: the pin toggles by itself, from its start, high for duty of each period
    function pwmLevel(w, t) { let ph = (t - w.t0) * w.f; ph -= Math.floor(ph + 1e-9); return ph < w.duty - 1e-9 ? 1 : 0; }
    function pwmNext(w, t) {
      const per = 1 / w.f, k = Math.floor((t - w.t0) / per + 1e-9), a = w.t0 + k * per + w.duty * per;
      let n = a > t + eps(t) + per * 1e-9 ? a : w.t0 + (k + 1) * per;
      if (w.until !== undefined && w.until < n) n = w.until;
      return n;
    }
    function mcuEdges(m, t) {
      let wake = Infinity;
      m.pins.forEach(p => {
        const w = p.pwm; if (!w) return;
        if (w.until !== undefined && t >= w.until - eps(t)) { p.pwm = null; pinSet(m, p, OUT, 0, t); return; }
        const lv = pwmLevel(w, t);
        if (lv !== p.target || p.mode !== OUT) { p.pwm = null; pinSet(m, p, OUT, lv, t); p.pwm = w; }
        const n = pwmNext(w, t); if (n < wake) wake = n;
      });
      // a serial port's bytes on its TX wire: the edges due by now, then the next one
      if (m.uarts) for (const u of m.uarts) {
        if (u.h && u.h.next > t + eps(t) && u.h.next < wake) wake = u.h.next;   // the receiver's next look at its line (one due now is taken in uartHear)
        const q = u.q; if (!q || u.qi >= q.length) continue;
        const p = m.pins.get(u.qk);
        if (!p || p.touched || p.mode !== OUT) { u.q = null; continue; }   // the sketch took the pin for itself
        while (u.qi < q.length && q[u.qi] <= t + eps(t)) { pinSet(m, p, OUT, q[u.qi + 1], t, q[u.qi]); u.qi += 2; }
        if (u.qi < q.length) { if (q[u.qi] < wake) wake = q[u.qi]; } else u.q = null;
      }
      m.wake = wake;
    }
    const xv = k => (k > 0 && sim.x ? sim.x[k - 1] : 0);
    const mcuVcc = m => xv(m.e.nodes[1]) - xv(m.e.nodes[0]);
    function mcuVolts(m, key) {
      const p = m.pins.get(key), vcc = mcuVcc(m);
      const virt = sim.steady || m.burst;
      if (p.node >= 0 && virt && sim.pulledLow && sim.pulledLow(p.node)) return 0;
      if (p.node >= 0 && virt && sim.drivenHigh && sim.drivenHigh(p.node)) return vcc;
      if (p.node >= 0 && virt && p.mode === PU) return vcc;
      if (p.node >= 0) return xv(p.node) - xv(m.e.nodes[0]);
      // a pin with no wire: its own drive, a pull resistor, or nothing (it reads 0 here; a real open pin floats)
      if (p.mode === OUT || p.mode === DACM) return p.target * vcc;
      if (p.mode === PU) return vcc;
      if (p.mode === Z) m.floats.add(key);
      return 0;
    }
    const BUS_ROLES = new Set(["sda", "scl", "sck", "miso", "mosi", "rx", "tx", "onewire"]);
    function mcuHost(m) {
      const el = m.board.elec;
      const poke = () => {
        if (sim.steady) { sim.steadyT = m.steadyRun ? m.steadyRun.$.t : 0; sim.dispPoke(); }
        else if (m.burst && m.run) { sim.steadyT = m.off + m.run.$.t; sim.dispPoke(true, m); }
      };
      const pwmOff = p => { if (p.pwm) { p.pwm = null; mcuEdges(m, m.t); } };
      // before a pin changes inside a transfer: the chips' timed events up to now, with the pin as it was
      const before = () => { if (!sim.chipTicks) return; if (sim.steady) sim.chipFlush(m.steadyRun ? m.steadyRun.$.t : 0); else if (m.burst && m.run) sim.chipFlush(m.off + m.run.$.t); };
      // inside a transfer: the pin joins the recorded bus, and the bus is read after every change
      const live = () => m.burst && !sim.steady && !!m.run;
      const seen = p => { if (live()) { if (p) busPin(m, p); busNote(m, noteTime(m), true); } };
      return {
        mode(key, mode) { before(); const p = m.pins.get(key); p.touched = true; pwmOff(p); pinSet(m, p, mode === 1 ? OUT : mode === 2 ? PU : mode === 3 ? PD : Z, mode === 1 ? p.lvl : 0, m.t, noteTime(m)); driveNote(m, p, m.t); poke(); seen(p); },
        write(key, v) { before(); const p = m.pins.get(key); p.touched = true; p.lvl = v; pwmOff(p); pinSet(m, p, OUT, v, m.t, noteTime(m)); driveNote(m, p, m.t); poke(); seen(p); },
        // what the sketch's libraries use a pin for (the buses offered for decoding)
        // (a bus line is recorded from then on: its level between the transfers too)
        use(key, what) { if (!BUS_ROLES.has(what)) return; const q = m.roles.get(key); if (q) q.add(what); else m.roles.set(key, new Set([what])); if (what !== "tx" && what !== "rx" && !sim.steady) busPin(m, m.pins.get(key)); },
        role(key, what) { this.use(key, what); },
        // a library's transfer (mcu-libs.js): the displays read its every edge straight from the pins'
        // drive, at the sketch's own time, with no analogue step between (the bus lines show its end)
        // (at its end the chips' pulls that ran out inside it are let go: a 1-Wire slave's last 0 must not stay in the circuit's next step)
        burst(on) { if (!on && m.burst) { before(); seen(null); } m.burst = !!on; },
        // is the pin wired to a logic chip's input? (such a chip sees a transfer only as real edges on the wire)
        logic(key) { const p = m.pins.get(key); return !!p && p.node > 0 && adcs.some(q => q.nodes[0] === p.node); },
        wired(key) { const p = m.pins.get(key); return !!p && p.node > 0; },
        latch(key, v) { m.pins.get(key).lvl = v; },
        // the chip went to sleep or woke: its supply current changes at once
        power() { sim.kick = true; },
        pwm(key, f, duty, until) {
          const p = m.pins.get(key);
          if (duty <= 0 || duty >= 1) { p.pwm = null; pinSet(m, p, OUT, duty >= 1 ? 1 : 0, m.t); mcuEdges(m, m.t); return; }
          // the same frequency keeps its phase (the timer runs on): only the duty changes
          const t0 = p.pwm && Math.abs(p.pwm.f - f) < 1e-9 * f ? p.pwm.t0 : m.t;
          p.pwm = { f, duty, t0, until: until === undefined ? undefined : until + m.off };
          sim.kick = true; p.used = true;
          if (!sim.steady) mcuEdges(m, m.t); else pinSet(m, p, OUT, duty, m.t);
        },
        dac(key, share) { const p = m.pins.get(key); pwmOff(p); pinSet(m, p, DACM, share, m.t); p.used = true; },
        // quiet: a pin a library reads as a matter of course (SPI's MISO with a chip that only listens) is not called floating
        read(key, quiet) {
          // inside a library's transfer the chips answer by time (a 1-Wire slot): let them look first
          if (sim.chipTicks) poke();
          const had = m.floats.has(key);
          const p = m.pins.get(key);
          seen(p);
          const vcc = mcuVcc(m), u = vcc > 0.5 ? mcuVolts(m, key) / vcc : 0;
          if (quiet && !had) m.floats.delete(key);
          p.rd = u >= el.vih ? 1 : u <= el.vil ? 0 : p.rd;
          return p.rd;
        },
        get steady() { return !!sim.steady; },
        volts: key => mcuVolts(m, key),
        // what outlives a reset within the run: the EEPROM, the Preferences
        store: (name, make) => m.kept[name] || (m.kept[name] = make()),
        vcc: () => mcuVcc(m),
        aref: () => (m.e.has && m.e.has.aref ? xv(m.e.nodes[3]) - xv(m.e.nodes[0]) : mcuVcc(m))
      };
    }
    // a chip leaving reset reads its strapping pins: one the circuit holds the wrong way keeps the sketch from
    // starting (mcu-boards.js, boot). "" when the board starts, else what is wrong
    function bootCheck(m) {
      const vcc = mcuVcc(m), el = m.board.elec;
      if (m.noClock) return m.noClock;
      for (const q of m.board.pins) {
        const p = q.boot && m.pins.get(q.key); if (!p || p.node < 0 || !(vcc > 0.5)) continue;
        const v = xv(p.node) - xv(m.e.nodes[0]), u = v / vcc;
        if (q.boot.need ? u <= el.vil : u >= el.vih) return `${m.board.pinName(q.key)} is ${q.boot.need ? "low" : "high"} (${v.toFixed(2)} V) while the chip starts: ${q.boot.fail}. It has to be ${q.boot.need ? "high" : "low"} at reset: move the load to another pin, or let it go until the sketch runs`;
      }
      return "";
    }
    // a strapping pin between the two levels at reset: the chip may read it either way
    function bootDoubt(m) {
      const vcc = mcuVcc(m), el = m.board.elec;
      for (const q of m.board.pins) {
        const p = q.boot && m.pins.get(q.key); if (!p || p.node < 0 || !(vcc > 0.5)) continue;
        const v = xv(p.node) - xv(m.e.nodes[0]), u = v / vcc;
        if (u > el.vil && u < el.vih) return `${m.board.pinName(q.key)} is at ${v.toFixed(2)} V while the chip starts, between low and high: the chip may read it either way, and when it reads it ${q.boot.need ? "low" : "high"}, ${q.boot.fail}. Hold it firmly ${q.boot.need ? "high" : "low"} at reset, or move the load to another pin`;
      }
      return "";
    }
    function mcuReset(m, t) {
      // what the sketch printed before this reset stays in the run's serial output
      if (m.run && m.run.serial.length) m.past = (m.past || []).concat(m.run.serial.map(q => ({ t: q.t + m.off, s: q.s })));
      if (m.run && m.run.hid && m.run.hid.length) m.hidPast = (m.hidPast || []).concat(m.run.hid.map(q => Object.assign({}, q, { t: q.t + m.off })));
      if (m.run) { const w = m.run.web(m.t - m.off); if (w && w.log.length) m.webPast = (m.webPast || []).concat(webLog(m, w)); }
      m.boot = undefined; m.frozen = false;
      m.run = null; m.soft = Infinity; m.alarm = Infinity; m.wake = Infinity; m.burst = false; m.rxq = []; m.webq = [];
      m.pins.forEach(p => { p.pwm = null; p.lvl = 0; p.touched = false; pinSet(m, p, Z, 0, t); driveNote(m, p, t); });
    }
    // is the chip running: its supply above the brown-out level, its reset pin (when wired) high
    function mcuPower(m) {
      const vcc = mcuVcc(m), el = m.board.elec, on = el.brown || el.vcc * 0.54;   // 2.7 V on a 5 V AVR, 1.8 V on an ESP32's 3.3 V
      let ok = m.powered ? vcc > on - 0.2 : vcc >= on;
      if (ok && m.e.has && m.e.has.reset && xv(m.e.nodes[2]) - xv(m.e.nodes[0]) < 0.3 * vcc) ok = false;
      return ok;
    }
    // an accepted time t: start, reset or wake the sketch
    // Serial between boards: what one board prints goes to every board whose RX pin is wired to its TX pin, byte by
    // byte as it is printed (the line carries the frames too, uartPlay; the bytes themselves are handed over). A board listening at another baud rate gets
    // rubbish, as on the bench, and its report says so.
    // a port's pin now: the board's own, or the one begin(baud, config, rx, tx) named on a chip that can move them
    function uartKey(m, u, k) {
      const sp = m.run && m.run.port(u.port), n = sp && (m.board.remapUart || sp.sw) ? (k === "tx" ? sp.txPin : sp.rxPin) : undefined;
      return n !== undefined ? m.board.pinOf(n) : u[k];
    }
    const uartNode = (m, u, k) => { const key = uartKey(m, u, k), p = key && m.pins.get(key); return p ? p.node : -1; };
    // the ports of other boards whose RX pin is on this port's TX wire, or one resistor away from it (a series
    // resistor, the tap of a divider that brings 5 V down for a 3.3 V board)
    const uartRes = els.filter(e => e.kind === "R" && e.nodes && e.nodes.length === 2 && e.r > 0 && e.r <= 1e5);
    function uartLinks(m, u) {
      const n = uartNode(m, u, "tx"), out = [], g = m.e.nodes[0];
      if (n < 0 || n === g) return out;
      const reach = new Set([n]);
      uartRes.forEach(e => { const k = e.nodes[0] === n ? e.nodes[1] : e.nodes[1] === n ? e.nodes[0] : -1; if (k > 0 && k !== g) reach.add(k); });
      mcus.forEach(o => { if (o !== m) o.uarts.forEach(v => { const k = uartNode(o, v, "rx"); if (k !== o.e.nodes[0] && reach.has(k)) out.push({ m: o, u: v, direct: k === n }); }); });
      // a supply rail is one resistor from many pins (pull-ups): a link through a resistor counts only where nothing is wired straight
      return out.some(q => q.direct) ? out.filter(q => q.direct) : out;
    }
    // SoftwareSerial ports (mcu-libs.js, ports 8 to 15 on the pins the sketch named): taken in as the board's own once begun
    function uartSync(m) {
      if (!m.run) return;
      for (let n = 8; n < 16; n++) {
        const sp = m.run.port(n);
        if (!sp || !sp.sw || !sp.baud || m.uarts.some(u => u.port === n)) continue;
        m.uarts.push({ port: n, name: sp.name || "SoftwareSerial", rx: m.board.pinOf(sp.rxPin), tx: m.board.pinOf(sp.txPin), so: { k: 0, n: 0 }, heard: new Set(), idle: false, drove: false, busy: 0, sent: 0, next: null, wire: 0, q: null, qi: 0, rk: 0, real: false, h: null, hl: undefined, hn: 0 });
      }
    }
    // a port that has begun holds its TX pin high between bytes
    function uartIdle(m, t) {
      m.uarts.forEach(u => {
        if (u.idle) return; const sp = m.run.port(u.port); if (!sp || !sp.baud) return;
        u.idle = true; u.idleT = t; const key = uartKey(m, u, "tx"), p = key && m.pins.get(key);
        if (p && !p.touched && p.mode !== OUT) { pinSet(m, p, OUT, 1, t); u.drove = true; }
      });
    }
    // what a port has printed since the last call goes, a byte for a byte, to the ports that listen on its wire
    function uartSend(m, t) {
      m.uarts.forEach(u => {
        const sp = m.run.port(u.port); if (!sp || !sp.baud) return;
        const out = sp.out, so = u.so;
        if (so.k >= out.length || (so.k === out.length - 1 && so.n >= out[so.k].s.length)) return;
        // on the wire from the time of the print (or when the bytes before it are through), ten bits a byte:
        // a listener has them when the last one's stop bit ends
        const from = Math.max(u.wire || 0, so.n === 0 ? Math.min(t, out[so.k].t + m.off) : t);
        let text = "";
        for (; so.k < out.length; so.k++, so.n = 0) { text += out[so.k].s.slice(so.n); so.n = out[so.k].s.length; if (so.k === out.length - 1) break; }
        const baud = sp.baud, fr = sp.frame || FRAME_8N1, len = 1 + fr.bits + (fr.par ? 1 : 0) + fr.stop, due = from + text.length * len / baud;
        u.wire = due;
        const quiet = !(u.q && u.qi < u.q.length);   // nothing on the wire yet: its level is the idle one
        uartPlay(m, u, sp, text, from, t, fr, len);
        uartLinks(m, u).forEach(({ m: o, u: v }) => {
          const rp = o.run && o.run.port(v.port);
          if (!rp || !rp.baud) return;   // not started, or not listening: the bytes are lost
          if (rp.soft) return;           // a port that reads its bits from the pin by itself (the ATtiny's): the wire carries them
          const rf = rp.frame || FRAME_8N1, frOk = rf.bits === fr.bits && rf.par === fr.par, same = Math.abs(rp.baud - baud) <= 0.03 * baud && frOk, key = m.id + ":" + u.port;
          // the line's high level as this board's RX pin sees it (the TX pin idles high): too low to be read as high, nothing arrives
          const rk = uartKey(o, v, "rx"), hi = rk && u.drove && quiet && t > u.idleT + 1e-5 ? mcuVolts(o, rk) : Infinity, need = o.board.elec.vih * mcuVcc(o);
          if (hi < need) { if (!v.heard.has(key + "v")) { v.heard.add(key + "v"); o.run.warnings.push(`${u.name} from ${m.e.name || m.id} idles at ${hi.toFixed(2)} V on ${o.board.pinName(rk)}, below the ${need.toFixed(2)} V this board reads as high: nothing is received`); } return; }
          if (!same && !v.heard.has(key)) { v.heard.add(key); o.run.warnings.push(frOk ? `${u.name} from ${m.e.name || m.id} comes at ${baud} baud, but ${v.name} here listens at ${rp.baud}: it reads rubbish` : `${u.name} from ${m.e.name || m.id} comes as ${frName(fr)}, but ${v.name} here is set to ${frName(rf)}: it reads rubbish`); }
          o.rxq.push({ due, port: v.port, text: same ? text : text.replace(/[^]/g, "\uFFFD") });
          if (o.rxq.length > 1) o.rxq.sort((a, b) => a.due - b.due);
          o.soft = Math.min(o.soft, Math.max(due, t));
        });
      });
    }
    // The bytes on the TX wire itself, where the pin is wired and the port drives it: a start bit, the data bits (the
    // low one first), a parity bit if the port has one, the stop bits, at the port's baud rate. The pin moves as any
    // output does (mcuEdges), so a scope, a level shifter, a transceiver or an LED on the wire see the frames.
    const FRAME_8N1 = { bits: 8, par: 0, stop: 1 };
    const frName = f => `${f.bits}${"NEO"[f.par]}${f.stop}`;
    function uartPlay(m, u, sp, text, from, t, fr, len) {
      const key = uartKey(m, u, "tx"), p = key && m.pins.get(key);
      // the port's own bytes where it keeps them (a byte that is no text stays what it was)
      let bytes = null;
      if (sp.raw) { bytes = sp.raw.slice(u.rk || 0); u.rk = sp.raw.length; }
      if (!p || p.node < 0 || !u.drove || p.touched || p.mode !== OUT) return;
      if (!bytes) { bytes = []; for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 255); }
      if (!bytes.length) return;
      const bit = 1 / sp.baud, mask = (1 << fr.bits) - 1;
      let q = u.q && u.qi < u.q.length ? u.q : null, lv = 1;
      if (!q) { q = u.q = []; u.qi = 0; }
      u.qk = key;
      let at = Math.max(from, t, q.length ? u.qEnd || 0 : 0);
      const put = (when, x) => { if (x !== lv) { q.push(when, x); lv = x; } };
      for (const c0 of bytes) {
        const c = c0 & mask; let ones = 0;
        put(at, 0);
        for (let b = 0; b < fr.bits; b++) { const x = (c >> b) & 1; ones += x; put(at + (b + 1) * bit, x); }
        if (fr.par) put(at + (fr.bits + 1) * bit, (ones & 1) ^ (fr.par === 2 ? 1 : 0));   // 1: even, 2: odd
        put(at + (len - fr.stop) * bit, 1);
        at += len * bit;
      }
      u.qEnd = at; u.real = true;
      // an edge due now moves the pin now; the rest wake the board at their times
      while (u.qi < q.length && q[u.qi] <= t + eps(t)) { pinSet(m, p, OUT, q[u.qi + 1], t, q[u.qi]); u.qi += 2; }
      if (u.qi < q.length && q[u.qi] < m.wake) m.wake = q[u.qi];
    }
    // A port's RX pin reads the wire where no board's port is wired to it (those hand their bytes over, uartSend):
    // whatever drives the line (a software serial port, a level shifter, an optocoupler, a transceiver, a gate) is
    // read as the chip's receiver does, from the start bit's fall, each bit in its middle, at this port's own rate
    // and frame. A stop bit that is low is a framing error: the byte is dropped and the report says so once.
    function uartHear(m, t) {
      for (const u of m.uarts) {
        const sp = m.run.port(u.port); if (!sp || !sp.baud || sp.soft) { u.h = null; u.hl = undefined; continue; }
        const key = uartKey(m, u, "rx"), p = key && m.pins.get(key); if (!p || p.node < 0 || p.mode === OUT) continue;
        const vcc = mcuVcc(m), s = vcc > 0.5 ? (xv(p.node) - xv(m.e.nodes[0])) / vcc : 1, el = m.board.elec;
        const lv = s >= el.vih ? 1 : s <= el.vil ? 0 : u.hl === undefined ? 1 : u.hl, was = u.hl, ws = u.hs, wt = u.ht;
        u.hl = lv; u.hs = s; u.ht = t;
        const bit = 1 / sp.baud, fr = sp.frame || FRAME_8N1;
        if (!u.h) {
          if (was !== 1 || lv !== 0) continue;
          // fed by a board's port: its bytes come by themselves
          if ([...mcus.values()].some(o => o !== m && o.run && o.uarts.some(v => { const q = o.run.port(v.port); return q && q.baud && uartLinks(o, v).some(l => l.m === m && l.u === u); }))) continue;
          // the fall's time: where the line crossed the middle between the last step and this one
          const mid = (el.vih + el.vil) / 2, t0 = ws > s && ws > mid && s < mid ? wt + (t - wt) * (ws - mid) / (ws - s) : t;
          u.h = { next: t0 + 1.5 * bit, k: 0, c: 0, ones: 0 };
          if (u.h.next < m.wake) m.wake = u.h.next;
          continue;
        }
        const h = u.h;
        while (h && t >= h.next - eps(t)) {
          if (h.k < fr.bits) { if (lv) { h.c |= 1 << h.k; h.ones++; } }
          else if (fr.par && h.k === fr.bits) { if (((h.ones + lv) & 1) !== (fr.par === 2 ? 1 : 0)) h.bad = "parity"; }
          else {
            // the stop bit (the first of them)
            u.h = null;
            if (!lv) h.bad = "frame";
            if (h.bad) { if (!u.heard.has("w" + h.bad)) { u.heard.add("w" + h.bad); m.run.warnings.push(h.bad === "frame" ? `${u.name}: a byte on ${m.board.pinName(key)} has no stop bit (the line is low where it should be high): another baud rate or frame, or the line does not idle high. Such bytes are dropped` : `${u.name}: a byte on ${m.board.pinName(key)} fails the parity check and is dropped`); } }
            else { u.hn = (u.hn || 0) + 1; if (m.run.input(m.run.exact ? [h.c] : String.fromCharCode(h.c), u.port, t - m.off)) m.soft = t; }
            break;
          }
          h.k++; h.next += bit;
        }
        if (u.h && u.h.next < m.wake) m.wake = u.h.next;
      }
    }
    // A hardware port's TX line as a logic analyser sees it: the bytes printed, each a start bit, eight data
    // bits (the low one first) and a stop bit at the port's baud rate, one after the other from the time
    // of the print (for a TX pin with no wire: a wired one plays its frames itself, uartPlay). Map: pin key -> { t, v }, after the pin's record
    function uartFrames(m) {
      const out = new Map();
      if (!m.run) return out;
      m.uarts.forEach(u => {
        const sp = m.run.port(u.port), key = uartKey(m, u, "tx"), p = key && m.pins.get(key);
        if (!sp || !sp.baud || !p || !u.drove || p.mode !== OUT || u.real) return;   // (a wired pin plays its frames itself)
        const bit = 1 / sp.baud, t = [], v = [], lastT = p.rt[p.rt.length - 1];
        let end = Math.max(u.busy || 0, lastT + bit), n = 0, lv = ONE;
        const put = (at, x) => { if (x !== lv) { t.push(at); v.push(x); lv = x; } };
        for (let k = u.sent || 0; k < sp.out.length && t.length < PIN_CAP; k++) {
          const q = sp.out[k];
          let at = Math.max(q.t + m.off, end);
          for (let i = 0; i < q.s.length; i++, at += 10 * bit) {
            const c = q.s.charCodeAt(i) & 255;
            put(at, ZERO);
            for (let b = 0; b < 8; b++) put(at + (b + 1) * bit, (c >> b) & 1 ? ONE : ZERO);
            put(at + 9 * bit, ONE);
          }
          end = at; n = k + 1;
        }
        u.next = { busy: end, sent: n };
        if (t.length) out.set(key, { t, v });
      });
      return out;
    }
    // the buses the sketch's libraries use, for the decoders: { i2c: [{ sda, scl }], spi: [{ sck, miso, mosi }],
    // onewire: [key], serial: [{ name, tx, baud }], full: the time a pin's record filled up (or null) }
    function busReport(m) {
      const by = what => [...m.roles].filter(([, r]) => r.has(what)).map(([k]) => k);
      const sda = by("sda"), scl = by("scl"), sck = by("sck"), miso = by("miso"), mosi = by("mosi");
      let full = null; m.pins.forEach(p => { if (p.full !== undefined && (full === null || p.full < full)) full = p.full; });
      return {
        i2c: sda.map((k, i) => ({ sda: k, scl: scl[i] })).filter(q => q.scl),
        spi: sck.map((k, i) => ({ sck: k, miso: miso[i] || null, mosi: mosi[i] || null })),
        onewire: by("onewire"),
        serial: m.uarts.map(u => { const sp = m.run && m.run.port(u.port); return sp && sp.baud ? { name: u.name, tx: uartKey(m, u, "tx") || null, baud: sp.baud } : null; }).filter(Boolean),
        full
      };
    }
    // for the report: per port, the boards on each end of its wires
    function uartReport(m) {
      const ports = m.uarts.map(u => {
        const sp = m.run && m.run.port(u.port), from = [];
        mcus.forEach(o => { if (o !== m) o.uarts.forEach(v => { if (uartLinks(o, v).some(q => q.m === m && q.u === u)) from.push(o.id); }); });
        const r = { port: u.port, name: u.name, tx: uartKey(m, u, "tx") || null, rx: uartKey(m, u, "rx") || null, begun: !!(sp && sp.baud), baud: sp ? sp.baud : 0, to: [...new Set(uartLinks(m, u).map(q => q.m.id))], from: [...new Set(from)] };
        if (u.hn) r.wire = u.hn;   // bytes its RX pin read from the wire itself
        return r;
      });
      const p0 = ports.find(q => q.port === 0);
      return { to: p0 ? p0.to : [], from: p0 ? p0.from : [], ports };
    }
    // the time spent in each state (awake "run", a sleep mode, "off"), the board's own current in it, the times
    // it went to sleep: for the sleep line of the report
    function pwNote(m, t, key, amps) {
      const w = m.pw || (m.pw = { last: null, key: "off", t: {}, amps: {}, starts: [] });
      if (w.last !== null && t > w.last) w.t[w.key] = (w.t[w.key] || 0) + (t - w.last);
      w.last = t;
      if (key !== w.key && key !== "run" && key !== "off") w.starts.push(t);
      w.key = key; if (amps !== undefined) w.amps[key] = amps;
    }
    function mcuAdvance(m, t) {
      m.t = t;
      mcuAdvance1(m, t);
      const p = m.run && m.run.power;
      pwNote(m, t, !m.powered ? "off" : p ? p.mode : "run", !m.powered ? 0 : p && m.board.low ? sleepAmps(m, p) : m.board.elec.idle + radioAmps(m));
      if (p && p.timed && m.powered) m.pw.timed = true;
    }
    function mcuAdvance1(m, t) {
      const ok = mcuPower(m);
      if (!ok) {
        if (m.powered) {
          // an ESP8266 in deep sleep pulls its own RST low through GPIO16: that is its waking, not a supply drop
          const wake = !!(m.run && m.run.power && m.run.power.mode === "deep" && m.board.arch === "esp8266");
          m.powered = false; m.woke = wake; m.log.push({ t, s: wake ? "wake" : "off" }); mcuReset(m, t);
        }
        return;
      }
      if (!m.powered) { m.powered = true; if (t > 0 && !m.woke) m.log.push({ t, s: "on" }); m.woke = false; }
      if (!m.comp.ok) return;
      if (!m.run) {
        if (m.boot === undefined) { m.boot = bootCheck(m); if (m.doubt === undefined) m.doubt = m.boot ? "" : bootDoubt(m); }
        if (m.boot) return;
        m.run = m.comp.start(mcuHost(m)); m.uarts.forEach(u => { u.so = { k: 0, n: 0 }; u.idle = false; u.drove = false; u.busy = 0; u.sent = 0; u.next = null; u.wire = 0; u.q = null; u.qi = 0; u.rk = 0; u.real = false; u.h = null; u.hl = undefined; u.hn = 0; u.heard.clear(); }); m.off = t; m.soft = t; m.q = Q_MIN; m.resets++; m.uarts = m.uarts.filter(u => u.port < 8);
        if (m.bps && m.run.canDebug) { m.run.breakpoints(m.bps); if (m.dbgGo) m.run.go(m.dbgGo); }
        m.dbgGo = "";
      }
      const run = m.run, after = w => (w === Infinity ? Infinity : Math.max(w + m.off, t * (1 + 1e-12) + 1e-12));
      // the bytes another board sent that are through the wire by now
      while (m.rxq.length && m.rxq[0].due <= t + eps(t)) { const q = m.rxq.shift(); if (run.input(q.text, q.port, t - m.off)) m.soft = t; }
      // a run that nobody steers (not a live one, no test script): once the sketch's server listens, a browser
      // asks for its first page, so that the Code tab has it to show
      if (!sim.steered && !m.asked && run.web) { const w = run.web(t - m.off); if (w && w.listening && w.up) { m.asked = true; m.webq.push({ due: t + 0.2, q: { id: "auto", method: "GET", url: "/" } }); } }
      while (m.webq.length && m.webq[0].due <= t + eps(t)) run.http(m.webq.shift().q, t - m.off);
      // interrupts first: the edges of the watched pins, the timers due; an edge a pulseIn() waited for wakes the sketch
      // (a board the debugger paused: its sketch and its interrupts stand, the pins hold)
      if (!m.frozen && run.poll(t - m.off)) m.soft = t;
      if (!m.frozen && t >= m.soft - eps(t)) {
        const w = run.step(t - m.off, m.q);
        m.q = run.active ? Q_MIN : Math.min(run.fast ? Q_IRQ : Q_MAX, m.q * 2);
        m.soft = after(w);
      }
      // a watchdog reset, an ESP waking from deep sleep or restarting itself: the sketch starts again
      if (run.reset) {
        const why = run.reset;
        m.log.push({ t, s: why === "wdt" ? "watchdog" : /^deep/.test(why) ? "wake" : "restart" });
        mcuReset(m, t); m.soft = t * (1 + 1e-12) + 1e-9; sim.kick = true;
        return;
      }
      m.alarm = after(run.alarm);
      if (m.rxq.length && m.rxq[0].due < m.soft) m.soft = Math.max(m.rxq[0].due, t * (1 + 1e-12) + 1e-12);
      if (m.webq.length && m.webq[0].due < m.soft) m.soft = Math.max(m.webq[0].due, t * (1 + 1e-12) + 1e-12);
      if (m.bus.length && !m.burst) busNote(m, t, false);
      uartSync(m);
      uartIdle(m, t);
      if (!sim.steady) { uartSend(m, t); uartHear(m, t); }
    }
    // a web server's answers with the run's times as the circuit's
    const webLog = (m, w) => w.log.map(q => Object.assign({}, q, { t: q.t + m.off, tr: q.tr + m.off }));
    // the network side of a board for the report: where it is, what a browser asked and got
    function webReport(m) {
      const run = m.run, w = run ? run.web(m.t - m.off) : null, past = m.webPast || [];
      if (!w) return past.length ? { wifi: true, up: false, sta: false, ssid: "", ap: "", ip: "", mdns: "", server: true, listening: false, port: 80, waiting: 0, log: past.slice() } : null;
      return Object.assign({}, w, { log: past.concat(webLog(m, w)) });
    }
    // DC and the steady analyses: the sketch from reset, on the solution x, until it first waits in loop()
    // (or has gone through loop() once): its pins as they are then, a PWM pin as its average
    function mcuDc(m) {
      m.t = 0;
      const sig = () => { let q = ""; m.pins.forEach(p => { q += p.mode + ":" + p.target + ";"; }); return q; };
      const before = sig();
      m.powered = mcuPower(m);
      // the strapping pins, read on the solution that has the board in reset (the first one); kept for the rest
      if (m.dcBoot === undefined) { m.dcBoot = m.powered ? bootCheck(m) : ""; m.doubt = m.powered && !m.dcBoot ? bootDoubt(m) : ""; }
      m.boot = sim.mcuHold ? undefined : m.dcBoot;
      m.pins.forEach(p => { p.pwm = null; p.spwm = null; p.play = false; p.lvl = 0; p.touched = false; p.mode = Z; p.target = 0; p.s0 = 0; p.rt = [0]; p.rv = [UNK]; });
      m.run = null; m.soft = Infinity; m.alarm = Infinity; m.wake = Infinity;
      if (m.powered && m.comp.ok && !sim.mcuHold && !m.boot) {
        sim.steady = true;
        const host = mcuHost(m), own = {};
        host.store = (name, make) => own[name] || (own[name] = make());   // what this trial run stores is not the run's
        const run = m.comp.start(host);
        m.steadyRun = run;
        let ts = 0;
        for (let k = 0; k < 20000 && ts < 20; k++) {
          run.$.slept = false;
          const w = run.step(ts, 1e-3);
          if (w === Infinity) break;
          ts = Math.max(w, ts + 1e-9);
          if (run.setupDone && (run.$.slept || run.loops >= 1)) break;
        }
        // the serial ports the sketch has begun hold their TX pins high
        m.uarts.forEach(u => { const sp = run.port(u.port), n = sp && sp.baud && m.board.remapUart && sp.txPin !== undefined ? m.board.pinOf(sp.txPin) : u.tx, p = sp && sp.baud && n ? m.pins.get(n) : null; if (p && !p.touched && p.mode !== OUT) pinSet(m, p, OUT, 1, 0); });
        sim.steady = false; m.burst = false;
        m.dcRun = run; m.steadyRun = null;
        m.pins.forEach(p => { p.s0 = p.target; if (p.pwm) { p.spwm = { f: p.pwm.f, duty: p.pwm.duty }; p.s0 = p.target = p.pwm.duty; p.mode = OUT; p.pwm = null; } });
      }
      return sig() !== before;
    }
    // The steady-state run with nothing else to set its time base (no generator, no free-running timer): the
    // boards' PWM pins play as the square waves they are, so a filter after one shows its ripple. The base is the
    // slowest PWM; a pin at a whole multiple of it plays too, any other stays at its average. 0: no PWM at all
    sim.pwmBase = () => {
      const ps = []; mcus.forEach(m => m.pins.forEach(p => { if (p.spwm && p.mode === OUT) ps.push(p); }));
      if (!ps.length) return 0;
      const f0 = Math.min(...ps.map(p => p.spwm.f));
      ps.forEach(p => { const k = p.spwm.f / f0; p.play = Math.abs(k - Math.round(k)) < 1e-4 * k; });
      return f0;
    };
    // the share of [a, b] a PWM is high (its periods start at 0)
    const pwmHigh = (w, t) => { const u = t * w.f, k = Math.floor(u + 1e-12); return k * w.duty + Math.min(Math.max(u - k, 0), w.duty); };
    const pwmShare = (w, a, b) => Math.min(1, Math.max(0, (pwmHigh(w, b) - pwmHigh(w, a)) / ((b - a) * w.f)));
    // what the board takes in the sketch's sleep (null: awake). p: { mode, wdt, bod, adc } from the sketch's run
    function sleepAmps(m, p) {
      const L = m.board.low; if (!p || !p.mode || !L) return null;
      if (p.mode === "light" || p.mode === "deep") return L.rest + (L[p.mode] || 0);
      const deep = p.mode !== "idle";
      return L.rest + (L[p.mode] || 0) + (deep && p.wdt ? L.wdt : 0) + (deep && p.bod ? L.bod : 0) + (deep && p.adc && p.mode !== "adc" ? L.adcOn : 0);
    }
    sim.sleepAmps = sleepAmps;
    // what the board takes more with its WiFi on (awake)
    const radioAmps = m => (m.run && m.board.low && m.board.low.radio && m.run.radio ? m.board.low.radio : 0);
    sim.mcuStamp = (id, t, steady, h) => {
      const m = mcus.get(id), keys = m.e.keys || [], el = m.board.elec;
      if (!m.kp) m.kp = keys.map(key => m.pins.get(key) || null);
      const g = new Float64Array(keys.length * 2 + 1), kp = m.kp;
      // asleep: the chip's current less its awake one (a negative conductance beside the board's own resistor)
      if (!steady && m.run && m.board.low) { const i = sleepAmps(m, m.run.power); g[keys.length * 2] = ((i !== null ? i : el.idle + radioAmps(m)) - el.idle) / el.vcc; }
      for (let k = 0; k < kp.length; k++) {
        const p = kp[k]; if (!p) continue;
        const q = pinG(m, p, p.mode === OUT || p.mode === DACM ? (steady ? (p.play && h > 0 ? pwmShare(p.spwm, t - h, t) : p.target) : pinS(m, p, t)) : 0);
        g[2 * k] = q[0]; g[2 * k + 1] = q[1] + 1 / el.leak;
        if (m.i2cReal && m.i2cPull === p.node && p.node > 0) g[2 * k + 1] += G_PULL;      // (its acknowledge as another board's I2C device)
      }
      return g;
    };
    // the time the engine should step to next for a sketch (its wake): no corner, only a landing
    sim.softTime = t => { let s = Infinity; mcus.forEach(m => { if (m.soft > t && m.soft < s) s = m.soft; if (m.alarm > t && m.alarm < s) s = m.alarm; }); return s; };
    // ---- the debugger (a live run) ----
    // The boards' sketches as debug builds (mcu-sketch.js: a stop before every statement); asked before the run starts.
    sim.debugBuild = () => mcus.forEach(m => {
      if (m.run || !m.comp.ok || m.comp.debug || m.comp.exact) return;
      const c = root.McuSketch.compile(String(m.e.code || ""), m.board, { debug: true });
      if (c.ok) m.comp = c;
    });
    // a sketch stands at a stop (a breakpoint, a step's end) or its board is paused: the circuit's time stands with it
    sim.isHalted = () => { let h = false; mcus.forEach(m => { if (m.frozen || (m.run && m.run.halted)) h = true; }); return h; };
    // the debugger's hand on a board: { bps: [line…] } its breakpoints (kept over a reset); { go: "pause" } stands
    // where it is (in a delay too); { go: "run" | "into" | "over" | "out" } goes on, to the next breakpoint or by a step
    sim.mcuDebug = (id, cmd) => {
      const m = mcus.get(id); if (!m || !m.comp.debug) return false;
      if (cmd.bps) { m.bps = cmd.bps.map(Number).filter(l => l > 0); if (m.run) m.run.breakpoints(m.bps); }
      // (asked of a sketch that has not started yet, a pause or a step holds at its first statement)
      if (cmd.go && !m.run) { if (!m.bps) m.bps = []; m.dbgGo = cmd.go === "run" ? "" : cmd.go; }
      else if (cmd.go === "pause") { if (!m.bps) m.bps = []; if (!m.run.halted) { m.run.breakpoints(m.bps); m.frozen = true; } }
      else if (cmd.go) { if (!m.bps) m.bps = []; m.frozen = false; if (m.run) { m.run.go(cmd.go); if (m.soft === Infinity || m.soft <= m.t) m.soft = m.t * (1 + 1e-12) + 1e-9; } }
      return true;
    };
    // where a board's sketch is and what its variables hold, once its debugger was used (times as the circuit's)
    function mcuDebugState(m) {
      const run = m.run;
      if (!m.comp.debug || !m.bps) return null;
      if (!run) return { on: false, halted: false, line: 0, at: false, stack: [], fn: "", locals: null, globals: [], bps: m.bps.slice() };
      const d = run.debugState();
      return Object.assign(d, { on: true, halted: !!(run.halted || m.frozen), paused: !!m.frozen && !run.halted, t: m.t, bps: m.bps.slice() });
    }
    // what each board did: its serial output, an error with its line, warnings, the pins it drove
    sim.mcuReport = () => {
      const out = {};
      mcus.forEach(m => {
        const run = m.run || m.dcRun, c = m.comp;
        const warnings = c.warnings.map(w => (w.line ? `line ${w.line}: ` : "") + w.msg).concat(run ? run.warnings : [], run ? run.notes : []);
        if (m.floats.size) warnings.push(`${[...m.floats].map(k => m.board.pinName(k)).join(", ")} ${m.floats.size > 1 ? "are" : "is"} read but not wired: an open input floats on the real board (here it reads 0)`);
        if (m.fell) warnings.push(m.fell === "none" ? "the interpreter runs the sketch: its program is not built yet (Run sketch in the Code tab builds it, and the board then runs the program itself)" : "the interpreter runs the sketch: the built program is older than the sketch (Run sketch in the Code tab builds it again)");
        if (c.exact && m.e.stale) warnings.push("the board runs the program built before the sketch's last change: Run sketch in the Code tab builds it again");
        if (m.offClock) warnings.push(m.offClock);
        ((m.e.has && m.e.has.aux) || []).forEach(id => warnings.push(`${id} is not wired: join it to VCC on the real chip, it feeds the analogue inputs and their pins`));
        out[m.id] = {
          board: m.board.id, ok: c.ok, errors: c.errors, warnings, exact: !!c.exact, stale: !!(c.exact && m.e.stale),
          error: run && run.error ? run.error : null, boot: m.boot || null, doubt: m.doubt || null, uart: uartReport(m),
          serial: (m.past || []).concat(run ? run.serial.map(q => ({ t: q.t + m.off, s: q.s })) : []), baud: run ? run.$.ser.baud : 0,
          // what the board did as a USB keyboard and mouse (a Leonardo or a Micro, its built program)
          hid: (m.hidPast || []).concat(run && run.hid ? run.hid.map(q => Object.assign({}, q, { t: q.t + m.off })) : []),
          debug: mcuDebugState(m), line: run ? run.line : 0, loops: run ? run.loops : 0, setup: !!(run && run.setupDone), powered: m.powered, resets: m.resets, events: m.log,
          buses: busReport(m), web: webReport(m), power: m.pw && m.board.low ? { t: Object.assign({}, m.pw.t), amps: Object.assign({}, m.pw.amps), starts: m.pw.starts.slice(), rest: m.board.low.rest, timed: !!m.pw.timed } : null,
          // what each wired pin drove over the run (driveNote), for the SPICE export; not kept in a live run
          drive: sim.noDrive ? null : Object.fromEntries([...m.pins.values()].filter(p => p.dr).map(p => [p.key, p.dr])),
          driveFull: Object.fromEntries([...m.pins.values()].filter(p => p.dr && p.drFull !== undefined).map(p => [p.key, p.drFull])),
          pins: [...m.pins.values()].filter(p => p.used || p.mode !== Z).map(p => ({ key: p.key, used: !!p.used, mode: p.mode, level: p.target, g: pinG(m, p, p.target), pwm: p.pwm ? { f: p.pwm.f, duty: p.pwm.duty } : p.spwm ? { f: p.spwm.f, duty: p.spwm.duty } : null }))
        };
      });
      return out;
    };

    els.forEach(e => { if (e.kind === "MCU") { const m = mcuMake(e); mcus.set(e.id, m); devs.push(m); } });

    // --- display modules (sim-lcd.js) ---------------------------------------------------
    // Element: { kind: "DISP", id, model, opt, nodes: [gnd, vdd, pin…], keys: [pin…], wired: [bool…] }
    // Each reads its pins' levels at every accepted time; while a sketch runs for the operating point
    // (no analogue solution between its steps) it reads the levels the sketch's pins drive instead.
    const disps = new Map();
    els.forEach(e => {
      if (e.kind !== "DISP") return;
      if (!root.TubeLcd) throw new Error("the display modules (sim-lcd.js) are not loaded");
      if (e.chip && !root.TubeChips) throw new Error("the bus chips (sim-chips.js) are not loaded");
      const d = e.chip ? root.TubeChips.make(e) : root.TubeLcd.make(e);
      // nodeOf: the pins read as levels; allOf: every pin (a chip's analogue ones too)
      d.nodeOf = new Map(); d.allOf = new Map();
      (e.keys || []).forEach((k, j) => { d.allOf.set(k, e.nodes[2 + j]); if ((!e.wired || e.wired[j]) && (!d.digital || d.digital.includes(k))) d.nodeOf.set(k, e.nodes[2 + j]); });
      disps.set(e.id, d);
    });
    sim.disps = disps;
    sim.chipTicks = [...disps.values()].some(d => d.tick);
    const G_PULL = 1 / 60;   // an I²C slave's SDA pulled low for its ACK (about 60 ohm)
    // is a node pulled low by a display's ACK
    const pulledLow = (node, but) => { for (const d of disps.values()) if (d !== but) for (const k of d.pulls) if (d.nodeOf.get(k) === node) return true; for (const m of mcus.values()) if (m.i2cPull === node && m !== but) return true; return false; };
    sim.pulledLow = pulledLow;
    // is a node driven high by a display being read (its data pins, sim-lcd.js)
    const drivenHigh = node => { for (const d of disps.values()) if (d.drives && d.drives.size) for (const k of d.drives) if (d.nodeOf.get(k) === node) return true; return false; };
    sim.drivenHigh = drivenHigh;
    // a node's level as the sketch's pins drive it (the operating point's run): an output its level,
    // an ACK low, a pull-up high, otherwise the analogue solution read against the thresholds
    // (but: the chip that asks does not count its own pull, so it still sees the master under it)
    function virtualLevel(node, gnd, th, but) {
      if (pulledLow(node, but)) return 0;
      if (drivenHigh(node)) return 1;
      let pu = false;
      for (const m of mcus.values()) for (const p of m.pins.values()) if (p.node === node) { if (p.mode === OUT || p.mode === DACM) return p.target >= 0.5 ? 1 : 0; if (p.mode === PU) pu = true; }
      if (pu) return 1;
      const v = xv(node) - xv(gnd);
      return v >= th[1] ? 1 : v <= th[0] ? 0 : undefined;
    }
    const dispVdd = d => xv(d.e.nodes[1]) - xv(d.e.nodes[0]);
    const dispV = d => k => { if (k === "_vdd") return dispVdd(d); const n = (d.allOf || d.nodeOf).get(k); return n === undefined ? undefined : xv(n) - xv(d.e.nodes[0]); };
    function dispSample(d, t, virtual) {
      // a library's transfer runs ahead of the circuit (sim.dispPoke): the circuit's own samples after it are no earlier
      if (d.tMax !== undefined && t < d.tMax) t = d.tMax;
      d.tMax = t;
      // a chip's pulls that end by time alone (a 1-Wire slot, a presence pulse)
      d.virtual = !!virtual;
      if (d.tick) d.tick(t);
      const vdd = dispVdd(d), th = d.thresholds(vdd), lv = {}, gnd = d.e.nodes[0], rev = d.rev;
      d.nodeOf.forEach((node, k) => {
        if (virtual) { lv[k] = virtualLevel(node, gnd, th, d.chip ? d : undefined); return; }
        const v = xv(node) - xv(gnd);
        lv[k] = v >= th[1] ? 1 : v <= th[0] ? 0 : undefined;
        // a pin driven past the module's supply
        if (vdd > 1 && v > vdd + 0.6 && !d.overWarned) { d.overWarned = true; d.warnings.push(`${k} sees ${v.toFixed(1)} V, over its ${vdd.toFixed(1)} V supply: drive it from the module's own voltage (a level shifter, or a divider)`); }
      });
      const pulls = d.lastPulls;
      d.virtual = !!virtual;
      d.sample(lv, t, vdd, d.chip ? dispV(d) : undefined);
      if (d.chip) d.lastPulls = [...d.pulls].join();
      if (d.lastPulls !== pulls || d.rev !== rev) sim.kick = true;
      if (d.rev !== rev) sim.jump = true;
      const g = d.current() / Math.max(vdd, d.m.vmin * 0.8);
      if (Math.abs(g - d.gSupply) > 0.02 * d.gSupply + 1e-9) { d.gSupply = g; sim.kick = true; }
      d.note(t, () => d.extras(dispV(d)));
    }
    // the chips' own timed events (a 1-Wire presence pulse ending) before T, each seen by all of them, pins as they are
    sim.chipFlush = T => {
      if (!sim.chipTicks) return;
      for (let n = 0; n < 16; n++) {
        let te = Infinity; disps.forEach(d => { if (d.nextEvent) te = Math.min(te, d.nextEvent()); });
        if (!(te < T)) break;
        disps.forEach(d => { if (d.tick) { d.virtual = true; d.tick(te); } }); disps.forEach(d => { if (d.tick) dispSample(d, te, true); });
        if (!sim.steady) mcus.forEach(m => { if (m.burst && m.run && m.bus.length) busNote(m, te, true); });
      }
      disps.forEach(d => { if (d.tick) { d.virtual = true; d.tick(T); } });
    };
    // a board as another board's I2C device (its built program, Wire.begin(address)): it follows the transfer on its
    // SDA and SCL pins edge by edge, as a bus chip does, and its program answers (mcu-avr.js i2c)
    // (real: the lines as the circuit has them at an accepted step, for a master that moves them edge by edge,
    //  an ATtiny's USI or a sketch's own loops; then the device's acknowledge is in the board's stamp)
    function boardListens(master, real) {
      for (const m of mcus.values()) {
        const sl = m !== master && m.run && m.run.i2c; if (!sl || !root.TubeChips) continue;
        m.i2cReal = !!real;
        // (real: the wire's own voltage, which is at this moment; the pins' states may be a slice ahead)
        const lev = (node, gnd, th) => { if (!real) return virtualLevel(node, gnd, th, m); const v = xv(node) - xv(gnd); return v >= th[1] ? 1 : v <= th[0] ? 0 : undefined; };
        sl.now = (real ? sim.t : master.off + master.run.$.t) - m.off;      // (that moment on this board's clock)
        if (m.i2cPins === undefined) {
          const C = m.board.consts || {}, pin = n => (n === undefined ? null : m.pins.get(m.board.pinOf(n)) || null), a = pin(C.SDA), c = pin(C.SCL);
          m.i2cPins = a && c && a.node > 0 && c.node > 0 ? [a, c] : null;
        }
        if (!m.i2cPins) continue;
        if (sl.usi) {
          // an ATtiny's USI takes the edges itself
          const vcc = mcuVcc(m), el = m.board.elec, th = [el.vil * vcc, el.vih * vcc], gnd = m.e.nodes[0], was = m.i2cWas || (m.i2cWas = [1, 1]);
          if (!(vcc > 0.5) || !m.powered) { m.i2cPull = -1; continue; }
          m.i2cPull = -1;
          const c = lev(m.i2cPins[1].node, gnd, th), a = lev(m.i2cPins[0].node, gnd, th);
          if (c !== undefined) was[1] = c; if (a !== undefined) was[0] = a;
          m.i2cPull = sl.sample(was[1], was[0]) ? m.i2cPins[0].node : -1;
          continue;
        }
        if (m.i2cFor !== m.run) {
          m.i2cFor = m.run; m.i2cPull = -1;
          const node = m.i2cPins[0].node, run = m.run;
          m.i2cBus = root.TubeChips.i2c({ addr: () => run.i2c.addr(), start: rd => run.i2c.start(rd), write: b => run.i2c.write(b), read: i => run.i2c.read(i > 0), stop: () => run.i2c.stop(), restart: () => run.i2c.stop() },
            on => { m.i2cPull = on ? node : -1; });
        }
        const vcc = mcuVcc(m), el = m.board.elec, th = [el.vil * vcc, el.vih * vcc], gnd = m.e.nodes[0];
        if (!(vcc > 0.5) || !m.powered) { if (m.i2cPull >= 0) m.i2cBus.reset(); continue; }
        m.i2cBus.sample(lev(m.i2cPins[1].node, gnd, th), lev(m.i2cPins[0].node, gnd, th), real ? sim.t : sim.steadyT || 0);
      }
    }
    sim.dispPoke = (force, master) => {
      if ((sim.steady || force) && disps.size) { sim.chipFlush(sim.steadyT || 0); disps.forEach(d => dispSample(d, sim.steadyT || 0, true)); }
      if (force && !sim.steady && master) { sim.busBurst = true; if (mcus.size > 1) boardListens(master); }
    };
    // the module's stamp: the ACKs pulling pins low, the supply current as a conductance
    sim.dispStamp = id => { const d = disps.get(id), keys = d.e.keys || [], g = new Float64Array(keys.length + 1); keys.forEach((k, j) => { if (d.pulls.has(k)) g[j] = G_PULL; }); g[keys.length] = d.gSupply; return g; };
    // the data pins a display drives high while it is read: a conductance to its supply at each (null: none)
    sim.dispHigh = id => { const d = disps.get(id); if (!d || !d.drives || !d.drives.size) return null; return (d.e.keys || []).map(k => (d.drives.has(k) ? G_PULL : 0)); };
    // a chip's own stamps (sim-chips.js): [kind, positions in the element's nodes…, value]
    sim.chipStamp = id => {
      const d = disps.get(id); if (!d || !d.stamps) return null;
      const keys = d.e.keys || [], at = k => (k === "_gnd" ? 0 : k === "_vdd" ? 1 : 2 + keys.indexOf(k));
      return d.stamps().map(s => (s[0] === "g" ? ["g", at(s[1]), at(s[2]), s[3]] : ["gm", at(s[1]), at(s[2]), at(s[3]), at(s[4]), s[5]]));
    };
    sim.dispReport = () => { const out = {}, answered = new Set([...disps.values()].map(d => d.i2cAddr()).filter(a => a !== null)); mcus.forEach(m => { const sl = m.run && m.run.i2c; if (sl && sl.usi) sl.answered.forEach(a => answered.add(a)); else if (sl && sl.addr() >= 0) answered.add(sl.addr()); }); disps.forEach((d, id) => { out[id] = d.report(() => d.extras(dispV(d)), answered); }); return out; };

    // --- running ---------------------------------------------------------------------
    // apply every event due by t, evaluate the parts they reach, until nothing more is due
    function settle(t, dc) {
      for (let it = 0; it < 2000; it++) {
        const touched = new Set(), todo = new Set();
        for (const o of pending) {
          let ev = null;
          while (o.pend.length && o.pend[0].t <= t + eps(t)) ev = o.pend.shift();
          if (!o.pend.length) pending.delete(o);
          if (ev && (ev.st !== o.st || ev.sg !== o.sg)) { o.st = ev.st; o.sg = ev.sg; touched.add(o.net); }
        }
        for (const d of devs) if (d.wake <= t + eps(t)) { d.wake = Infinity; todo.add(d); }
        for (const net of touched) {
          const [v, s] = resolve(net);
          if (v === net.v && s === net.s) continue;
          const vc = v !== net.v;
          net.v = v; net.s = s;
          if (vc) { if (net.rt[net.rt.length - 1] === t) net.rv[net.rv.length - 1] = v; else { net.rt.push(t); net.rv.push(v); } }
          net.fan.forEach(d => todo.add(d));
        }
        if (!todo.size) return true;
        for (const d of todo) evalDev(d, t, dc);
      }
      return false;   // a loop that does not settle (a ring of gates at DC)
    }
    // DC: every part at time 0, outputs at once; with the analogue solution x the ADCs read
    sim.dcInit = () => {
      nets.forEach(n => { n.v = ZERO; n.s = UNDET; n.rt = [0]; n.rv = [ZERO]; });
      outs.forEach(o => { o.st = ZERO; o.sg = UNDET; o.pend = []; });
      pending.clear();
      devs.forEach(d => { d.o = 3; d.os = -1; d.wake = Infinity; if (d.type === "adc") d.lvl = UNK; });
      mcus.forEach(m => { m.boot = undefined; m.dcBoot = undefined; m.doubt = undefined; m.powered = false; m.run = null; m.dcRun = null; m.soft = Infinity; m.alarm = Infinity; m.kept = {}; m.asked = false; m.webPast = []; m.webq = []; m.pw = null; m.log = []; m.past = []; m.resets = 0; m.floats.clear(); m.pins.forEach(p => { p.mode = Z; p.target = p.s0 = 0; p.pwm = null; p.lvl = 0; p.rd = 0; p.rt = [0]; p.rv = [UNK]; p.used = false; p.bus = false; p.full = undefined; }); m.bus = []; m.roles = new Map(); m.rxq = []; m.webq = []; m.uarts = m.uarts.filter(u => u.port < 8); m.uarts.forEach(u => { u.busy = 0; u.sent = 0; u.wire = 0; u.q = null; u.qi = 0; u.rk = 0; u.real = false; }); });
      devs.forEach(d => { if (d.type !== "adc") evalDev(d, 0, true); });
      settle(0, true);
      disps.forEach(d => { d.reset(); d.power = false; d.frames = []; d.warnings = []; d.overWarned = false; d.tMax = undefined; });
      sim.t = 0;
    };
    // after an analogue solution at DC: true when a DAC now drives another level
    sim.dcUpdate = x => {
      const before = [...dacs.values()].map(d => d.drive);
      // (a bus chip's part in the circuit, as the sketch leaves it: when it changes, the point is solved again)
      const chipSig = () => { let q = ""; disps.forEach(d => { if (d.stamps) q += JSON.stringify(d.stamps()) + "|"; }); return q; };
      const chips0 = chipSig();
      sim.x = x;
      adcCheck(0, x, true);
      settle(0, true);
      let moved = false;
      // a fresh start for the displays at each round: they read the solution, then the sketches' pins
      disps.forEach(d => { d.reset(); d.power = false; d.frames = []; d.warnings = []; d.tMax = undefined; dispSample(d, 0, false); });
      mcus.forEach(m => { if (mcuDc(m)) moved = true; });
      disps.forEach(d => { d.frames = []; });
      // the parts with a time of their own (clock, pattern) start from their state at 0
      return moved || chipSig() !== chips0 || [...dacs.values()].some((d, k) => d.drive !== before[k]);
    };
    sim.start = () => {
      devs.forEach(d => {
        if (d.type === "clock" || d.type === "pattern" || d.type === "encoder" || d.type === "servo" || d.type === "irrecv" || d.type === "sonar" || d.type === "presence") evalDev(d, 0, false);
        if (d.type === "dac") { d.t0 = 0; d.v0 = dacLevel(d, d.drive); }
      });
      settle(0, false);
      // the displays start blank with the sketch that writes them (the operating point's picture was its setup's)
      if (sim.x) disps.forEach(d => { d.reset(); d.power = false; d.frames = []; d.warnings = []; d.tMax = undefined; dispSample(d, 0, false); });
      // the sketches start with the run (their boards powered by the starting state); the pins' drive is recorded from here
      mcus.forEach(m => m.pins.forEach(p => { p.dr = sim.noDrive || p.node < 0 ? null : []; p.drFull = undefined; driveNote(m, p, 0); }));
      if (sim.x) mcus.forEach(m => mcuAdvance(m, 0));
      sim.t = 0; sim.kick = false;
    };
    // from zero (uic): the first accepted step t, its solution x. The logic set up on the starting
    // voltages (all zero, the supplies too) read every input as X; it starts again on x, so that a
    // preset or clear tied to the supply holds as it does in ngspice, but a clock that went from
    // that X to 1 over the step still counts as an edge (XSPICE: any change to 1 clocks)
    sim.restart = (t, x) => {
      const old = devs.map(d => [d.oclk, d.oce]);
      sim.dcInit(); sim.dcUpdate(x); sim.start();
      devs.forEach((d, k) => {
        if (old[k][0] === undefined || d.oclk === old[k][0]) return;
        d.oclk = old[k][0]; if (old[k][1] !== undefined) d.oce = old[k][1];
        d.wake = t;
      });
      sim.kick = false; sim.t = t;
      settle(t, false);
      mcus.forEach(m => mcuAdvance(m, t));
      return true;
    };
    // the next time anything happens after t: an event, a part's own wake, a ramp's end
    sim.nextTime = t => {
      let m = Infinity;
      for (const o of pending) if (o.pend.length && o.pend[0].t < m) m = o.pend[0].t;
      for (const d of devs) if (d.wake < m) m = d.wake;
      for (const d of dacs.values()) { const e = dacEnd(d); if (e > t + eps(t) && e < m) m = e; }
      // a chip's own clock (an ADC's ready pulse, a display's busy flag ending)
      for (const d of disps.values()) if (d.wake) { const e = d.wake(); if (e > t + eps(t) && e < m) m = e; }
      // a board's output still on its edge: the edge's end
      mcus.forEach(u => u.pins.forEach(p => { if (p.node >= 0 && p.s0 !== p.target) { const e = p.t0 + u.board.elec.edge; if (e > t + eps(t) && e < m) m = e; } }));
      return m;
    };
    // a board's output on its edge at t: the time the edge ends (0: none is). A live run takes the edge in one step
    sim.edgeEnd = t => {
      let m = 0;
      mcus.forEach(u => u.pins.forEach(p => { if (p.node >= 0 && p.s0 !== p.target) { const e = p.t0 + u.board.elec.edge; if (p.t0 <= t + eps(t) && e > t + eps(t) && (m === 0 || e < m)) m = e; } }));
      return m;
    };
    // the share of a step from xp to xn at which an ADC's input first crosses a threshold that
    // changes its level (null: none does)
    sim.crossing = (xp, xn) => {
      let best = null;
      for (const a of adcs) {
        const un = adcU(a, xn);
        if (adcClass(a, un, a.lvl) === a.lvl) continue;
        const up = adcU(a, xp);
        const ths = a.p.hyst ? [a.lvl === ONE ? a.p.lo : a.p.hi] : [a.p.lo, a.p.hi];
        for (const th of ths) {
          if ((up - th) * (un - th) > 0 || up === un) continue;
          const f = Math.max(0, Math.min(1, (th - up) / (un - up)));
          if (best === null || f < best) best = f;
        }
      }
      // a pin a sketch watches for an edge (an interrupt, pulseIn): its input thresholds, with their hysteresis
      mcus.forEach(m => {
        if (!m.run || !m.run.watch.size) return;
        const g = m.e.nodes[0], el = m.board.elec, vp = vAt(xp, m.e.nodes[1]) - vAt(xp, g), vn = vAt(xn, m.e.nodes[1]) - vAt(xn, g);
        if (vp < 0.5 || vn < 0.5) return;
        m.run.watch.forEach((lv, key) => {
          const p = m.pins.get(key); if (!p || p.node < 0) return;
          const up = (vAt(xp, p.node) - vAt(xp, g)) / vp, un = (vAt(xn, p.node) - vAt(xn, g)) / vn, th = p.rd ? el.vil : el.vih;
          if (p.rd ? un > th : un < th) return;
          if ((up - th) * (un - th) > 0 || up === un) return;
          const f = Math.max(0, Math.min(1, (th - up) / (un - up)));
          if (best === null || f < best) best = f;
        });
      });
      return best;
    };
    // an accepted time t with the analogue solution x: the ADCs read, the events due run;
    // true when a DAC started a new ramp (the analogue side takes it as a corner)
    sim.advance = (t, x) => {
      sim.kick = false; sim.snap = false; sim.jump = false; sim.t = t; sim.x = x;
      adcCheck(t, x, false);
      mcus.forEach(m => { m.t = t; });
      settle(t, false);
      disps.forEach(d => dispSample(d, t, false));
      if (mcus.size > 1 && !sim.busBurst) boardListens(null, true);
      mcus.forEach(m => mcuAdvance(m, t));
      // (a sketch that started PWM set its board's wake: no settle needed, the wake is a time of its own)
      return sim.kick;
    };
    // the DAC's stamp at time t (dc: its level): { s, c } in v(out) − (1 − s)·v(lo) − s·v(hi) = c
    sim.dacStamp = (id, t, steady) => {
      const d = dacs.get(id); if (!d) return { s: 0, c: 0 };
      // a contact (p.sw): no level of its own, only closed or open between its two nodes
      if (d.p.sw) return { s: 0, c: 0, z: !!d.z };
      const v = steady ? dacLevel(d, d.drive) : dacAt(d, t);
      return d.rail ? { s: v, c: 0, z: !!d.z } : { s: 0, c: v, z: !!d.z };
    };
    // the record of every net: its changes [t…], [state…] (0, 1, 2 = X)
    sim.record = () => {
      const out = [];
      nets.forEach(n => out.push({ name: n.key, t: Float64Array.from(n.rt), v: Uint8Array.from(n.rv) }));
      mcus.forEach(m => {
        const tx = uartFrames(m);
        m.pins.forEach(p => {
          if (!p.used) return;
          const f = tx.get(p.key);
          out.push({ name: m.id + "#" + p.key, t: Float64Array.from(f ? p.rt.concat(f.t) : p.rt), v: Uint8Array.from(f ? p.rv.concat(f.v) : p.rv) });
        });
      });
      return out;
    };
    // a live run: what the record held is handed out, each net and pin keeps its last state only;
    // and the text typed into a board's serial monitor goes to its sketch
    sim.forget = () => {
      const last = q => { const k = q.rt.length - 1; if (k > 0) { q.rt = [q.rt[k]]; q.rv = [q.rv[k]]; } };
      nets.forEach(last);
      devs.forEach(d => { if (d.type === "servo" && d.track && d.track.length > 1) d.track = [d.track[d.track.length - 1]]; });
      mcus.forEach(m => { m.pins.forEach(last); m.log.length = 0; m.past = []; m.hidPast = []; m.webPast = []; if (m.run) { m.run.webForget(); uartSend(m, m.t); m.uarts.forEach(u => { u.so = { k: 0, n: 0 }; if (u.next) u.busy = u.next.busy; u.next = null; u.sent = 0; const sp = m.run.port(u.port); if (sp) { sp.out.length = 0; sp.size = 0; if (sp.raw) { sp.raw.length = 0; u.rk = 0; } } }); m.run.serial.length = 0; if (m.run.hid) m.run.hid.length = 0; m.run.$.ser.size = 0; } });
    };
    // a browser's request to a board's web server, now: { id, method, url, body, type }
    sim.mcuHttp = (id, q) => { const m = mcus.get(id); if (!m || !m.run || !m.run.http) return false; return !!m.run.http(q, m.t - m.off); };
    sim.mcuInput = (id, text) => { const m = mcus.get(id); if (!m || !m.run) return false; if (m.run.input(text, 0, m.t - m.off)) m.soft = Math.min(m.soft, m.t); return true; };
    // a live run's hand on a part: an encoder turned by n detents (turn) or its knob pressed or let go (press), from t on
    sim.poke = (id, q, t) => {
      // a chip turned by hand (the AS5600's magnet): degrees
      const dp = disps.get(id);
      if (dp && dp.turn && q.turn) { dp.turn(q.turn, t); sim.kick = true; return true; }
      // a remote's key pressed (ir: what it sends) or let go (ir: null), seen by a receiver
      if (q.ir !== undefined) {
        const r = devs.find(k => k.id === id && k.type === "irrecv"); if (!r || !r.q) return false;
        if (q.ir) { irSend(r, q.ir, t, true); r.q.sort((a, b) => a[0] - b[0]); } else r.held = null;
        r.wake = r.q.length ? Math.min(r.q[0][0], r.held ? r.held.next - 0.02 : Infinity) : r.held ? r.held.next - 0.02 : Infinity;
        return true;
      }
      // a ranger's object moved (turn: cm); someone moving in front of a motion sensor (press) or not
      const sv = devs.find(k => k.id === id && (k.type === "sonar" || k.type === "presence"));
      if (sv) {
        if (sv.type === "sonar" && q.turn && sv.cm !== undefined) { sv.cm = Math.max(0, sv.cm + q.turn); return true; }
        if (sv.type === "presence" && q.press !== undefined && sv.q) { sv.q.push([t, q.press ? 1 : 0]); sv.q.sort((a, b) => a[0] - b[0]); sv.wake = Math.min(sv.wake, t); return true; }
        return false;
      }
      const d = devs.find(k => k.id === id && k.type === "encoder"); if (!d || !d.q) return false;
      const tau = 1 / (d.p.liveRate || 50);
      if (q.turn) { let t0 = Math.max(t, d.end || 0); for (let k = 0; k < Math.abs(q.turn); k++, t0 += tau) encDetent(d.q, t0, tau, q.turn > 0, d.p.bounce); d.end = t0; }
      if (q.press !== undefined) encPress(d.q, t, !!q.press, d.p.bounce);
      d.q.sort((a, b) => a[0] - b[0]); d.wake = d.q[0][0];
      return true;
    };
    // what the parts with a state of their own did: a servo's place and pulses, an encoder's count
    sim.hasParts = devs.some(d => d.type === "servo" || d.type === "encoder" || d.type === "irrecv" || d.type === "sonar" || d.type === "presence");
    sim.partReport = t => {
      const out = {};
      devs.forEach(d => {
        if (d.type === "servo" && d.track) { const a = servoAt(d, t); out[d.id] = { angle: a, to: d.to, us: d.us, period: d.per, on: !!d.on, pulses: d.n, moving: !!d.mv, track: d.track.concat([[t, a]]), notes: (d.notes || []).slice() }; }
        else if (d.type === "encoder" && d.st) { out[d.id] = { pos: d.pos, a: d.st[0], b: d.st[1], s: d.st[2] }; if (d.p.ppr) out[d.id].index = d.turns || 0; }
        else if (d.type === "irrecv" && d.q) out[d.id] = { frames: d.n, last: d.last, low: !!d.st, held: !!d.held };
        else if (d.type === "sonar" && d.q) out[d.id] = { cm: d.cm, pings: d.n, echo: d.w, high: !!d.st, notes: d.notes.slice() };
        else if (d.type === "presence" && d.q) out[d.id] = { on: !!d.st, moving: !!d.mv, triggers: d.n };
      });
      return out;
    };
    sim.state = key => { const n = nets.get(key); return n ? n.v : null; };
    return sim;
  }

  root.TubeDigital = { create, PORTS, ZERO, ONE, UNK };
})(typeof window !== "undefined" ? window : globalThis);
