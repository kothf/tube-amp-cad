/* Electrical rules check on pin types (no DOM; the CAD's Checks list, Node tests).
   Every pin of every part has a role:
     in    an input that draws no current to speak of and takes its DC level from outside: a
           grid, a gate, a base, an op-amp's inputs, a regulator's ADJ, a 555's trigger
     out   an output that sets its net's voltage: an op-amp's, a regulator's, a 555's
     pwr   a supply pin of an IC
     src   a supply or a signal source (a battery, a rail, the mains, a generator)
     def   any other terminal that carries DC and so defines the level of what it is wired to (an
           anode, a cathode, a collector, a diode, a connector to the outside world)
     -     a capacitor's plate: no DC through it
   and some parts pass DC from pin to pin (a resistor, a choke, a winding, a switch, a fuse).
   The rules:
     1  an input with no DC path: nothing but capacitors and other inputs on its net, however far
        one follows resistors and windings (a grid without its leak, a gate left hanging)
     2  a supply pin fed by nothing
     3  outputs wired together, or an output wired to ground or straight to a supply
     4  an IC's two supply pins on one net; a supply shorted by its own wiring
   check({ parts: [{ label, type, params, pins: [{ id, net }] }] }) → [{ rule, text, refs: [label] }];
   net 0 is ground, a pin without a net is left to the "unconnected pins" check. */
(function (root) {
  "use strict";
  const SYM = () => (root.CadLib && root.CadLib.SPICE_SYMS) || {};
  // a SPICE part's box pin, by what its maker called it (only the plain cases: a wrong guess is a false alarm)
  const boxRole = name => { const n = String(name || "").toLowerCase().replace(/[\s_]/g, ""); return /^(vcc|vdd|vee|vss|v\+|v-|vs\+|vs-|vp|vn|vin)$/.test(n) ? "pwr" : /^(out|output|vout|vo)$/.test(n) ? "out" : /^(in\+|in-|\+in|-in|inp|inn|inv|noninv|adj|fb)$/.test(n) ? "in" : "def"; };
  const ROLES = {
    ground: () => "-", offsheet: () => "-", netlabel: () => "-", bus: () => "-", hport: () => "-", sheetsym: () => "-", capacitor: () => "-", electrolytic: () => "-", note: () => "-", frame: () => "-", scope: () => "-", mov: () => "-", pptc: () => "-", gdt: () => "-", esd: () => "-",
    tube: id => (/^G\d?$/.test(id) ? "in" : "def"), eye: id => (id === "G" ? "in" : "def"),
    npn: id => (id === "B" ? "in" : "def"), pnp: id => (id === "B" ? "in" : "def"),
    nmos: id => (id === "G" ? "in" : "def"), pmos: id => (id === "G" ? "in" : "def"), njf: id => (id === "G" ? "in" : "def"), pjf: id => (id === "G" ? "in" : "def"),
    opamp: id => (id === "+" || id === "-" ? "in" : id === "OUT" ? "out" : id === "V+" || id === "V-" ? "pwr" : "-"),
    // (its inputs are biased inside, through the gain setting's input resistance to GND)
    classd: id => (id === "IN+" || id === "IN-" ? "def" : id === "OUT+" || id === "OUT-" ? "out" : id === "PVCC" || id === "GND" || id === "VDD" ? "pwr" : "-"),
    chipamp: id => (id === "+" || id === "-" ? "in" : id === "OUT" ? "out" : id === "V+" || id === "V-" ? "pwr" : "-"),
    // a motor driver IC: its motor supply and ground; inputs with pull-downs inside define their own level, the TTL and
    // open-drain ones need driving; the bridge outputs; the logic supply may share the motor's (both 5 V)
    // a BLDC driver: VCC and ground; SPEED pulled down inside; DIR, SCL, SDA driven from outside; U, V, W and the
    // regulators' outputs; FG open drain
    bldcdrv: id => (id === "VCC" || id === "GND" || id === "PGND" || id === "SWGND" ? "pwr" : id === "SPEED" ? "def" : id === "DIR" ? "in" : id === "U" || id === "V" || id === "W" || id === "VREG" || id === "V3P3" ? "out" : "-"),
    // a brushless ESC: SIG driven from outside (a servo pulse), the battery, the phases and the BEC driven by it
    micmod: id => (id === "OUT" ? "out" : id === "GAIN" || id === "AR" ? "-" : "pwr"),
    ampmod: id => (id === "L" || id === "R" ? "in" : id === "L+" || id === "L-" || id === "R+" || id === "R-" ? "out" : "pwr"),
    esc: id => (id === "SIG" ? "in" : id === "A" || id === "B" || id === "C" || id === "+5V" ? "out" : "pwr"),
    // a Darlington array: inputs pulled down inside (open is off), the outputs (open collector: they may be joined or left open), COM a clamp return
    // a gate driver: its supplies power, the inputs pulled inside where the chip has pulls, the gate outputs; VB/VS the bootstrap
    gdrv: (id, p) => {
      const L = root.CadLib || {}, D = L.GATE_DRIVERS || {}, m = L.gdrvOf ? L.gdrvOf({ params: p }) : D[p.model] || D.UCC27524;
      if (!m) return "-";
      if ([m.vdd, m.gnd, m.vlog, m.vss].includes(id)) return "pwr";
      // the DRV8301: its buck supply and analogue ground; its regulators' and amplifiers' outputs
      if (m.three) { if (id === "PVDD2" || id === "AGND") return "pwr"; if (["SO1", "SO2", "PH"].includes(id)) return "out"; }
      const q = m.ins[id]; if (q) return q.pd || q.pu ? "def" : "in";
      return m.outs.some(o => o.id === id) ? "out" : "-";
    },
    // an eFuse's EN/UVLO must be driven (tied to IN or a divider); the uPC1237's detector inputs may stay open
    daudio: id => (["AVDD", "CPVDD", "DVDD", "VDD", "VCC", "VA", "VD", "VL", "AGND", "DGND", "CPGND", "GND", "AVCC_L", "AVCC_R", "VCCA", "DVCC", "AGND_L", "AGND_R", "TVDD", "VDDL", "VDDR", "AVSS", "DVSS", "VSSL", "VSSR", "PVDD", "IOVDD", "PGND", "VCC1", "VCC2L", "VCC2R", "AGND1", "AGND2", "AGND3L", "AGND3R", "VBUS", "VCCP", "VCCL", "VCCR", "AGNDL", "AGNDR", "ZGND"].includes(id) ? "pwr" : ["SCK", "XSMT", "FMT", "FLT", "DEMP", "SCKI", "MD0", "MD1", "RST", "OMCK", "RXSEL0", "RXSEL1", "TXSEL0", "TXSEL1", "RESETB", "ADDR", "PDN", "PSN", "DIF0", "DIF1", "DIF2", "ACKS", "SMUTE", "SD", "SLOW", "SSLOW", "DEM0", "INV", "LDOE", "TESTE", "RESET", "SELFBOOT", "ADDR0", "ADDR1", "PLL_MODE0", "PLL_MODE1", "MUTE", "FMT0", "FMT1", "MONO", "CHSL", "DEM", "PSEL", "TEST0", "TEST1", "XIN", "XTI", "SDIN", "VIN"].includes(id) ? "in" : ["OUTL", "OUTR", "DOUT", "SDOUT", "RERR", "AUDIO", "96KHZ", "TX", "RMCK", "DACL", "DACLB", "DACR", "DACRB", "AOUTLP", "AOUTLN", "AOUTRP", "AOUTRN", "VOUT0", "VOUT1", "VOUT2", "VOUT3", "IOUTLP", "IOUTLN", "IOUTRP", "IOUTRN", "ZERO", "MCLK", "TX0", "CLKOUT", "VOUTL", "VOUTR", "SSPND", "VOUT"].includes(id) ? "out" : "-"),
    buckic: id => (id === "GND" || id === "VIN" ? "pwr" : id === "OUT" || id === "SW" ? "out" : id === "ON" || id === "EN" || id === "FB" ? "in" : "-"),
    protic: id => (id === "GND" || id === "VCC" || id === "IN" ? "pwr" : id === "EN" ? "in" : "-"),
    darl: id => (id === "GND" || id === "VS" ? "pwr" : /^IN/.test(id) ? "def" : "-"),
    // a thyristor's gate needs something to drive it (a resistor, a DIAC, an optotriac)
    scr: id => (id === "G" ? "in" : "def"), triac: id => (id === "G" ? "in" : "def"),
    mdrv: (id, p) => {
      const D = (root.CadLib && root.CadLib.MOTOR_DRIVERS) || {}, m = D[p.model] || D.DRV8833, pin = m && m.pins.find(q => q[0] === id);
      if (!pin) return "-";
      if (id === m.vs || id === "GND") return "pwr";
      if (pin[2] === "l") return id === "ILIM" || id === "SR" ? "-" : m.rpd ? "def" : "in";
      if (pin[2] === "r") return /^(nFAULT|CS|IS)$/.test(id) ? "-" : "out";
      return id === m.vlog ? "def" : "-";
    },
    logic: id => (id === "VCC" || id === "GND" ? "pwr" : /^(Y|Q\d*|QN|CO)$/.test(id) ? "out" : "in"), logicsrc: id => (id === "+" ? "src" : "-"),
    // a microcontroller board's pins hold their level (an output, or an input with its pull-up): a base
    // resistor from one is a DC path
    mcu: id => (id === "GND" ? "-" : "def"), lcd: () => "-", encoder: () => "-", thermistor: () => "-", buzzer: () => "-", crystal: () => "-", antenna: (id, p) => ((p.kind || "matched") === "matched" ? "def" : "-"), servo: id => (id === "SIG" ? "in" : "pwr"), irrecv: id => (id === "OUT" ? "-" : "pwr"), sonar: id => (id === "TRIG" ? "in" : id === "ECHO" ? "out" : "pwr"), irdist: id => (id === "VO" ? "out" : "pwr"), linesens: id => (id === "VCC" || id === "GND" ? "pwr" : id === "LEDON" ? "in" : /^[1-8]$/.test(id) ? "-" : "out"), presence: id => (id === "VCC" || id === "VIN" || id === "GND" ? "pwr" : id === "OUT" || id === "TX" ? "out" : id === "3V3" ? "-" : "in"), loadcell: () => "-", fsr: () => "-", reed: () => "-", hall: id => (id === "OUT" ? "out" : "pwr"), endstop: id => (id === "VCC" || id === "GND" ? "pwr" : id === "SIG" ? "out" : "-"), touch: id => (id === "I/O" ? "out" : "pwr"), charger: id => (id === "STAT" ? "out" : id === "PROG" ? "-" : "pwr"), dcdc: () => "pwr", acdc: () => "pwr", bms: () => "pwr", stepper: () => "-", dcmotor: () => "-", linact: () => "-", pump: () => "-", acmotor: () => "-", solenoid: () => "-", bldc: id => (id === "H+" || id === "H-" ? "pwr" : /^H[UVW]$/.test(id) ? "out" : "-"), optenc: id => (id === "V+" || id === "GND" ? "pwr" : "out"), encmotor: id => (id === "VCC" || id === "GND" ? "pwr" : id === "A" || id === "B" ? "out" : "-"), fan: id => (id === "TACH" ? "-" : id === "PWM" ? "in" : "pwr"), motorpot: () => "-", l298n: id => (id === "VS" || id === "GND" ? "pwr" : /^(IN|EN)/.test(id) ? "in" : "-"), uln2003: id => (id === "+" || id === "-" ? "pwr" : /^IN/.test(id) ? "in" : "-"), stepdrv: (id, p) => (/^(VMOT|GNDM|GND)$/.test(id) || (id === "VDD" && p.model !== "DRV8825") ? "pwr" : /^[12][AB]$/.test(id) || id === "VDD" ? "-" : /^(EN|MS[123]|SLP)$/.test(id) || (id === "RST" && p.model === "DRV8825") ? "def" : "in"),   /* pulled up or down on the module (SLP up on the A4988's) */ acs712: id => (id === "OUT" ? "out" : id === "VCC" || id === "GND" ? "pwr" : "-"), chip: (id, p) => { const m = CadLib.busChip({ params: p }); return id === m.vdd || id === m.gnd || /^(VA[+-]|VCC|VDD|VSS|DGND|AGND[LR]|GND)$/.test(id) ? "pwr" : /^(OUT\d?|VOUT[LR]|SDO|REF)$/.test(id) ? "out" : /^(SDA|DQ|P0[AWB]|VIN[+-]|ALRT)$/.test(id) ? "-" : "in"; },
    timer555: id => ({ 1: "pwr", 8: "pwr", 3: "out", 2: "in", 6: "in", 4: "in" }[id] || "def"),
    reg: id => (id === "O" ? "out" : id === "I" ? "pwr" : "in"), tl431: id => (id === "R" ? "in" : "def"),
    vcvs: id => (/^C/.test(id) ? "in" : "src"), vccs: id => (/^C/.test(id) ? "in" : "def"),
    vdc: () => "src", battery: () => "src", rail: () => "src", mains: () => "src", siggen: () => "src", rfport: () => "src", pickup: () => "src", phono: () => "src", isrc: () => "def",
    spice: (id, p) => { const sy = SYM()[p.sym]; if (sy) return (ROLES[sy.erc || sy.type] || (() => "def"))(id, {}); return boxRole((p.pinNames || [])[+id - 1]); }
  };
  // the pins DC passes between: groups of pin ids, or true for all of a part's pins
  const PASS = {
    resistor: true, pot: true, inductor: true, fuse: true, ntc: true, lamp: true, meter: true, speaker: true, switch: true, spst: true, rotary: true,
    opt_se: [["P1", "P2"], ["S1", "S2"]], opt_cat: [["P1", "P2"], ["S1", "S2"]], itx: [["P1", "P2"], ["S1", "S2"]], opt_pp: [["P1", "U1", "CT", "U2", "P2"], ["S1", "S2"]],
    ptx: [["HT1", "CT", "HT2"]], ptx_cat: [["P1", "P2"], ["HT1", "CT", "HT2", "B"], ["X1", "X2"]], htx: [["P1", "P2"], ["S1", "CT", "S2"]], sovtx: (pins, p) => [["P1", "P2"], ...root.CadLib.sovTx(p.model).windings.map(w => w.pins)], vactrol: [["1", "2"]],
    antenna: (pins, p) => (["folded", "loop", "rod"].includes(p.kind) ? [["1", "2"]] : []),
    relay: pins => [["A1", "A2"], ...[1, 2, 3, 4].map(k => [`${k}1`, `${k}2`, `${k}4`]).filter(g => pins.includes(g[0]))]
  };
  const roleOf = (part, id) => { const f = ROLES[part.type]; return f ? f(id, part.params || {}) : PASS[part.type] ? "-" : "def"; };

  function check(circuit) {
    const parts = (circuit && circuit.parts) || [], issues = [];
    // nets joined by what passes DC (union-find over net numbers)
    const up = new Map(), find = n => { let r = n; while (up.has(r) && up.get(r) !== r) r = up.get(r); up.set(n, r); return r; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
    const wired = p => p.net !== undefined && p.net !== null;
    parts.forEach(part => {
      let g = PASS[part.type]; if (!g) return;
      const ids = part.pins.map(p => p.id);
      if (typeof g === "function") g = g(ids, part.params || {});
      (g === true ? [ids] : g).forEach(group => { const nets = part.pins.filter(p => group.includes(p.id) && wired(p)).map(p => p.net); nets.forEach(n => join(nets[0], n)); });
    });
    // per net: its pins by role; per DC island: whether anything defines its level
    const onNet = new Map(), defined = new Set([find(0)]);
    parts.forEach(part => part.pins.forEach(p => {
      if (!wired(p)) return;
      const role = roleOf(part, p.id);
      if (!onNet.has(p.net)) onNet.set(p.net, []);
      onNet.get(p.net).push({ part, id: p.id, role });
      if (role === "def" || role === "src" || role === "out") defined.add(find(p.net));
    }));
    // the island is fixed once every join is made: resolve again
    const isDefined = n => [...defined].some(d => find(d) === find(n));
    const name = x => `${x.part.label || x.part.type}.${x.id}`;
    const say = (rule, text, list) => issues.push({ rule, text, refs: [...new Set(list.map(x => x.part.label).filter(Boolean))] });

    // 1, 2: inputs and supply pins with nothing behind them
    const floating = { in: [], pwr: [] };
    onNet.forEach((list, net) => { if (isDefined(net)) return; list.forEach(x => { if (floating[x.role]) floating[x.role].push(x); }); });
    if (floating.in.length) say("float", `No DC path for ${floating.in.map(name).join(", ")}: only capacitors and other inputs are wired to ${floating.in.length > 1 ? "them" : "it"}. Give ${floating.in.length > 1 ? "each" : "it"} a resistor to ground or to its bias (a grid leak, a gate or base resistor).`, floating.in);
    if (floating.pwr.length) say("power", `Supply pin${floating.pwr.length > 1 ? "s" : ""} fed by nothing: ${floating.pwr.map(name).join(", ")}.`, floating.pwr);
    // 3: outputs against each other, against ground, against a supply
    onNet.forEach((list, net) => {
      const outs = list.filter(x => x.role === "out"), src = list.filter(x => x.role === "src" && (x.part.type === "rail" || x.part.type === "vdc" || x.part.type === "battery"));
      if (!outs.length) return;
      const byPart = [...new Set(outs.map(x => x.part))];
      if (byPart.length > 1) say("outputs", `Outputs wired together: ${outs.map(name).join(", ")}. Put a resistor in each, or use one.`, outs);
      if (net === 0) say("outputs", `Output${outs.length > 1 ? "s" : ""} wired to ground: ${outs.map(name).join(", ")}.`, outs);
      else if (src.length) say("outputs", `Output ${outs.map(name).join(", ")} wired straight to the supply ${src.map(x => (x.part.type === "rail" && x.part.params && x.part.params.name) || x.part.label).filter((t, i, a) => a.indexOf(t) === i).join(", ")}.`, outs.concat(src));
    });
    // 4: an IC's supply pins on one net; a supply's own terminals on one net
    parts.forEach(part => {
      const pw = part.pins.filter(p => wired(p) && roleOf(part, p.id) === "pwr");
      if (pw.length === 2 && pw[0].net === pw[1].net && (part.type === "opamp" || part.type === "chipamp" || part.type === "timer555" || part.type === "logic" || part.type === "spice")) say("power", `${part.label}: its supply pins ${pw[0].id} and ${pw[1].id} are on one net, so it has no supply.`, [{ part }]);
      if ((part.type === "vdc" || part.type === "battery" || part.type === "mains") && part.pins.length === 2 && wired(part.pins[0]) && part.pins[0].net === part.pins[1].net) say("short", `${part.label} is shorted: both its terminals are on one net.`, [{ part }]);
    });
    return issues;
  }
  root.CadErc = { check, roleOf };
})(typeof window !== "undefined" ? window : globalThis);
