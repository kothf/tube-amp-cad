/* =============================================================================
   BOARD DESIGN — 3D (no DOM, Node-testable). The board and every part as closed solids
   (polyhedra with planar faces), in millimetres, world axes x right, y up (board y
   flipped), z up from the board's bottom face. From them: STEP (ISO 10303-21, AP214,
   advanced B-rep with shared edges and colours) and the meshes of the 3D view.
   A solid: { name, ref, color: [r, g, b], alpha, verts: [[x, y, z]...], faces: [{ loops: [[i...]...], n: [nx, ny, nz], vn? }], round? }
   (loops[0] outer, counter-clockwise about the outward normal n; further loops are holes; vn: smooth
   normals of a round side's corners). round: the solid's true shape (an extruded circle, or the board's
   outline with round corners and holes) that STEP writes as circles and cylindrical surfaces.
   Depends on: board-core.js
   ============================================================================= */
(function (root) {
  "use strict";
  const B = () => root.BoardCore;
  const C = {
    board: [0.09, 0.38, 0.2], lead: [0.8, 0.8, 0.82], metal: [0.78, 0.78, 0.8], black: [0.12, 0.12, 0.13], resistor: [0.42, 0.6, 0.86], diode: [0.1, 0.1, 0.1],
    band: [0.75, 0.75, 0.75], film: [0.82, 0.22, 0.14], disc: [0.9, 0.6, 0.25], ecap: [0.12, 0.2, 0.45], ecapTop: [0.7, 0.72, 0.75], snapin: [0.13, 0.13, 0.15],
    glass: [0.78, 0.88, 0.95], neon: [1, 0.62, 0.42], plate: [0.3, 0.3, 0.32], getter: [0.62, 0.62, 0.66], ceramic: [0.9, 0.87, 0.78], bakelite: [0.16, 0.13, 0.11], core: [0.36, 0.36, 0.39],
    coil: [0.86, 0.55, 0.2], terminal: [0.1, 0.55, 0.28], jack: [0.15, 0.15, 0.16], pot: [0.25, 0.27, 0.32], trim: [0.2, 0.35, 0.75], led: [0.9, 0.15, 0.1],
    wireRed: [0.8, 0.12, 0.1], wireBlack: [0.08, 0.08, 0.08], generic: [0.55, 0.55, 0.58], chipCap: [0.66, 0.52, 0.34], glassRed: [0.7, 0.2, 0.15],
    sockBrown: [0.45, 0.33, 0.25], sockTan: [0.72, 0.62, 0.52], xt: [0.96, 0.74, 0.12], gold: [0.85, 0.68, 0.3], nylon: [0.93, 0.9, 0.81],
    die: [0.32, 0.34, 0.42], ecore: [0.62, 0.6, 0.52], bung: [0.1, 0.1, 0.1], solder: [0.9, 0.9, 0.93],
    // a connector's pin 1 (its pin, and a dot on the body beside it), pin 2 (its pin, blue) and its latch: marked so they're seen at a glance
    pin1: [0.9, 0.08, 0.06], pin2: [0.1, 0.45, 1], latch: [1, 0.55, 0.05]
  };
  // pad 1 of a footprint (by number, else the first pad)
  const padOne = pads => pads.find(p => String(p.num) === "1") || pads[0];
  const padTwo = pads => pads.find(p => String(p.num) === "2");
  // a connector pin's colour: pin 1 red, pin 2 blue, else its own
  const pinCol = (p, p1, p2, own) => (p === p1 ? C.pin1 : p === p2 ? C.pin2 : own);
  // the red dot of pin 1: 0.9 mm square, just proud of a face at height z
  const pin1Dot = (x, y, z, to) => box(x - 0.45, y - 0.45, x + 0.45, y + 0.45, z, z + 0.04, C.pin1, to);
  // ---------------------------------------------------------------------------
  // What each body is made of, for the thermal map and the export to MöbiusCAD: k W/(m·K), density
  // g/cm³, cp J/(kg·K), emis = emissivity of its surface (bare metal low, paint, lacquer, sleeves,
  // epoxy and glass high). Handbook values (Incropera; Vishay/Nexperia package notes for the
  // moulding compound, tinned leads and plated tabs).
  // ---------------------------------------------------------------------------
  const MATERIALS = {
    lead: { name: "Tinned copper", k: 385, density: 8.9, cp: 385, emis: 0.3, cat: "copper" },
    tab: { name: "Copper, nickel-plated", k: 390, density: 8.9, cp: 385, emis: 0.15, cat: "copper" },
    frame: { name: "Copper lead frame", k: 390, density: 8.9, cp: 385, emis: 0.3, cat: "copper" },
    copper: { name: "Copper", k: 391, density: 8.96, cp: 385, emis: 0.3, cat: "copper" },
    winding: { name: "Enamelled copper", k: 391, density: 8.96, cp: 385, emis: 0.9, cat: "copper" },
    gold: { name: "Brass, gold-plated", k: 110, density: 8.5, cp: 380, emis: 0.05, cat: "copper" },
    metal: { name: "Steel, nickel-plated", k: 50, density: 7.85, cp: 460, emis: 0.12, cat: "steel" },
    kovar: { name: "Kovar, nickel-plated", k: 17, density: 8.36, cp: 440, emis: 0.12, cat: "steel" },
    plate: { name: "Nickel, carbonised", k: 70, density: 8.9, cp: 445, emis: 0.85, cat: "other" },
    core: { name: "Electrical steel, varnished", k: 30, density: 7.65, cp: 450, emis: 0.85, cat: "steel" },
    can: { name: "Aluminium can, sleeved", k: 167, density: 2.7, cp: 896, emis: 0.9, cat: "aluminium" },
    alBare: { name: "Aluminium, bare", k: 167, density: 2.7, cp: 896, emis: 0.1, cat: "aluminium" },
    glass: { name: "Glass (borosilicate 3.3)", k: 1.2, density: 2.23, cp: 830, emis: 0.92, cat: "ceramic" },
    alumina: { name: "Alumina, lacquered", k: 30, density: 3.9, cp: 880, emis: 0.9, cat: "ceramic" },
    ceramic: { name: "Steatite", k: 2.5, density: 2.7, cp: 830, emis: 0.9, cat: "ceramic" },
    bakelite: { name: "Bakelite", k: 0.2, density: 1.3, cp: 1500, emis: 0.9, cat: "plastic" },
    epoxy: { name: "Epoxy moulding compound", k: 0.7, density: 1.9, cp: 900, emis: 0.9, cat: "plastic" },
    clearEpoxy: { name: "Epoxy, clear", k: 0.2, density: 1.15, cp: 1100, emis: 0.9, cat: "plastic" },
    film: { name: "Polypropylene film in epoxy", k: 0.25, density: 1.1, cp: 1700, emis: 0.9, cat: "plastic" },
    attach: { name: "Die attach (silver epoxy)", k: 2, density: 3.2, cp: 600, emis: 0.9, cat: "other" },
    silicon: { name: "Silicon", k: 148, density: 2.33, cp: 705, emis: 0.6, cat: "other" },
    solder: { name: "Solder (SAC305)", k: 58, density: 7.4, cp: 232, emis: 0.1, cat: "other" },
    plastic: { name: "Nylon PA66-GF30", k: 0.35, density: 1.36, cp: 1500, emis: 0.9, cat: "plastic" },
    pvc: { name: "PVC insulation", k: 0.19, density: 1.4, cp: 1000, emis: 0.9, cat: "plastic" },
    // inside an electrolytic: the wound foil and paper soaked in electrolyte (one isotropic value: across the
    // layers it is lower, along them far higher), and the rubber bung its leads come out through
    ecore: { name: "Wound foil and paper, electrolyte-soaked", k: 1.0, density: 1.3, cp: 1800, emis: 0.9, cat: "other" },
    gas: { name: "Dry nitrogen (sealed in the can)", k: 0.026, density: 0.00115, cp: 1040, emis: 0.9, cat: "other" },
    rubber: { name: "EPDM rubber", k: 0.25, density: 1.2, cp: 1900, emis: 0.9, cat: "plastic" },
    anodised: { name: "Aluminium, black anodised", k: 200, density: 2.7, cp: 896, emis: 0.85, cat: "aluminium" }
  };
  // a body's material where its drawing says none: by its colour, else by the part's type
  const MAT_BY_COLOR = [["lead", "lead"], ["metal", "metal"], ["getter", "metal"], ["plate", "plate"], ["gold", "gold"], ["coil", "winding"],
    ["glass", "glass"], ["glassRed", "glass"], ["neon", "glass"], ["ecap", "can"], ["snapin", "can"], ["ecapTop", "alBare"], ["core", "core"],
    ["ceramic", "ceramic"], ["disc", "ceramic"], ["chipCap", "ceramic"], ["sockBrown", "bakelite"], ["sockTan", "bakelite"], ["bakelite", "bakelite"],
    ["film", "film"], ["led", "clearEpoxy"], ["wireRed", "pvc"], ["wireBlack", "pvc"], ["resistor", "alumina"]];
  function matKey(color, type) {
    const hit = color && MAT_BY_COLOR.find(([c]) => { const v = C[c]; return v && Math.abs(v[0] - color[0]) + Math.abs(v[1] - color[1]) + Math.abs(v[2] - color[2]) < 1e-6; });
    if (hit) return hit[1];
    if (/^(resistor|rheostat|wirewound)/.test(type || "")) return "alumina";
    if (color && Math.abs(color[0] - C.black[0]) + Math.abs(color[1] - C.black[1]) + Math.abs(color[2] - C.black[2]) < 1e-6) return "epoxy";
    return "plastic";
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const avg = pts => { const s = [0, 0, 0]; pts.forEach(p => { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }); return s.map(v => v / pts.length); };
  function newell(V, loop) { const n = [0, 0, 0]; for (let i = 0; i < loop.length; i++) { const a = V[loop[i]], b = V[loop[(i + 1) % loop.length]]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); } return n; }
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map(c => c / l); };
  // a face whose outer loop turns counter-clockwise about `want`, holes the other way
  function face(V, loops, want) {
    const L = loops.map((l, k) => { const n = newell(V, l), good = k === 0 ? dot(n, want) > 0 : dot(n, want) < 0; return good ? l : l.slice().reverse(); });
    return { loops: L, n: unit(newell(V, L[0])) };
  }
  const circle = (r, n) => Array.from({ length: n }, (_, k) => { const a = 2 * Math.PI * k / n; return [r * Math.cos(a), r * Math.sin(a)]; });
  const sides = r => (r < 1 ? 12 : r < 4 ? 20 : 32);

  // ---------------------------------------------------------------------------
  // Prisms in a part's own frame (footprint x, y with y down, z up from the board surface);
  // `to` maps a local point to the world. axis z: poly in (x, y); x: in (y, z); y: in (x, z).
  // ---------------------------------------------------------------------------
  function prism(axis, poly, a1, a2, color, to, extra) {
    if (Math.abs(a2 - a1) < 0.02) return null;                 // nothing to draw (a lead of no length)
    const P = (u, v, w) => (axis === "z" ? [u, v, w] : axis === "x" ? [w, u, v] : [u, w, v]);
    const V = [], n = poly.length;
    poly.forEach(([u, v]) => V.push(to(P(u, v, a1))));
    poly.forEach(([u, v]) => V.push(to(P(u, v, a2))));
    const cb = avg(V.slice(0, n)), ct = avg(V.slice(n)), axisW = sub(ct, cb), mid = avg([cb, ct]), F = [];
    F.push(face(V, [poly.map((_, i) => i)], axisW.map(c => -c)), face(V, [poly.map((_, i) => n + i)], axisW));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = [i, j, n + j, n + i]; F.push(face(V, [q], sub(avg(q.map(k => V[k])), mid))); }
    return { color, alpha: 1, verts: V, faces: F, ...(extra || {}) };
  }
  const rect = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  const box = (x1, y1, x2, y2, z1, z2, color, to, ex) => prism("z", rect(x1, y1, x2, y2), z1, z2, color, to, ex);
  // a round prism; it also carries its true shape (s.round: an extruded circle) for STEP, and
  // radial vertex normals on its sides so the 3D view shades it smooth
  function cyl(axis, u, v, r, a1, a2, color, to, ex) {
    const s = prism(axis, circle(r, sides(r)).map(([a, b]) => [u + a, v + b]), a1, a2, color, to, ex);
    if (!s) return s;
    const P = (p, q, w) => (axis === "z" ? [p, q, w] : axis === "x" ? [w, p, q] : [p, w, q]);
    const c1 = to(P(u, v, a1)), c2 = to(P(u, v, a2)), A = unit(sub(c2, c1));
    s.round = { o: c1, a: A, x: unit(sub(to(P(u + r, v, a1)), c1)), h: Math.hypot(...sub(c2, c1)), outer: [{ c: [0, 0], r, p: [r, 0] }], holes: [] };
    const radial = p => { const d = sub(p, c1), k = dot(d, A); return unit(sub(d, A.map(c => c * k))); };
    s.faces.forEach((f, i) => { if (i > 1) f.vn = f.loops[0].map(k => radial(s.verts[k])); });
    return s;
  }
  // a prism with holes through it (a connector's shroud round its mouth, an insert with its socket
  // holes): the outer polygon and each hole's polygon, all in the same plane, extruded from a1 to a2
  function holedPrism(axis, outer, holes, a1, a2, color, to) {
    const P = (u, v, w) => (axis === "z" ? [u, v, w] : axis === "x" ? [w, u, v] : [u, w, v]);
    const V = [], F = [], rings = [outer, ...holes].map(poly => {
      const b = V.length; poly.forEach(([u, v]) => V.push(to(P(u, v, a1)))); const t = V.length; poly.forEach(([u, v]) => V.push(to(P(u, v, a2))));
      return { poly, b, t, n: poly.length };
    });
    const axisW = sub(to(P(0, 0, a2)), to(P(0, 0, a1)));
    F.push(face(V, rings.map(r => r.poly.map((_, i) => r.b + i)), axisW.map(c => -c)), face(V, rings.map(r => r.poly.map((_, i) => r.t + i)), axisW));
    rings.forEach((r, k) => {
      const mid = avg(V.slice(r.b, r.b + r.n).concat(V.slice(r.t, r.t + r.n)));
      for (let i = 0; i < r.n; i++) {
        const j = (i + 1) % r.n, q = [r.b + i, r.b + j, r.t + j, r.t + i], out = sub(avg(q.map(e => V[e])), mid);
        F.push(face(V, [q], k ? out.map(c => -c) : out));       // a hole's walls face into the hole
      }
    });
    return { color, alpha: 1, verts: V, faces: F, holeFaces: [2 + outer.length, F.length] };
  }
  /** A face as triangles (index triples into V), for the 3D view: a fan when it is one convex loop,
      else its holes bridged into the outer loop and the result cut into ears */
  function triangles(V, f) {
    const n = f.n, ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
    const iu = (ax + 1) % 3, iv = (ax + 2) % 3, sg = n[ax] >= 0 ? 1 : -1;
    const P = i => [V[i][iu] * sg, V[i][iv]];
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const L0 = f.loops[0];
    const convex = L0.every((_, i) => cross(P(L0[i]), P(L0[(i + 1) % L0.length]), P(L0[(i + 2) % L0.length])) >= -1e-9);
    const fan = L => { const t = []; for (let i = 1; i + 1 < L.length; i++) t.push([L[0], L[i], L[i + 1]]); return t; };
    if (f.loops.length === 1 && convex) return fan(L0);
    // bridge each hole, rightmost first, to the nearest outer vertex to its right it can see
    let poly = L0.slice();
    const segHit = (a, b, c, d) => { const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d); return d1 * d2 < -1e-12 && d3 * d4 < -1e-12; };
    f.loops.slice(1).map(h => { let m = 0; h.forEach((e, k) => { if (P(e)[0] > P(h[m])[0]) m = k; }); return { h, m, x: P(h[m])[0] }; }).sort((a, b) => b.x - a.x).forEach(({ h, m }) => {
      const M = P(h[m]), all = [poly, ...f.loops.slice(1)];
      let best = -1, bd = Infinity;
      poly.forEach((e, k) => {
        const Q = P(e), d = Math.hypot(Q[0] - M[0], Q[1] - M[1]);
        if (d >= bd || Q[0] < M[0] - 1e-9) return;
        const blocked = all.some(L => L.some((a, i) => { const b = L[(i + 1) % L.length]; return a !== e && b !== e && a !== h[m] && b !== h[m] && segHit(M, Q, P(a), P(b)); }));
        if (!blocked) { best = k; bd = d; }
      });
      if (best < 0) return;
      const hole = h.slice(m).concat(h.slice(0, m + 1));
      poly = poly.slice(0, best + 1).concat(hole, poly.slice(best));
    });
    // ear clipping (the bridged polygon repeats the bridge's two ends)
    const out = [], idx = poly.slice();
    let guard = idx.length * idx.length + 10;
    while (idx.length > 3 && guard-- > 0) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length], A = P(a), Bp = P(b), Cp = P(c);
        if (cross(A, Bp, Cp) <= 1e-12) continue;
        const inside = idx.some(e => { if (e === a || e === b || e === c) return false; const Q = P(e); return cross(A, Bp, Q) > 1e-12 && cross(Bp, Cp, Q) > 1e-12 && cross(Cp, A, Q) > 1e-12; });
        if (inside) continue;
        out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) out.push(idx);
    return out.length ? out : fan(L0);
  }
  // a round wire swept along a polyline (the corners mitred): a solid of planar faces, for a bent lead.
  // path: local [x, y, z] points; the ring at each corner lies in the plane halfway between its two runs
  function wire(path, r, color, to) {
    const n = 10, T = [];
    for (let k = 0; k + 1 < path.length; k++) T.push(unit(sub(path[k + 1], path[k])));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const helper = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = unit(cross(T[0], helper)), w = cross(T[0], u);
    const add = (a, b, k) => a.map((c, i) => c + b[i] * k);
    // the first ring round the start, then each next ring where the run's lines meet the corner's plane
    let ring = Array.from({ length: n }, (_, j) => { const a = 2 * Math.PI * j / n; return add(add(path[0], u, r * Math.cos(a)), w, r * Math.sin(a)); });
    const rings = [ring];
    for (let k = 1; k < path.length; k++) {
      const t = T[k - 1], m = k < T.length ? unit(add(t, T[k], 1)) : t;
      ring = ring.map(p => add(p, t, dot(sub(path[k], p), m) / dot(t, m)));
      rings.push(ring);
    }
    const V = rings.flat().map(to), F = [], at = (k, j) => k * n + (j % n);
    F.push(face(V, [Array.from({ length: n }, (_, j) => at(0, j))], sub(to(path[0]), to(path[1]))));
    F.push(face(V, [Array.from({ length: n }, (_, j) => at(rings.length - 1, j))], sub(to(path[path.length - 1]), to(path[path.length - 2]))));
    for (let k = 0; k + 1 < rings.length; k++) {
      const mid = to(avg([path[k], path[k + 1]]));
      for (let j = 0; j < n; j++) { const q = [at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j)]; F.push(face(V, [q], sub(avg(q.map(i => V[i])), mid))); }
    }
    return { color, alpha: 1, verts: V, faces: F };
  }
  const cylZ = (x, y, r, z1, z2, color, to, ex) => cyl("z", x, y, r, z1, z2, color, to, ex);
  const cylX = (y, z, r, x1, x2, color, to, ex) => cyl("x", y, z, r, x1, x2, color, to, ex);
  const cylY = (x, z, r, y1, y2, color, to, ex) => cyl("y", x, z, r, y1, y2, color, to, ex);
  // a box's faces in prism order (bottom, top, then the sides from its first corner), by name; a solid's
  // `cover` lists the faces that lie against another body of the part (not open to the air): for a box
  // these names, for a round solid z1 / z2 (its end caps), side and holes
  const FACE_KEYS = ["z1", "z2", "y1", "x2", "y2", "x1"];
  /** a box round an inner box (a die in its moulding): the shell as up to six boxes that do not overlap it
      or each other; faces against the inner box or one another are covered, and so are the outer box's
      faces named in `against` (where it sits on a tab or the board) */
  function boxAround(o, i, color, to, ex, against) {
    const [X1, Y1, Z1, X2, Y2, Z2] = o, [x1, y1, z1, x2, y2, z2] = i, out = [];
    const add = b => {
      if (b[3] - b[0] < 0.02 || b[4] - b[1] < 0.02 || b[5] - b[2] < 0.02) return;
      const sol = box(b[0], b[1], b[3], b[4], b[2], b[5], color, to, ex), on = { x1: b[0] === X1, x2: b[3] === X2, y1: b[1] === Y1, y2: b[4] === Y2, z1: b[2] === Z1, z2: b[5] === Z2 };
      sol.cover = FACE_KEYS.filter(k => !on[k] || (against || []).includes(k));
      out.push(sol);
    };
    add([X1, Y1, Z1, X2, Y2, z1]); add([X1, Y1, z2, X2, Y2, Z2]);
    add([X1, Y1, z1, X2, y1, z2]); add([X1, y2, z1, X2, Y2, z2]);
    add([X1, y1, z1, x1, y2, z2]); add([x2, y1, z1, X2, y2, z2]);
    return out;
  }
  /** an upright tube (an electrolytic's can round its winding): outer radius r, bore ri, true shape for STEP */
  function tube(axis, u, v, r, ri, a1, a2, color, to, ex) {
    const n = sides(r), s = holedPrism(axis, circle(r, n).map(([a, b]) => [u + a, v + b]), [circle(ri, n).map(([a, b]) => [u + a, v + b])], a1, a2, color, to);
    Object.assign(s, ex || {});
    const P = (p, q, w) => (axis === "z" ? [p, q, w] : axis === "x" ? [w, p, q] : [p, w, q]);
    const c1 = to(P(u, v, a1)), c2 = to(P(u, v, a2)), A = unit(sub(c2, c1));
    s.round = { o: c1, a: A, x: unit(sub(to(P(u + r, v, a1)), c1)), h: Math.hypot(...sub(c2, c1)), outer: [{ c: [0, 0], r, p: [r, 0] }], holes: [{ c: [0, 0], r: ri }] };
    const radial = p => { const d = sub(p, c1), k = dot(d, A); return unit(sub(d, A.map(c => c * k))); };
    s.faces.forEach((f, i) => { if (i > 1) f.vn = f.loops[0].map(k => radial(s.verts[k]).map(c => (i < 2 + n ? c : -c))); });
    return s;
  }
  const tubeZ = (u, v, r, ri, a1, a2, color, to, ex) => tube("z", u, v, r, ri, a1, a2, color, to, ex);
  /** a box round boxes stacked up z inside it (a lead-frame paddle, the die on it): the shell as boxes in
      bands, none overlapping the inner ones or each other; faces inside covered as in boxAround */
  function boxStack(o, ins, color, to, ex, against) {
    const [X1, Y1, Z1, X2, Y2, Z2] = o, out = [];
    const add = b => {
      if (b[3] - b[0] < 0.02 || b[4] - b[1] < 0.02 || b[5] - b[2] < 0.02) return;
      const sol = box(b[0], b[1], b[3], b[4], b[2], b[5], color, to, ex), on = { x1: b[0] === X1, x2: b[3] === X2, y1: b[1] === Y1, y2: b[4] === Y2, z1: b[2] === Z1, z2: b[5] === Z2 };
      sol.cover = FACE_KEYS.filter(k => !on[k] || (against || []).includes(k));
      out.push(sol);
    };
    // a layer is one box, or several of the same height (a paddle and the lead-frame finger off it): the
    // shell round them cut on the grid of their edges, cells merged along x
    const layer = L => (Array.isArray(L[0]) ? L : [L]), z1Of = L => layer(L)[0][2];
    add([X1, Y1, Z1, X2, Y2, z1Of(ins[0])]);
    ins.forEach((L, k) => {
      const bs = layer(L), z1 = bs[0][2], z2 = bs[0][5];
      if (bs.length === 1) { const [x1, y1, , x2, y2] = bs[0]; add([X1, Y1, z1, X2, y1, z2]); add([X1, y2, z1, X2, Y2, z2]); add([X1, y1, z1, x1, y2, z2]); add([x2, y1, z1, X2, y2, z2]); }
      else {
        const cut = (i, lo, hi) => [...new Set([lo, hi, ...bs.flatMap(b => [b[i], b[i + 3]]).map(v => Math.min(hi, Math.max(lo, v)))])].sort((a, b) => a - b);
        const xs = cut(0, X1, X2), ys = cut(1, Y1, Y2), inside = (x, y) => bs.some(b => x > b[0] && x < b[3] && y > b[1] && y < b[4]);
        for (let j = 0; j + 1 < ys.length; j++) {
          let start = null;
          for (let i = 0; i <= xs.length - 1; i++) {
            const free = i + 1 < xs.length && !inside((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
            if (free && start === null) start = xs[i];
            if (!free && start !== null) { add([start, ys[j], z1, xs[i], ys[j + 1], z2]); start = null; }
          }
        }
      }
      add([X1, Y1, z2, X2, Y2, k + 1 < ins.length ? z1Of(ins[k + 1]) : Z2]);
    });
    return out;
  }
  /** a moulded package with a copper paddle and the die on it inside: [paddle, die] boxes stacked up z */
  // finger: [x1, y1, x2, y2] of the lead-frame strip from the paddle out to the moulding's side, where the
  // frame's own lead leaves the body (the die's heat reaches the board down copper, as in the real part)
  function moulded(o, pw, pl, pz, dw, to, against, finger) {
    const cx = (o[0] + o[3]) / 2, cy = (o[1] + o[4]) / 2, pad = [cx - pw / 2, cy - pl / 2, pz, cx + pw / 2, cy + pl / 2, pz + 0.15], die = [cx - dw / 2, cy - dw / 2, pz + 0.15, cx + dw / 2, cy + dw / 2, pz + 0.15 + DIE_T];
    const fb = finger ? [finger[0], finger[1], pz, finger[2], finger[3], pz + 0.15] : null, FR = { mat: "frame", main: true, inner: true };
    return [...boxStack(o, [fb ? [pad, fb] : pad, die], C.black, to, null, against), box(pad[0], pad[1], pad[3], pad[4], pad[2], pad[5], C.metal, to, FR),
      ...(fb ? [box(fb[0], fb[1], fb[3], fb[4], fb[2], fb[5], C.metal, to, FR)] : []), box(die[0], die[1], die[3], die[4], die[2], die[5], C.die, to, DIE)];
  }
  /** a metal can (TO-18, TO-5…): its header, the die on it, the gas sealed round it, the can's wall and top
      (the gas is a body, so nothing takes the inside of the can for a surface open to the air) */
  function canBody(r, rh, z0, zh, z1, mat, to, dw, g) {
    const t = Math.min(0.3, r * 0.1), ri = r - t, n = sides(ri), GAS = { mat: "gas", inner: true };
    // the die sits on its attach layer, as thick as makes the junction to case the part's datasheet one (FR-TBRD-003):
    // a small die on a steel header alone conducts better than the rating says
    const ta = attachT(g, dw, MATERIALS[mat] && MATERIALS[mat].k), zd = zh + ta;
    const ring = holedPrism("z", circle(ri, n), [rect(-dw / 2, -dw / 2, dw / 2, dw / 2)], zh, zd + DIE_T, C.glass, to); Object.assign(ring, GAS, { alpha: 0 });
    const out = [cylZ(0, 0, rh, z0, zh, C.metal, to, { mat, main: true, cover: ["z2"] }), tubeZ(0, 0, r, ri, zh, z1 - t, C.metal, to, { mat, cover: ["holes"] }), cylZ(0, 0, r, z1 - t, z1, C.metal, to, { mat, cover: ["z1"] }),
      box(-dw / 2, -dw / 2, dw / 2, dw / 2, zd, zd + DIE_T, C.die, to, DIE), ring, cylZ(0, 0, ri, zd + DIE_T, z1 - t, C.glass, to, { ...GAS, alpha: 0 })];
    if (ta > 0) out.push(box(-dw / 2, -dw / 2, dw / 2, dw / 2, zh, zd, C.die, to, ATTACH));
    return out;
  }
  /** the die attach layer's thickness (mm) under a die of side a on a header of conductivity k: what the datasheet's
      junction to case asks for beyond the die and the spreading into the header (0 with no rating, at most 0.5) */
  function attachT(g, a, k) {
    const T = root.BoardThermal, j = g && T && T.junction ? T.junction(g) : null;
    if (!j || !(j.rjc > 0)) return 0;
    const more = j.rjc - dieR(a, k);
    if (!(more > 0)) return 0;
    return Math.min(0.5, Math.max(0.005, more * MATERIALS.attach.k * a * a * 1e-6 * 1e3));
  }
  // the inner bodies where a part makes its heat: a die on its tab, a wound electrolytic core
  const DIE = { mat: "silicon", inner: true, heat: true }, ATTACH = { mat: "attach", inner: true }, DIE_T = 0.25, CORE = { mat: "ecore", inner: true, heat: true };
  /** junction to case (°C/W) of a square die of side a (mm) soldered on a copper tab: through the silicon,
      25 µm of solder (50 W/m·K) and the spreading into the tab (a disc of the die's area on a thick plate) */
  function dieR(a, k) {
    const A = a * a * 1e-6, re = a / Math.sqrt(Math.PI) * 1e-3;
    return DIE_T * 1e-3 / (MATERIALS.silicon.k * A) + 25e-6 / (50 * A) + 1 / (4 * (k || MATERIALS.tab.k) * re);
  }
  /** the die's side (mm): sized so its junction to case is the part's datasheet one (the thermal map's Rjc), within
      what fits on the tab; with no rating known, the case's usual die */
  function dieSide(g, usual, most) {
    const T = root.BoardThermal, j = T && T.junction ? T.junction(g) : null;
    if (!j || !(j.rjc > 0)) return Math.min(usual, most);
    let lo = 0.4, hi = most;
    if (dieR(hi) >= j.rjc) return hi;
    if (dieR(lo) <= j.rjc) return lo;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (dieR(m) > j.rjc) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // an electrolytic: the can (sleeved, or bare for an SMD part) round its winding, the rubber bung under it
  function ecapBody(r, z0, z1, col, mat, to) {
    const t = Math.min(0.4, r * 0.1), ri = r - t, zb = Math.min(z0 + 1, (z0 + z1) / 2);
    return [tubeZ(0, 0, r, ri, z0, z1, col, to, { mat, cover: ["holes"], main: true }), cylZ(0, 0, ri, z0, zb, C.bung, to, { mat: "rubber", inner: true }), cylZ(0, 0, ri, zb, z1, C.ecore, to, CORE)];
  }

  // ---------------------------------------------------------------------------
  // A part's body, from its footprint (typical sizes: a model of the part, not its datasheet)
  // ---------------------------------------------------------------------------
  const RADIAL_H = { 5: 11, 6.3: 11, 8: 12, 10: 16, 12.5: 20, 16: 25, 18: 31, 22: 35, 25: 40, 30: 45, 35: 50 };
  const SNAPIN_H = { 20: 25, 22: 30, 25: 35, 30: 40, 35: 50, 40: 50 };
  // the valve on its socket: diameter and seated height
  const TUBE = { B9A: [22.2, 49], B7G: [19, 44], B9D: [30, 78], OCTAL: [33, 95], UX4: [52, 130], UX6: [30, 92] };
  const tubeOf = g => { const L = root.CadLib, p = g.members && g.members[0] && g.members[0].params; return L && p && p.tube ? L.tubeByName(p.tube) : null; };
  // An Amass XT connector, from its drawing: the yellow housing in its chamfered profile (− end), a
  // male's shroud round its gold pins, a female's insert with a gold socket in each hole, the solder
  // legs (a right-angle one's bent down behind it), the mounting tabs or pegs, + and − moulded on top.
  // Right-angle (PW) ones lie with the mouth at +y; upright ones open upwards.
  function xtBody(fp, pads, out, to, t, lead) {
    const X = fp.xt, H = X.h, M = X.mate || { pin: 2, wall: 0.8, dep: 5, cf: 1 }, male = X.male;
    const minus = pads.find(p => p.name === "-"), plus = pads.find(p => p.name === "+"), contacts = [minus, plus], mSide = Math.sign(minus.x - plus.x) || -1;
    const rPin = M.pin / 2, rSock = M.pin * 0.72, gap = 0.2;
    // the profile: a rectangle u1..u2 × v1..v2 with the − end's two corners chamfered (c)
    const prof = (u1, v1, u2, v2, c) => {
      c = Math.max(0.3, Math.min(c, (v2 - v1) / 3, (u2 - u1) / 4));
      return mSide < 0 ? [[u1 + c, v1], [u2, v1], [u2, v2], [u1 + c, v2], [u1, v2 - c], [u1, v1 + c]] : [[u1, v1], [u2 - c, v1], [u2, v1 + c], [u2, v2 - c], [u2 - c, v2], [u1, v2]];
    };
    const ring = (cx, cy, r) => circle(r, sides(r)).map(([a, b]) => [cx + a, cy + b]);
    const metal = C.gold;
    if (!X.up) {
      const rear = X.body[0], frontR = X.body[X.body.length - 1], back = rear[1], front = frontR[3], D = Math.min(M.dep, (front - back) * 0.6), zc = H / 2;
      const [x1, , x2] = rear, full = prof(x1, 0, x2, H, M.cf);
      if (male) {
        out.push(prism("y", full, back, front - D, C.xt, to));
        const s = M.wall;
        out.push(holedPrism("y", full, [prof(x1 + s, s, x2 - s, H - s, M.cf - s * 0.4)], front - D, front, C.xt, to));
        contacts.forEach(p => { out.push(cylY(p.x, zc, rPin, front - D, front - 1.4, metal, to), cylY(p.x, zc, rPin * 0.8, front - 1.4, front - 0.8, metal, to)); });
      } else {
        // the insert: narrower than the rear by the male's wall, as the drawing's step shows
        const s = X.body.length > 1 ? Math.max(0.3, x2 - frontR[2]) : M.wall + gap, ins = prof(x1 + s, s, x2 - s, H - s, M.cf - s * 0.4);
        out.push(prism("y", full, back, front - D, C.xt, to));
        out.push(holedPrism("y", ins, contacts.map(p => ring(p.x, zc, rSock)), front - D, front, C.xt, to));
        contacts.forEach(p => out.push(holedPrism("y", ring(p.x, zc, rSock - 0.02), [ring(p.x, zc, rPin + 0.05)], front - D, front - 0.5, metal, to), cylY(p.x, zc, rSock, front - D - 0.01, front - D + 0.3, C.black, to)));
      }
      // + and − moulded on the top, over their contacts
      contacts.forEach(p => {
        const y = front - Math.min(2.5, D * 0.4), a = Math.min(1.4, rSock * 0.9), w = 0.35;
        out.push(box(p.x - a / 2, y - w / 2, p.x + a / 2, y + w / 2, H, H + 0.15, C.xt, to));
        if (p === plus) out.push(box(p.x - w / 2, y - a / 2, p.x + w / 2, y + a / 2, H, H + 0.15, C.xt, to));
      });
      // the solder legs: out of the back and bent down (XT30), or straight down under the housing
      contacts.forEach(p => {
        const r = Math.min(p.drill * 0.38, rPin * 0.8);
        if (p.y < back - 0.2) out.push(wire([[p.x, back + 1, zc], [p.x, p.y + Math.min(1.2, zc), zc], [p.x, p.y, zc - Math.min(1.2, zc)], [p.x, p.y, -1.2 - t]], r, metal, to));
        else out.push(cylZ(p.x, p.y, r, -1.2 - t, zc, metal, to));
      });
      // mounting: XT30's plastic ears with metal pegs, the bigger ones' tin-plated tabs
      pads.filter(p => p.name === "MP").forEach(p => {
        if (p.drill <= 1.2) {
          // the ear reaches into the housing's side, its peg's hole well inside it
          const e1 = p.x < 0 ? p.x - 1.25 : Math.min(x2 - 0.5, p.x - 1.25), e2 = p.x < 0 ? Math.max(x1 + 0.5, p.x + 1.25) : p.x + 1.25;
          out.push(holedPrism("z", rect(e1, p.y - 1.3, e2, p.y + 1.3), [ring(p.x, p.y, p.drill / 2 + 0.05)], 0, 1.4, C.xt, to));
          out.push(cylZ(p.x, p.y, p.drill / 2 - 0.05, -1.2 - t, 2.4, C.metal, to));
        } else {
          const w = Math.min(p.drill * 0.35, 0.8), l = p.drill * 0.9;
          out.push(box(p.x - w / 2, p.y - l / 2, p.x + w / 2, p.y + l / 2, -1.2 - t, H * 0.55, C.metal, to));
        }
      });
    } else {
      // upright: the housing stands on the board, the mouth on top
      const [x1, y1, x2, y2] = X.body[0], D = Math.min(M.dep, H * 0.55), full = prof(x1, y1, x2, y2, X.ch || M.cf);
      out.push(prism("z", full, 0.2, H - D, C.xt, to));
      if (male) {
        out.push(holedPrism("z", full, [prof(x1 + M.wall, y1 + M.wall, x2 - M.wall, y2 - M.wall, (X.ch || M.cf) - M.wall * 0.4)], H - D, H, C.xt, to));
        contacts.forEach(p => out.push(cylZ(p.x, p.y, rPin, H - D, H - 1.4, metal, to), cylZ(p.x, p.y, rPin * 0.8, H - 1.4, H - 0.8, metal, to)));
      } else {
        const s = M.wall + gap, ins = prof(x1 + s, y1 + s, x2 - s, y2 - s, (X.ch || M.cf) - s * 0.4), rs = Math.min(rSock, (y2 - y1) / 2 - s - 0.15);
        out.push(holedPrism("z", ins, contacts.map(p => ring(p.x, p.y, rs)), H - D, H, C.xt, to));
        contacts.forEach(p => out.push(holedPrism("z", ring(p.x, p.y, rs - 0.02), [ring(p.x, p.y, Math.min(rPin + 0.05, rs - 0.3))], H - D, H - 0.5, metal, to), cylZ(p.x, p.y, rs, H - D - 0.01, H - D + 0.3, C.black, to)));
      }
      // the solder cups or pins into their holes
      contacts.forEach(p => out.push(cylZ(p.x, p.y, Math.min(p.drill * 0.42, rPin), -1.2 - t, 0.2, metal, to)));
    }
  }
  // A Molex header (board-core.js molexFp): the natural or black nylon housing at its height, tinned square pins.
  // Vertical: the floor with a four-wall shroud round the pins (Mini-Fit, Micro-Fit, PicoBlade, SL) or the KK's
  // single friction-lock wall at the back (+y), the latch's ramp; right-angle: the solid rear and the open mouth at
  // the front (+y), the pins bent down behind or under it (a dual row's second row the higher one in the mouth), the
  // KK 254's upright plate with its floor under the pins, or the KK 396's wafer with its wall over them as a roof
  // and the pins reaching past it. Locating pegs into their holes.
  function molexBody(fp, pads, out, to, t) {
    const X = fp.molex, [bx1, by1, bx2, by2] = X.body, H = X.h, col = X.black ? C.black : C.nylon, p1 = padOne(pads), p2 = padTwo(pads);
    const s = Math.min(1.14, Math.max(0.4, X.p * 0.25)), q = s / 2, foot = -1.2 - t;
    const inset = (w) => rect(bx1 + w, by1 + w, bx2 - w, by2 - w);
    // pin 1's red dot on the outside of the housing's end next to it, near the top (the part's height stays the drawing's)
    const endDot = () => {
      const left = p1.x - bx1 < bx2 - p1.x, x = left ? bx1 - 0.04 : bx2, y = Math.min(Math.max(p1.y, by1 + 0.5), by2 - 0.5), zt = Math.max(0.9, H - 0.4);
      return box(x, y - 0.45, x + 0.04, y + 0.45, zt - 0.9, zt, C.pin1, to);
    };
    if (!X.ra) {
      out.push(box(bx1, by1, bx2, by2, 0, X.base, col, to));
      (X.ears || []).forEach(e => out.push(box(e[0], e[1], e[2], e[3], 0, X.base, col, to)));   // Mega-Fit's peg ears
      if (X.wall === 4) {
        const w = Math.min(0.8, (by2 - by1) / 6, (bx2 - bx1) / 6);
        out.push(holedPrism("z", rect(bx1, by1, bx2, by2), [inset(w)], X.base, H, col, to));
      } else out.push(box(bx1, by2 - 0.9, bx2, by2, X.base, H, col, to)); // the KK's friction-lock wall, at the rear (+y)
      if (X.latch) { const [lx1, ly1, lx2, ly2] = X.latch; out.push(box(lx1, ly1, lx2, ly2, H * 0.35, H * 0.8, C.latch, to)); }
      pads.forEach(p => out.push(box(p.x - q, p.y - q, p.x + q, p.y + q, foot, X.pinTop, pinCol(p, p1, p2, C.metal), to)));
      out.push(endDot());
    } else {
      const D = X.mouth || (by2 - by1) * 0.6, front = by2;
      if (X.wall === 4) {
        const w = Math.min(0.8, H / 6, (bx2 - bx1) / 6);
        out.push(box(bx1, by1, bx2, front - D, 0, H, col, to));
        out.push(holedPrism("y", rect(bx1, 0, bx2, H), [rect(bx1 + w, w, bx2 - w, H - w)], front - D, front, col, to));
      } else if (X.roof) {
        // the KK 396: the wafer the pins go through, the friction-lock wall over them as a roof to the front
        out.push(box(bx1, by1, bx2, by1 + X.roof, 0, H, col, to), box(bx1, by1 + X.roof, bx2, front, H - Math.min(1.2, H / 6), H, col, to));
      } else {
        // the KK 254: an upright plate round the pins' bend, a floor (the friction-lock wall) under them to the front
        const plate = X.plate !== undefined ? X.plate - by1 : by1 < 0 ? Math.min(-2 * by1, (by2 - by1) / 2) : 3;
        out.push(box(bx1, by1, bx2, by1 + plate, 0, H, col, to), box(bx1, by1 + plate, bx2, front, 0, Math.min(1, H / 5), col, to));
      }
      // the rows: one at mid-height, two a pitch apart (the row further back the higher)
      const ys = [...new Set(pads.map(p => p.y))].sort((a, b) => b - a);
      pads.forEach(p => {
        const zc = X.pinZ || H / 2, r = ys.indexOf(p.y), z = ys.length > 1 ? zc + (r - (ys.length - 1) / 2) * X.p : zc, tip = X.tip !== undefined ? X.tip : front - 0.8;
        const pc = pinCol(p, p1, p2, C.metal);
        out.push(box(p.x - q, p.y - q, p.x + q, p.y + q, foot, z + q, pc, to), box(p.x - q, Math.min(p.y, tip), p.x + q, Math.max(p.y, tip), z - q, z + q, pc, to));
      });
      out.push(endDot());
    }
    (fp.holes || []).forEach(h => out.push(cylZ(h.x, h.y, h.d / 2 - 0.1, foot, 0.2, col, to)));
  }
  // ---------------------------------------------------------------------------
  // A footprint's own 3D body (fp.body3d, set in the footprint editor for a drawn or imported footprint):
  //   { shape: box | cylx (a cylinder lying along x: axial) | cylz (standing: a radial can) |
  //     outline (the silkscreen's closed outline raised) | pkg (a built-in package's body) | none,
  //     l (along x), w (across), h (tall), d (a cylinder's diameter), pkg (a built-in footprint's name),
  //     z (raised above the board), x, y (moved), rot (turned, degrees anticlockwise seen from the top),
  //     color (a name of BODY_COLORS; none: the shape's own) }
  // ---------------------------------------------------------------------------
  const BODY_PACKAGES = [["TO-92", "TO-92-EBC"], ["TO-18 (metal can)", "TO-18-EBC"], ["TO-126", "TO-126-ECB"], ["TO-220", "TO-220-GDS"], ["TO-247", "TO-247-GDS"], ["TO-3P", "TO-3P-GDS"], ["TO-264", "TO-264-GDS"],
    ["DIP-4", "DIP-4"], ["DIP-6", "DIP-6"], ["DIP-8", "DIP-8"], ["DIP-14", "DIP-14"], ["DIP-16", "DIP-16"], ["SOIC-8", "SOIC-8"], ["SOIC-14", "SOIC-14"], ["SOIC-16", "SOIC-16"],
    ["SOT-23", "SOT-23-BEC"], ["SOT-89", "SOT-89-BCE"], ["SOT-223", "SOT-223-BCE"], ["DPAK", "DPAK-GDS"], ["D²PAK", "D2PAK-GDS"], ["0603 chip", "CHIP-0603"], ["0805 chip", "CHIP-0805"], ["1206 chip", "CHIP-1206"], ["2512 chip", "CHIP-2512"],
    ["SMA diode", "SMA"], ["SMB diode", "SMB"], ["SMC diode", "SMC"], ["LED 3 mm", "LED-3MM"], ["LED 5 mm", "LED-5MM"],
    ["Resistor, 10.16 mm", "AXIAL-10.16"], ["Resistor, 15.24 mm", "AXIAL-15.24"], ["Diode DO-41", "DIODE-10.16"], ["Diode DO-201AD", "DO-201AD"], ["Diode R-6", "R-6"], ["Film box, 7.5 mm", "BOX-7.5"], ["Film box, 15 mm", "BOX-15"], ["Ceramic disc", "DISC-5.08"],
    ["Can Ø 6.3 mm", "RADIAL-D6.3-P2.5"], ["Can Ø 10 mm", "RADIAL-D10-P5"], ["Can Ø 16 mm", "RADIAL-D16-P7.5"], ["Snap-in Ø 30 mm", "SNAPIN-D30"],
    ["Bridge GBU", "BRIDGE-GBU"], ["Bridge KBU", "BRIDGE-KBU"], ["Bridge round (WOB)", "BRIDGE-WOB"], ["Relay G5LE", "RELAY-G5LE-1"], ["Trimmer 3296W", "TRIM-3296W"], ["Header 1×4", "HEADER-1x4"]];
  const BODY_COLORS = { black: ["Black", C.black], grey: ["Grey", C.generic], blue: ["Light blue (resistor)", C.resistor], red: ["Red (film)", C.film], tan: ["Tan (ceramic)", C.chipCap], navy: ["Dark blue (can)", C.ecap],
    metal: ["Metal", C.metal], green: ["Green", C.terminal], nylon: ["Natural (nylon)", C.nylon], yellow: ["Yellow", C.xt], white: ["White", C.ceramic], brown: ["Brown", C.sockBrown] };
  const BODY_SHAPES = ["box", "cylx", "cylz", "outline", "pkg", "conn", "none"];
  // a connector's body (shape "conn"): header (pins over a plastic base), socket, housing (walls round
  // standing pins, open on top), rhousing (right-angle: a block open on one side), terminal (screw
  // block), shell (a metal or plastic shell with its mouth on one side: USB, RJ45, D-sub, jacks), rheader
  const CONN_KINDS = [["header", "Pin header"], ["rheader", "Pin header, right-angle"], ["socket", "Pin socket"], ["housing", "Wire-to-board header (open top)"], ["rhousing", "Wire-to-board header, right-angle"],
    ["terminal", "Screw terminal block"], ["shell", "Shell with a mouth (USB, RJ45, D-sub)"], ["round", "Round mouth (barrel, audio jack)"]];
  const CONN_SIDES = ["top", "+x", "-x", "+y", "-y"];
  const num0 = (v, d) => (isFinite(+v) && v !== "" && v !== null ? +v : d);
  // the silkscreen lines joined into closed outlines; the largest one (footprint coordinates), else null
  function outlineLoop(fp) {
    const key = (x, y) => Math.round(x * 100) + "," + Math.round(y * 100), segs = (fp.silk || []).filter(g => g.t === "line"), ends = new Map(), used = new Set();
    segs.forEach((s, i) => [key(s.x1, s.y1), key(s.x2, s.y2)].forEach(k => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); }));
    let best = null, bestA = 0;
    segs.forEach((s0, i0) => {
      if (used.has(i0)) return;
      const pts = [[s0.x1, s0.y1]], start = key(s0.x1, s0.y1);
      let at = [s0.x2, s0.y2], i = i0; used.add(i0);
      for (let n = 0; n < 400; n++) {
        if (key(...at) === start) {
          const a = Math.abs(pts.reduce((sum, p, k) => { const q = pts[(k + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
          if (pts.length >= 3 && a > bestA) { bestA = a; best = pts.slice(); }
          return;
        }
        pts.push(at);
        const nx = (ends.get(key(...at)) || []).find(j => j !== i && !used.has(j));
        if (nx === undefined) return;
        used.add(nx); i = nx; const s = segs[nx];
        at = key(s.x1, s.y1) === key(...at) ? [s.x2, s.y2] : [s.x1, s.y1];
      }
    });
    if (best) return best;
    const c = (fp.silk || []).filter(g => g.t === "circle").sort((a, b) => b.r - a.r)[0];
    return c ? circle(c.r, sides(c.r)).map(([a, b]) => [c.x + a, c.y + b]) : null;
  }
  // the body's place seen from the top: the silkscreen's extent, else the outline box less its margin
  function fpBounds(fp) {
    const S = fp.silk || [];
    if (S.length) {
      const o = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }, add = (x, y) => { o.x1 = Math.min(o.x1, x); o.y1 = Math.min(o.y1, y); o.x2 = Math.max(o.x2, x); o.y2 = Math.max(o.y2, y); };
      S.forEach(g => { if (g.t === "line") { add(g.x1, g.y1); add(g.x2, g.y2); } else if (g.t === "circle") { add(g.x - g.r, g.y - g.r); add(g.x + g.r, g.y + g.r); } });
      if (o.x2 - o.x1 > 0.5 && o.y2 - o.y1 > 0.5) return o;
    }
    const b = fp.box || [-1, -1, 1, 1]; return { x1: b[0] + 0.25, y1: b[1] + 0.25, x2: b[2] - 0.25, y2: b[3] - 0.25 };
  }
  // ---- bodies from a KiCad footprint's name ----
  // the app's own footprints with a detailed body, by KiCad's name: drawn as that package where their pads
  // fall on the footprint's (turned and moved to fit)
  const APP_PKG = [
    [/^PinHeader_1x(\d+)_P2\.54mm_Vertical$/, m => `HEADER-1x${+m[1]}`], [/^TerminalBlock.*?_1x(\d+)_P5\.08mm/, m => `TERM-5.08-${+m[1]}`],
    [/^CP_Radial_D([\d.]+)mm_P([\d.]+)mm/, m => `RADIAL-D${+m[1]}-P${+m[2]}`], [/^LED_D([35])\.0mm(?:_|$)/, m => `LED-${m[1]}MM`], [/^Crystal_HC49-(?:U|4H)_Vertical/, () => "XTAL-HC49S"],
    [/^SW_PUSH_6mm(?:_|$)/, () => "SW-PUSH-6MM"], [/Omron[-_]G5LE-1/, () => "RELAY-G5LE-1"], [/Omron[-_]G5V-2/, () => "RELAY-G5V-2"], [/Omron[-_]G6K-2P/, () => "RELAY-G6K-2"],
    [/^TO-220-3_Vertical$/, () => "TO-220-GDS"], [/^TO-247-3_Vertical$/, () => "TO-247-GDS"], [/^TO-126-3_Vertical$/, () => "TO-126-ECB"], [/^TO-92(?:_Inline)?$/, () => "TO-92-EBC"],
    [/^TO-18-3$/, () => "TO-18-EBC"], [/^SOT-23(?:-3)?$/, () => "SOT-23-BEC"], [/^SOT-89-3/, () => "SOT-89-BCE"], [/^SOT-223-3_TabPin2$/, () => "SOT-223-BCE"],
    [/^TO-252-2/, () => "DPAK-GDS"], [/^TO-263-2/, () => "D2PAK-GDS"], [/^D_(SMA|SMB|SMC)(?:_|$)/, m => m[1]], [/^[RC]_(0603|0805|1206|2512)_/, m => `CHIP-${m[1]}`],
    [/^R_Axial_.+_P([\d.]+)mm_Horizontal$/, m => `AXIAL-${+m[1]}`], [/^D_DO-41_SOD81_P([\d.]+)mm_Horizontal$/, m => `DIODE-${+m[1]}`], [/^Fuseholder_Cylinder-5x20mm/, () => "FUSE-5X20"]
  ];
  function appPackage(fp, n) {
    const BC = root.BoardCore, hit = BC && APP_PKG.find(([re]) => re.test(n)); if (!hit) return null;
    const P = BC.footprint(hit[1](hit[0].exec(n))), pads = fp.pads || [];
    if (!P || P.pads.length !== pads.length || !pads.length) return null;
    const mean = L => [L.reduce((a, q) => a + q.x, 0) / L.length, L.reduce((a, q) => a + q.y, 0) / L.length], [fx, fy] = mean(pads), r2 = v => Math.round(v * 100) / 100;
    for (const rot of [0, 90, 180, 270]) {
      const a = rot * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
      const T = P.pads.map(q => ({ x: q.x * c + q.y * s, y: -q.x * s + q.y * c })), [tx, ty] = mean(T), ox = fx - tx, oy = fy - ty;
      if (T.every(q => pads.some(p => Math.hypot(p.x - q.x - ox, p.y - q.y - oy) < 0.3))) return { shape: "pkg", pkg: P.name, x: r2(ox), y: r2(oy), z: 0, rot };
    }
    return null;
  }
  // connector families: [name, kind, height (mm above the board; a function of the pitch for headers), colour]
  // heights are typical (JST XH 9.8 mm as JST lists it; pin headers 2.5 + 6 mm); a height in the name (_H7.5mm) wins
  const CONN = [
    [/^PinHeader_\d+x\d+_P([\d.]+)mm_Vertical/, "header", P => P * 3.35, "black"], [/^PinHeader_\d+x\d+_P([\d.]+)mm_Horizontal/, "rheader", P => P, "black"],
    [/^PinSocket_\d+x\d+_P([\d.]+)mm_Vertical/, "socket", P => P * 3.35, "black"], [/^(?:IDC-Header|Box_?Header|\w*Shrouded).*_Vertical/, "housing", () => 9, "black"],
    [/^JST_PH_.*_Vertical/, "housing", () => 6, "nylon"], [/^JST_XH_.*_Vertical/, "housing", () => 9.8, "nylon"], [/^JST_.*_Vertical/, "housing", null, "nylon"],
    [/^Molex_(?:Micro-Fit|Mini-Fit|Nano-Fit|Micro-Lock).*_Vertical/, "housing", null, "black"], [/^(?:Molex|TE|Hirose|Wuerth|Amphenol|AMASS)_.*_(?:Vertical|Top)/, "housing", null, "nylon"],
    [/^(?:JST|Molex|TE|Hirose|Wuerth|Amphenol)_.*_Horizontal/, "rhousing", null, "nylon"],
    [/^TerminalBlock.*?_P(5\.0|5\.08|7\.5|7\.62|10\.0|10\.16|9\.52)mm/, "terminal", () => 10, "green"], [/^TerminalBlock.*?_P(3\.5|3\.81|3\.50)mm/, "terminal", () => 8.5, "green"], [/^TerminalBlock/, "terminal", () => 7.5, "green"],
    [/^USB_A.*_Vertical/, "shell", () => 14, "metal"], [/^USB_A/, "shell", () => 7, "metal"], [/^USB_B_(?:Mini|Micro)/, "shell", () => 3.5, "metal"], [/^USB_Mini/, "shell", () => 4, "metal"], [/^USB_Micro/, "shell", () => 2.7, "metal"],
    [/^USB_B/, "shell", () => 11, "metal"], [/^USB_C/, "shell", () => 3.3, "metal"], [/^RJ45/, "shell", () => 13.5, "metal"], [/^RJ(?:9|10|11|12|14|25)/, "shell", () => 11.5, "black"],
    [/^(?:DSUB|DSub|D-Sub)/, "shell", () => 12.5, "metal"], [/^HDMI/, "shell", () => 6.5, "metal"], [/^BarrelJack/, "round", () => 11, "black"], [/^Jack_3\.5mm/, "round", () => 5.5, "black"],
    [/^Jack_6\.35mm/, "round", () => 12, "black"], [/^(?:Jack_XLR|XLR)/, "round", () => 20, "black"]
  ];
  // surface-mount IC packages by KiCad's name: the body's height, mm (typical of the JEDEC outlines)
  // [name, height, gull-wing leads]
  const IC_H = [[/^(?:LQFP|QFP)-/, 1.6, 1], [/^TQFP-/, 1.2, 1], [/^(?:VQFN|WQFN|UQFN|QFN|DFN|WDFN|VDFN|UDFN|TDFN|SON|VSON|WSON|X2SON)-/, 0.9, 0], [/^(?:HSOP|PowerSO|SOIC-\d+W)/, 2.5, 1], [/^(?:SOIC|SO)-\d/, 1.75, 1],
    [/^(?:SSOP|QSOP)-/, 1.75, 1], [/^(?:TSSOP|HTSSOP|MSOP|VSSOP|HVSSOP|TSOP)-/, 1.1, 1], [/^(?:SOT-23-[568]|TSOT-23|SC-70|SOT-363|SOT-353|SOT-563|SOT-666)/, 1.1, 1], [/^(?:PowerPAK|PQFN|LFPAK|TDSON|PG-TDSON)/, 1.0, 0],
    [/^(?:BGA|LFBGA|TFBGA|FBGA|UFBGA|WLCSP|CSP)-/, 1.2, 0], [/^(?:PLCC)-/, 3.5, 0]];
  function connBody(fp, n, bb, smd) {
    const hit = CONN.find(([re]) => re.test(n)); if (!hit) return null;
    const [re, kind, hf, color] = hit, m = re.exec(n), P = m && m[1] ? +m[1] : 2.54, r2 = v => Math.round(v * 100) / 100, pads = fp.pads || [];
    const named = /_H(\d+(?:\.\d+)?)mm/i.exec(n), l = bb.x2 - bb.x1, w = bb.y2 - bb.y1;
    let h = named ? +named[1] : hf ? hf(P) : Math.min(12, Math.max(smd ? 2 : 4, Math.min(l, w) * 0.9));
    // the mouth: on top for what stands up, else the side of the body farthest from its pins
    let open = "top";
    if (kind === "rheader" || kind === "rhousing" || kind === "terminal" || ((kind === "shell" || kind === "round") && !/Vertical/.test(n))) {
      const tht = pads.filter(p => !p.smd), use = tht.length ? tht : pads, cx = use.reduce((a, p) => a + p.x, 0) / use.length, cy = use.reduce((a, p) => a + p.y, 0) / use.length;
      const d = { "+x": bb.x2 - cx, "-x": cx - bb.x1, "+y": bb.y2 - cy, "-y": cy - bb.y1 };
      open = Object.keys(d).reduce((a, k) => (d[k] > d[a] ? k : a), "+x");
      if (kind === "terminal") open = Math.abs(d["+y"] - d["-y"]) >= Math.abs(d["+x"] - d["-x"]) ? (d["+y"] > d["-y"] ? "-y" : "+y") : (d["+x"] > d["-x"] ? "-x" : "+x");
    }
    if (kind === "rheader") {
      // KiCad's outline runs out along the pins: the plastic is the strip next to the pins' row
      const tht = pads.filter(p => !p.smd), ax = open[1], sg = open[0] === "+" ? 1 : -1, row = ax === "x" ? (sg > 0 ? Math.max(...tht.map(p => p.x)) : Math.min(...tht.map(p => p.x))) : (sg > 0 ? Math.max(...tht.map(p => p.y)) : Math.min(...tht.map(p => p.y)));
      const a = row + sg * P * 0.6, b = a + sg * P, lo = Math.min(a, b), hi = Math.max(a, b);
      if (ax === "x") { bb = { ...bb, x1: lo, x2: hi }; } else { bb = { ...bb, y1: lo, y2: hi }; }
      return { shape: "conn", kind, open, l: r2(bb.x2 - bb.x1), w: r2(bb.y2 - bb.y1), h: r2(P), pin: r2(6 + P * 0.6), color, x: r2((bb.x1 + bb.x2) / 2), y: r2((bb.y1 + bb.y2) / 2), z: 0, rot: 0 };
    }
    return { shape: "conn", kind, open, l: r2(l), w: r2(w), h: r2(h), color, x: r2((bb.x1 + bb.x2) / 2), y: r2((bb.y1 + bb.y2) / 2), z: 0, rot: 0 };
  }
  /** The body a footprint gets when nothing is set: a KiCad footprint's fabrication outline as a box; the
      usual packages (DIP, SOIC) from their pads; two drilled pads a resistor-like cylinder; else a block over the outline */
  function defaultBody(fp, shape) {
    const pads = (fp && fp.pads) || [], smd = pads.length > 0 && pads.every(p => p.smd), r2 = v => Math.round(v * 100) / 100;
    if (shape) {
      // a shape asked for, sized from the outline (the fabrication outline where there is one)
      const bb = fp && Array.isArray(fp.fab) ? { x1: fp.fab[0], y1: fp.fab[1], x2: fp.fab[2], y2: fp.fab[3] } : fpBounds(fp || {}), l = r2(bb.x2 - bb.x1), w = r2(bb.y2 - bb.y1), at = { x: r2((bb.x1 + bb.x2) / 2), y: r2((bb.y1 + bb.y2) / 2), z: 0, rot: 0 };
      if (shape === "box") return { shape, l, w, h: smd ? 1 : 5, ...at };
      if (shape === "cylx") { const d = r2(Math.min(w, Math.max(1.8, l * 0.25))); return { shape, l: r2(Math.max(0.5, l * 0.6)), d, ...at, z: smd ? 0 : 0.4 }; }
      if (shape === "cylz") { const d = r2(Math.min(l, w)); return { shape, d, h: r2(d * 1.6), ...at }; }
      if (shape === "outline") return { shape, h: smd ? 1 : 5, x: 0, y: 0, z: 0, rot: 0 };
      if (shape === "pkg") { const d = defaultBody(fp); return d.shape === "pkg" ? d : { shape, pkg: smd ? "SOIC-8" : "TO-220-GDS", ...at }; }
      if (shape === "conn") { const d = defaultBody(fp); return d.shape === "conn" ? d : { shape, kind: "housing", open: "top", l, w, h: smd ? 3 : 8, color: "nylon", ...at }; }
      return { shape: "none", x: 0, y: 0, z: 0, rot: 0 };
    }
    // a KiCad footprint by its name: one the app draws itself, a connector
    const kn = String((fp && fp.name) || "").replace(/^(LIB|KICAD):/, "");
    if (kn && pads.length) {
      const ap = appPackage(fp, kn); if (ap) return ap;
      const fb = fp && Array.isArray(fp.fab) && fp.fab[2] > fp.fab[0] && fp.fab[3] > fp.fab[1] ? { x1: fp.fab[0], y1: fp.fab[1], x2: fp.fab[2], y2: fp.fab[3] } : fpBounds(fp);
      const cb = connBody(fp, kn, fb, smd); if (cb) return cb;
      // a surface-mount IC: its moulded body at the family's height (the leads are drawn to the pads round it)
      const ic = IC_H.find(([re]) => re.test(kn));
      if (ic && smd) { const r2 = v => Math.round(v * 100) / 100, hm = /_H(\d+(?:\.\d+)?)mm/i.exec(kn); return { shape: "box", l: r2(fb.x2 - fb.x1), w: r2(fb.y2 - fb.y1), h: hm ? +hm[1] : ic[1], x: r2((fb.x1 + fb.x2) / 2), y: r2((fb.y1 + fb.y2) / 2), z: 0, rot: 0, color: "black", ...(ic[2] ? { leads: true } : {}) }; }
    }
    if (fp && Array.isArray(fp.fab) && fp.fab[2] > fp.fab[0] && fp.fab[3] > fp.fab[1]) {
      const [x1, y1, x2, y2] = fp.fab, m = /_H(\d+(?:\.\d+)?)mm/i.exec(fp.name || ""), l = x2 - x1, w = y2 - y1;
      // a round outline (an electrolytic's can): a standing cylinder
      if (fp.fabRound) return { shape: "cylz", d: r2(Math.min(l, w)), h: m ? +m[1] : r2(Math.min(l, w) * 1.6), x: r2((x1 + x2) / 2), y: r2((y1 + y2) / 2), z: 0, rot: 0 };
      return { shape: "box", l: r2(l), w: r2(w), h: m ? +m[1] : r2(smd ? Math.min(2, Math.max(0.5, Math.min(l, w) * 0.4)) : Math.min(12, Math.max(2, Math.min(l, w) * 0.8))), x: r2((x1 + x2) / 2), y: r2((y1 + y2) / 2), z: 0, rot: 0 };
    }
    const xs = [...new Set(pads.map(p => Math.round(p.x * 100) / 100))].sort((a, b) => a - b), n = pads.length;
    const pitchY = () => { const col = pads.filter(p => Math.abs(p.x - xs[0]) < 0.01).map(p => p.y).sort((a, b) => a - b); return col.length > 1 ? r2(col[1] - col[0]) : 0; };
    if (!smd && xs.length === 2 && Math.abs(xs[1] - xs[0] - 7.62) < 0.05 && [4, 6, 8, 14, 16].includes(n) && Math.abs(pitchY() - 2.54) < 0.05) return { shape: "pkg", pkg: "DIP-" + n, x: r2((xs[0] + xs[1]) / 2), y: r2(pads.reduce((s, p) => s + p.y, 0) / n), z: 0, rot: 0 };
    if (smd && xs.length === 2 && [8, 14, 16].includes(n) && Math.abs(pitchY() - 1.27) < 0.05 && xs[1] - xs[0] > 4 && xs[1] - xs[0] < 7) return { shape: "pkg", pkg: "SOIC-" + n, x: r2((xs[0] + xs[1]) / 2), y: r2(pads.reduce((s, p) => s + p.y, 0) / n), z: 0, rot: 0 };
    if (!smd && n === 2) {
      const [a, b] = pads, L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L > 4) return { shape: "cylx", l: r2(L * 0.62), d: r2(Math.min(8, Math.max(1.8, L * 0.25))), x: r2((a.x + b.x) / 2), y: r2((a.y + b.y) / 2), z: 0.4, rot: r2(-Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) };
    }
    const b = fpBounds(fp);
    return { shape: "box", l: r2(b.x2 - b.x1), w: r2(b.y2 - b.y1), h: smd ? 1 : 5, x: r2((b.x1 + b.x2) / 2), y: r2((b.y1 + b.y2) / 2), z: 0, rot: 0 };
  }
  /** A body put in order (numbers, a known shape and package); null for nothing usable */
  function bodyTidy(b) {
    if (!b || typeof b !== "object" || !BODY_SHAPES.includes(b.shape)) return null;
    const r3 = v => Math.round(v * 1000) / 1000, pos = (v, d, lo) => Math.max(lo, r3(num0(v, d)));
    const o = { shape: b.shape, x: r3(num0(b.x, 0)), y: r3(num0(b.y, 0)), z: Math.max(0, r3(num0(b.z, 0))), rot: r3(((num0(b.rot, 0) % 360) + 360) % 360) };
    if (b.shape === "box") { Object.assign(o, { l: pos(b.l, 5, 0.1), w: pos(b.w, 3, 0.1), h: pos(b.h, 3, 0.05) }); if (b.leads === true) o.leads = true; }
    else if (b.shape === "cylx") Object.assign(o, { l: pos(b.l, 6, 0.1), d: pos(b.d, 2.5, 0.1) });
    else if (b.shape === "cylz") Object.assign(o, { d: pos(b.d, 5, 0.1), h: pos(b.h, 10, 0.05) });
    else if (b.shape === "outline") o.h = pos(b.h, 3, 0.05);
    else if (b.shape === "conn") {
      Object.assign(o, { kind: CONN_KINDS.some(k => k[0] === b.kind) ? b.kind : "housing", open: CONN_SIDES.includes(b.open) ? b.open : "top", l: pos(b.l, 5, 0.2), w: pos(b.w, 3, 0.2), h: pos(b.h, 5, 0.2) });
      if (b.pin !== undefined) o.pin = pos(b.pin, 6, 0.5);
    }
    else if (b.shape === "pkg") {
      // one of the menu's, or any other footprint the app draws itself (a copied part's own, TO-92-CBE)
      const known = BODY_PACKAGES.some(p => p[1] === b.pkg) || (typeof b.pkg === "string" && !/^(LIB|KICAD):/.test(b.pkg) && root.BoardCore && !root.BoardCore.isCustom(b.pkg) && !!root.BoardCore.footprint(b.pkg));
      o.pkg = known ? b.pkg : "TO-220-GDS";
    }
    if (b.color && BODY_COLORS[b.color]) o.color = b.color;
    return o;
  }
  // the body of fp.body3d, into out; `to` maps footprint coordinates to the world, lead() draws a lead into a pad
  function ownBody(g, t, opts, b, out, to, lead) {
    const fp = g.fp, a = (b.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), ox = b.x || 0, oy = b.y || 0, z0 = b.z || 0;
    const pre = ([x, y, z]) => [ox + x * c + y * s, oy - x * s + y * c, z + z0], toB = p => to(pre(p));
    const local = (x, y) => { const dx = x - ox, dy = y - oy; return [dx * c - dy * s, dx * s + dy * c]; };
    const col = def => (b.color && BODY_COLORS[b.color] ? BODY_COLORS[b.color][1] : def);
    const tht = (fp.pads || []).filter(p => !p.smd);
    if (b.shape === "pkg") {
      const P = root.BoardCore.footprint(b.pkg);
      if (!P) return;
      const sol = partBodies({ ...g, fp: P, place: g.place }, t, { ...opts, pre });
      // the package's own leads where its pads are the footprint's; else straight leads up from each pad to the body
      const match = P.pads.length === (fp.pads || []).length && P.pads.every(q => { const w = pre([q.x, q.y, 0]); return fp.pads.some(p => Math.hypot(p.x - w[0], p.y - w[1]) < 0.3); });
      const keep = sol.filter(x => match || x.color !== C.lead);
      if (b.color && BODY_COLORS[b.color]) keep.forEach(x => { if (x.color !== C.lead && !x.glass) x.color = BODY_COLORS[b.color][1]; });
      out.push(...keep);
      if (!match && tht.length) {
        const zs = keep.flatMap(x => x.verts.map(v => (g.place.side === "B" ? -v[2] : v[2] - t)));
        const top = zs.length ? Math.max(0.5, Math.min(...zs) + 0.3) : 1;
        tht.forEach(p => lead(p.x, p.y, top));
      }
      return;
    }
    let zLead = z0 + 0.3;
    if (b.shape === "conn") connDraw(b, fp, out, toB, local, col, tht);
    else if (b.shape === "box") {
      out.push(box(-b.l / 2, -b.w / 2, b.l / 2, b.w / 2, 0, b.h, col(C.generic), toB));
      // gull-wing leads: from the body's side out and down onto each surface-mount pad that lies outside it
      if (b.leads) {
      const L = b.l / 2, W = b.w / 2, zt = Math.min(b.h * 0.45, 0.8), th = 0.15;
      (fp.pads || []).filter(p => p.smd).forEach(p => {
        const [u, v] = local(p.x, p.y), ax = Math.abs(u) - L > Math.abs(v) - W ? "x" : "y", out1 = ax === "x" ? Math.abs(u) - L : Math.abs(v) - W;
        if (out1 < 0.1) return;
        const sg = (ax === "x" ? u : v) < 0 ? -1 : 1, across = Math.min(p.w, p.h) * 0.55 / 2, edge = (ax === "x" ? L : W) * sg, tip = ax === "x" ? u : v, knee = edge + sg * Math.min(0.35, out1 * 0.4);
        const strip = (a1, a2, z1, z2) => out.push(ax === "x" ? box(Math.min(a1, a2), v - across, Math.max(a1, a2), v + across, z1, z2, C.lead, toB) : box(u - across, Math.min(a1, a2), u + across, Math.max(a1, a2), z1, z2, C.lead, toB));
        strip(edge, knee + sg * th, zt - th, zt); strip(knee, knee + sg * th, 0, zt); strip(knee, tip + sg * Math.min(0.3, out1 * 0.3), 0, th);
      });
      }
    }
    else if (b.shape === "cylz") out.push(cylZ(0, 0, b.d / 2, 0, b.h, col(C.ecap), toB));
    else if (b.shape === "outline") {
      const loop = outlineLoop(fp), bb = fpBounds(fp), poly = loop || rect(bb.x1, bb.y1, bb.x2, bb.y2);
      out.push(prism("z", poly, z0, z0 + b.h, col(C.generic), to));
    } else if (b.shape === "cylx") {
      const zc = b.d / 2, lr = 0.3; zLead = z0 + zc;
      out.push(cylX(0, zc, b.d / 2, -b.l / 2, b.l / 2, col(C.resistor), toB));
      // a lead from each end of the body out to a pad on its axis, bent down into it
      tht.forEach(p => { const [u, v] = local(p.x, p.y); if (Math.abs(v) < b.d / 2 && Math.abs(u) > b.l / 2) out.push(cylX(v, zc, lr, u < 0 ? u : b.l / 2, u < 0 ? -b.l / 2 : u, C.lead, toB)); });
    }
    if (b.shape !== "none") tht.forEach(p => lead(p.x, p.y, zLead));
    else tht.forEach(p => lead(p.x, p.y, 0.5));
  }
  // a connector's body in its own frame (centre 0, 0; l along x, w along y): see CONN_KINDS
  // connector families whose housing has a latch (a locking ramp the plug's catch snaps over)
  const LATCHED = /Micro-Fit|Mini-Fit|Mega-Fit|Ultra-Fit|Nano-Fit|Micro-Lock|Pico-Lock|Sabre|JST_(XH|VH|XA|PUD)_/i;
  function connDraw(b, fp, out, toB, local, col, tht) {
    const L = b.l / 2, W = b.w / 2, h = b.h, dark = [0.04, 0.04, 0.05], pinC = b.kind === "header" || b.kind === "rheader" ? C.gold : C.lead;
    const own = col(b.color === "nylon" ? C.nylon : b.color === "green" ? C.terminal : b.color === "metal" ? C.metal : C.black);
    const inner = tht.map(p => local(p.x, p.y)).filter(([u, v]) => Math.abs(u) < L - 0.05 && Math.abs(v) < W - 0.05);
    const pitch = (() => { let d = Infinity; inner.forEach((a, i) => inner.forEach((c, j) => { if (i < j) d = Math.min(d, Math.hypot(a[0] - c[0], a[1] - c[1])); })); return isFinite(d) ? d : 2.54; })();
    const sq = Math.min(0.32, pitch * 0.13), add = x => { if (x) out.push(x); };
    // pin 1 (by number; else the first pad): its pin red, and a red dot on the body's top at the edge nearest it
    const P1 = padOne(fp.pads || []), one = P1 ? local(P1.x, P1.y) : null, isOne = (u, v) => one && Math.abs(u - one[0]) < 0.01 && Math.abs(v - one[1]) < 0.01;
    const P2 = padTwo(fp.pads || []), two = P2 ? local(P2.x, P2.y) : null, isTwo = (u, v) => two && Math.abs(u - two[0]) < 0.01 && Math.abs(v - two[1]) < 0.01;
    const pinOf = (u, v) => (isOne(u, v) ? C.pin1 : isTwo(u, v) ? C.pin2 : pinC);
    // a dark patch just proud of one face: the mouth; [a1, a2] across the face, [z1, z2] up it
    const mouth = (side, a1, a2, z1, z2) => {
      const e = 0.05;
      if (side === "top") add(box(-L + a1, -W + a2, L - a1, W - a2, h, h + e, dark, toB));
      else if (side[1] === "x") { const x = side[0] === "+" ? L : -L - e; add(box(x, -W + a1, x + e, W - a1, z1, z2, dark, toB)); }
      else { const y = side[0] === "+" ? W : -W - e; add(box(-L + a1, y, L - a1, y + e, z1, z2, dark, toB)); }
    };
    if (b.kind === "header") {
      const base = Math.min(h, pitch * 0.98);
      add(box(-L, -W, L, W, 0, base, own, toB));
      inner.forEach(([u, v]) => add(box(u - sq, v - sq, u + sq, v + sq, 0, h, pinOf(u, v), toB)));
    } else if (b.kind === "rheader") {
      add(box(-L, -W, L, W, 0, h, own, toB));
      // each pin up from its hole to the plastic's middle, then out through it and beyond by its mating length
      const ax = b.open[1], sg = b.open[0] === "+" ? 1 : -1, zc = h / 2, far = (ax === "x" ? L : W) + (b.pin || 6);
      tht.map(p => local(p.x, p.y)).forEach(([u, v]) => {
        const pc = pinOf(u, v);
        add(box(u - sq, v - sq, u + sq, v + sq, 0, zc + sq, pc, toB));
        if (ax === "x") add(box(Math.min(u, sg * far), v - sq, Math.max(u, sg * far), v + sq, zc - sq, zc + sq, pc, toB));
        else add(box(u - sq, Math.min(v, sg * far), u + sq, Math.max(v, sg * far), zc - sq, zc + sq, pc, toB));
      });
    } else if (b.kind === "socket") {
      add(box(-L, -W, L, W, 0, h, own, toB));
      inner.forEach(([u, v]) => add(box(u - 0.45, v - 0.45, u + 0.45, v + 0.45, h, h + 0.05, dark, toB)));
    } else if (b.kind === "housing") {
      // a floor, four walls round it, the pins standing inside
      const t = Math.max(0.4, Math.min(0.9, Math.min(b.l, b.w) * 0.12)), fl = Math.min(h * 0.3, 2.5);
      add(box(-L, -W, L, W, 0, fl, own, toB));
      add(box(-L, -W, L, -W + t, fl, h, own, toB)); add(box(-L, W - t, L, W, fl, h, own, toB));
      add(box(-L, -W + t, -L + t, W - t, fl, h, own, toB)); add(box(L - t, -W + t, L, W - t, fl, h, own, toB));
      add(box(-L + t, -W + t, L - t, W - t, fl, fl + 0.05, dark, toB));
      inner.forEach(([u, v]) => add(box(u - sq, v - sq, u + sq, v + sq, fl, Math.max(fl + 0.5, h - 1), pinOf(u, v), toB)));
      // the latch of a family that has one (LATCHED): on the outside of the long wall the pins sit farther from, where
      // the mating plug's ramp locks; the KiCad outline already takes it in, so it is marked on the wall's face
      if (LATCHED.test(fp.name || "") && inner.length) {
        const alongX = b.l >= b.w, cs = inner.map(p => p[alongX ? 1 : 0]), mid = (Math.min(...cs) + Math.max(...cs)) / 2, sg = mid > 0.05 ? -1 : 1;
        const lw = Math.min(3.4, (alongX ? b.l : b.w) * 0.4) / 2, z1 = h * 0.35, z2 = h * 0.8;
        if (alongX) { const y = sg > 0 ? W : -W - 0.3; add(box(-lw, y, lw, y + 0.3, z1, z2, C.latch, toB)); }
        else { const x = sg > 0 ? L : -L - 0.3; add(box(x, -lw, x + 0.3, lw, z1, z2, C.latch, toB)); }
      }
    } else if (b.kind === "terminal") {
      add(box(-L, -W, L, W, 0, h, own, toB));
      // a screw over each clamp, the wire's mouth on the open side
      const ax = b.open === "top" ? "y" : b.open[1];
      inner.forEach(([u, v]) => {
        const r = Math.min(1.5, pitch * 0.3);
        add(cylZ(u, v, r, h, h + 0.15, C.metal, toB));
        add(ax === "x" ? box(u - r * 0.9, v - 0.2, u + r * 0.9, v + 0.2, h + 0.15, h + 0.2, dark, toB) : box(u - 0.2, v - r * 0.9, u + 0.2, v + r * 0.9, h + 0.15, h + 0.2, dark, toB));
        const s = Math.min(1.6, pitch * 0.32), z1 = h * 0.25, z2 = Math.min(h * 0.25 + 2 * s, h * 0.7), e = 0.05;
        if (b.open[1] === "y") { const y = b.open[0] === "+" ? W : -W - e; add(box(u - s, y, u + s, y + e, z1, z2, dark, toB)); }
        else if (b.open[1] === "x") { const x = b.open[0] === "+" ? L : -L - e; add(box(x, v - s, x + e, v + s, z1, z2, dark, toB)); }
      });
    } else if (b.kind === "round") {
      add(box(-L, -W, L, W, 0, h, own, toB));
      const r = Math.max(0.6, Math.min(h, b.open[1] === "x" ? b.w : b.l) * 0.32), zc = h / 2, e = 0.05;
      if (b.open === "top") add(cylZ(0, 0, r, h, h + e, dark, toB));
      else if (b.open[1] === "x") { const x = b.open[0] === "+" ? L : -L - e; add(cylX(0, zc, r, x, x + e, dark, toB)); }
      else { const y = b.open[0] === "+" ? W : -W - e; add(cylY(0, zc, r, y, y + e, dark, toB)); }
    } else {
      // housing turned on its side, a shell: a block with its mouth
      add(box(-L, -W, L, W, 0, h, own, toB));
      const i = Math.min(0.8, Math.min(b.l, b.w, h) * 0.12);
      mouth(b.open, i, i, Math.min(i, h * 0.15), h - Math.min(i, h * 0.15));
    }
    if (one) {
      // the dot: on the top (a pin header's on its base), at the edge nearest pin 1, kept on the body
      const top = b.kind === "header" ? Math.min(h, pitch * 0.98) : h, m = 0.5, cl = (a, lo, hi) => Math.min(Math.max(a, lo), hi);
      let [u, v] = [cl(one[0], -L + m, L - m), cl(one[1], -W + m, W - m)];
      const dx = Math.min(one[0] + L, L - one[0]), dy = Math.min(one[1] + W, W - one[1]);
      if (dx <= dy + 0.01) u = one[0] < 0 ? -L + m : L - m; else v = one[1] < 0 ? -W + m : W - m;
      if (b.kind === "terminal") v = cl(one[1] + (one[1] < 0 ? 1 : -1) * Math.min(W - m, 1.9), -W + m, W - m), u = cl(one[0], -L + m, L - m);
      add(box(u - 0.45, v - 0.45, u + 0.45, v + 0.45, top, top + 0.04, C.pin1, toB));
    }
  }
  /** How tall a footprint stands with its own body (fp.body3d, else the default of a KiCad footprint): mm above the board, or 0 */
  function bodyHeight(fp) {
    const b = fp && (bodyTidy(fp.body3d) || (Array.isArray(fp.fab) ? defaultBody(fp) : null));
    if (!b || b.shape === "none") return 0;
    if (b.shape === "box" || b.shape === "cylz" || b.shape === "outline" || (b.shape === "conn" && b.kind !== "header")) return +(b.z + b.h + (b.kind === "terminal" ? 0.2 : 0)).toFixed(2);
    if (b.shape === "cylx") return +(b.z + b.d).toFixed(2);
    const t = 1.6, sol = partBodies({ ref: "", type: "part", fp: { ...fp, body3d: b }, place: { x: 0, y: 0, rot: 0, side: "F" } }, t, { tubes: false });
    let z = 0; sol.forEach(x => x.verts.forEach(v => { z = Math.max(z, v[2] - t); }));
    return +z.toFixed(2);
  }
  /** The solder joints of a part drawn by partBodies (where g.place puts it, either side): for each drilled pad with a
      lead through it, the solder filling the hole round the lead (the board's bottom, z 0, to its top, z t), the fillet
      on the pad on the far side (where it was soldered, under the board for a part on top) and a thin meniscus on the
      pad on the part's side where nothing of the part stands there. They join the lead to the hole wall and to the
      copper on both sides, so a tool that finds its own heat paths (MöbiusCAD) gets the lead's heat into the board by
      conduction, and the 3D view and STEP show the joints. A pad (x, y) of the board is at (x, −y) in that frame. */
  function solderJoints(g, solids, t) {
    const out = [], pads = (g.fp && g.fp.pads) || [], fillet = 0.4, men = 0.12, P = g.place || { x: 0, y: 0, rot: 0, side: "F" }, back = P.side === "B";
    const boxes = solids.map(s => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; (s.verts || []).forEach(v => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } }); return { lo, hi }; });
    pads.forEach(p => {
      if (p.smd || !(p.drill > 0)) return;
      const [px, py] = B().place([p.x, p.y], P), X = px, Y = -py, rh = p.drill / 2;
      // the lead standing in this hole: a round solid along z, centred on the pad, through the board
      let ri = 0, lead = -1;
      solids.forEach((s, k) => {
        const r = s.round; if (!r || Math.abs(Math.abs(r.a[2]) - 1) > 1e-6 || r.holes && r.holes.length || s.solder) return;
        if (Math.hypot(r.o[0] - X, r.o[1] - Y) > 0.02) return;
        const z0 = Math.min(r.o[2], r.o[2] + r.a[2] * r.h), z1 = Math.max(r.o[2], r.o[2] + r.a[2] * r.h);
        if (z0 < -0.01 && z1 > t - 0.01 && r.outer[0].r > ri) { ri = r.outer[0].r; lead = k; }
      });
      if (!(ri > 0) || ri > rh - 0.02) return;
      const rp = Math.max(rh + 0.25, Math.min(p.w || 0, p.h || 0) / 2), id = () => ({ mat: "solder", solder: true, pad: p.num });
      out.push(tube("z", X, Y, rh, ri, 0, t, C.solder, q => q, id()));
      out.push(back ? tube("z", X, Y, rp, ri, t, t + fillet, C.solder, q => q, id()) : tube("z", X, Y, rp, ri, -fillet, 0, C.solder, q => q, id()));
      // the meniscus on the part's side: only where no other solid of the part is in its way (a header's base, a body on the board)
      const rm = Math.min(rp, rh + 0.2), z0 = back ? -men : t, z1 = back ? 0 : t + men;
      const clear = boxes.every((b, k) => k === lead || b.hi[0] <= X - rm || b.lo[0] >= X + rm || b.hi[1] <= Y - rm || b.lo[1] >= Y + rm || b.hi[2] <= z0 + 1e-6 || b.lo[2] >= z1 - 1e-6);
      if (clear) out.push(tube("z", X, Y, rm, ri, z0, z1, C.solder, q => q, id()));
    });
    return out;
  }
  function partBodies(g, t, opts) {
    const fp = g.fp, name = fp.name, P = g.place, out = [], side = P.side === "B" ? "B" : "F";
    const to0 = ([x, y, z]) => { const [X, Y] = B().place([x, y], P); return [X, -Y, side === "B" ? -z : t + z]; };
    const to = opts && opts.pre ? p => to0(opts.pre(p)) : to0;
    const pads = fp.pads, lr = fp.body && fp.body.lead > 0 ? fp.body.lead / 2 : 0.3, lead = (x, y, ztop) => out.push(cylZ(x, y, lr, -1.2 - t, ztop, C.lead, to));
    const D = B().FPDATA, bd = fp.body || {};   // the real part's size (its part number, or set by hand)
    let m;
    const own = fp.body3d ? bodyTidy(fp.body3d) : Array.isArray(fp.fab) && fp.custom ? defaultBody(fp) : null;
    if (own) {
      ownBody(g, t, opts || {}, own, out, to, lead);
    } else if (fp.vert) {
      // standing up: the body on a lead-diameter stand-off over pad 1, its top lead bent (radius R) over
      // and down through pad 2; the bend's top at L + R + 2d, the Z-height the checks use
      const v = fp.vert, x1 = -v.P / 2, x2 = v.P / 2, r = v.d / 2, z0 = v.d, zt = z0 + v.L, zh = v.L + v.R + 1.5 * v.d, path = [[x1, 0, zt - 0.3]];
      const arc = (cx, a0, a1) => { for (let k = 0; k <= 6; k++) { const a = (a0 + (a1 - a0) * k / 6) * Math.PI / 180; path.push([cx + v.R * Math.cos(a), 0, zh - v.R + v.R * Math.sin(a)]); } };
      if (zh - v.R > zt + 0.05) path.push([x1, 0, zh - v.R]);
      arc(x1 + v.R, 180, 90); arc(x2 - v.R, 90, 0); path.push([x2, 0, -1.2 - t]);
      out.push(cylZ(x1, 0, v.D / 2, z0, zt, C.resistor, to), cylZ(x1, 0, r, -1.2 - t, z0 + 0.3, C.lead, to), wire(path.filter((p, k) => !k || Math.hypot(...sub(p, path[k - 1])) > 1e-3), r, C.lead, to));
    } else if ((m = /^(AXIAL|DIODE)-([\d.]+)$/.exec(name))) {
      const L = bd.l > 0 ? bd.l : D.AXIAL[m[2]][0], Dm = bd.d > 0 ? bd.d : D.AXIAL[m[2]][1], h = +m[2] / 2, zc = Dm / 2 + (B().liftOf(P, name) || 0.4);   // raised (bp.lift) or on the usual 0.4 mm stand-off
      out.push(cylX(0, zc, Dm / 2, -L / 2, L / 2, m[1] === "DIODE" ? C.diode : C.resistor, to));
      if (m[1] === "DIODE") out.push(cylX(0, zc, Dm / 2 + 0.05, -L / 2 + 0.1 * L, -L / 2 + 0.22 * L, C.band, to));
      [-1, 1].forEach(sg => { out.push(cylX(0, zc, lr, sg < 0 ? -h : L / 2, sg < 0 ? -L / 2 : h, C.lead, to)); lead(sg * h, 0, zc); });
    } else if ((m = /^BOX-([\d.]+)$/.exec(name))) {
      const L = bd.l > 0 ? bd.l : D.BOX[m[1]][0], W = bd.w > 0 ? bd.w : D.BOX[m[1]][1], H = bd.h > 0 ? bd.h : W * 1.5 + 3; out.push(box(-L / 2, -W / 2, L / 2, W / 2, 0.3, H, C.film, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^DISC-([\d.]+)$/.exec(name))) {
      const r = bd.d > 0 ? bd.d / 2 : (+m[1] + 3.2) / 2, zc = r + 2; out.push(cylY(0, zc, r, -1, 1, C.disc, to)); pads.forEach(p => lead(p.x, p.y, zc - r * 0.5));
    } else if ((m = /^RADIAL-D([\d.]+)-P([\d.]+)$/.exec(name)) || (m = /^SNAPIN-D(\d+)$/.exec(name))) {
      const d = bd.d > 0 ? bd.d : +m[1], H = bd.h > 0 ? bd.h : (/^SNAPIN/.test(name) ? SNAPIN_H : RADIAL_H)[+m[1]] || d * 1.6, r = d / 2;
      out.push(...ecapBody(r, 0.3, H - 0.4, /^SNAPIN/.test(name) ? C.snapin : C.ecap, "can", to), cylZ(0, 0, r * 0.92, H - 0.4, H, C.ecapTop, to, { cover: ["z1"] }));
      pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^ECAP-AXIAL-([\d.]+)$/.exec(name))) {
      const [L, Dm] = D.ECAP_AXIAL[m[1]], h = +m[1] / 2, zc = Dm / 2 + 0.4;
      // the can round its winding, closed at one end, the rubber bung in the other
      const r = Dm / 2, t = Math.min(0.4, r * 0.1), ri = r - t;
      out.push(tube("x", 0, zc, r, ri, -L / 2 + t, L / 2, C.ecap, to, { mat: "can", cover: ["holes"], main: true }), cylX(0, zc, r, -L / 2, -L / 2 + t, C.ecap, to, { mat: "can", cover: ["z2"] }),
        cylX(0, zc, ri, -L / 2 + t, L / 2 - 1, C.ecore, to, CORE), cylX(0, zc, ri, L / 2 - 1, L / 2, C.bung, to, { mat: "rubber", inner: true }));
      [-1, 1].forEach(sg => { out.push(cylX(0, zc, 0.4, sg < 0 ? -h : L / 2, sg < 0 ? -L / 2 : h, C.lead, to)); lead(sg * h, 0, zc); });
    } else if ((m = /^TO-92-/.exec(name))) {
      // the moulding in three bands, the middle one round the lead-frame paddle and the die on it (toward the flat face)
      const arc = Array.from({ length: 13 }, (_, k) => { const a = Math.PI + Math.PI * k / 12; return [2.4 * Math.cos(a), 1.6 + 2.4 * Math.sin(a) * 1.15]; });
      const za = 3.4, zb = 4.4, yp = 0.4, hole = [[-0.6, yp], [0.6, yp], [0.6, yp + 0.2 + DIE_T], [-0.6, yp + 0.2 + DIE_T]];
      const mid = holedPrism("z", arc, [hole], za, zb, C.black, to); mid.cover = ["z1", "z2", "holes"];
      // the middle lead runs on up inside the lower band as the frame's own lead, to the paddle
      const low = holedPrism("z", arc, [[[-0.3, -0.3], [0.3, -0.3], [0.3, yp + 0.2], [-0.3, yp + 0.2]]], 2, za, C.black, to); low.cover = ["z2", "holes"];
      out.push(low, mid, prism("z", arc, zb, 6.8, C.black, to, { cover: ["z1"] }), box(-0.3, -0.3, 0.3, yp + 0.2, 2, za, C.metal, to, { mat: "frame", main: true, inner: true }),
        box(-0.6, yp, 0.6, yp + 0.2, za, zb, C.metal, to, { mat: "frame", main: true, inner: true }), box(-0.6, yp + 0.2, 0.6, yp + 0.2 + DIE_T, za, zb, C.die, to, DIE));
      pads.forEach(p => lead(p.x, p.y, 2));
    } else if ((m = /^TO-18-/.exec(name))) {
      // the tab beside pin 1, at the lower right seen from the top
      out.push(...canBody(2.35, 2.75, 1.5, 1.9, 6.6, "kovar", to, 0.6, g), box(1.8, 1.8, 2.6, 2.6, 1.5, 1.9, C.metal, to, { mat: "kovar" })); pads.forEach(p => lead(p.x, p.y, 1.5));
    } else if ((m = /^(TO-1|TO-5|MP)-/.exec(name))) {
      // germanium cans: TO-1 tall and slim, TO-5 low and wide, the USSR MP can on its flange
      const r = fp.silk.find(t => t.t === "circle").r, H = { "TO-1": 9, "TO-5": 6.4, MP: 9.5 }[m[1]];
      if (m[1] === "MP") out.push(...canBody(r * 0.68, r, 1.5, 2.1, 1.5 + H, "metal", to, 1.2, g));
      else out.push(...canBody(r * 0.88, r, 1.5, 2, 1.5 + H, "metal", to, 1.2, g), box(r * 0.62, r * 0.62, r * 0.62 + 0.8, r * 0.62 + 0.8, 1.5, 2, C.metal, to));
      pads.forEach(p => lead(p.x, p.y, 1.5));
    } else if ((m = /^TO-(126|220|247|3P|264)-/.exec(name))) {
      const r = fp.silk.find(s => s.t === "rect"), tab = m[1] !== "126", H = { 126: 11, 220: 9.2, 247: 20.5, "3P": 20, 264: 26 }[m[1]], zb = 2.5;
      // the moulding in front of the copper tab (TO-126: its frame, bare on the back), the die soldered on the tab inside it
      const tb = tab ? 1.3 : 0.5, dw = dieSide(g, { 126: 2, 220: 3, 247: 5, "3P": 5, 264: 6 }[m[1]], Math.min(r.w - 1, H - 1)), dx = r.x + r.w / 2, dz = zb + H * 0.45;
      const die = [dx - dw / 2, r.y + tb, dz - dw / 2, dx + dw / 2, r.y + tb + DIE_T, dz + dw / 2];
      out.push(...boxAround([r.x, r.y + tb, zb, r.x + r.w, r.y + r.h, zb + H], die, C.black, to, null, ["y1"]));
      // the tab: behind the moulding (its front against it), and a TO-220's mounting part standing above it
      const up = m[1] === "220" ? 6.3 : 0;
      out.push(box(r.x, r.y, r.x + r.w, r.y + tb, zb, zb + H, C.metal, to, { mat: "tab", main: true, cover: up ? ["y2", "z2"] : ["y2"] }));
      if (up) out.push(box(r.x, r.y, r.x + r.w, r.y + tb, zb + H, zb + H + up, C.metal, to, { mat: "tab", main: true, cover: ["z1"] }));
      out.push(box(die[0], die[1], die[3], die[4], die[2], die[5], C.die, to, DIE));
      // the middle lead is the tab's own (drain, collector: one piece of copper with it), so it rises under the tab and
      // meets it; the others end in the moulding, joined to the die only by bond wires
      const mid = pads.reduce((a, p) => (Math.abs(p.x - dx) < Math.abs(a.x - dx) ? p : a), pads[0]);
      pads.forEach(p => { const yl = p === mid ? r.y + tb / 2 : r.y + r.h / 2; lead(p.x, p.y, 1.2); out.push(cylY(p.x, 1.2, 0.3, Math.min(p.y, yl), Math.max(p.y, yl), C.lead, to)); out.push(cylZ(p.x, yl, 0.3, 1.2, zb, C.lead, to, p === mid ? { tabLead: true } : undefined)); });
      // a catalogue heatsink that stands on the board (its Heat path): a base against the tab, fins behind it
      // (sink: the thermal map counts it through its °C/W, not as part of the body)
      // (the Board's pick, or on Auto the schematic's: BoardCore.heatsinkOf)
      const hsOf = B().heatsinkOf ? B().heatsinkOf(g) : null, hs = hsOf && hsOf.sink;
      if (hs && hs.kind === "board") {
        const y1 = r.y, y0 = y1 - hs.d, x0 = dx - hs.w / 2, base = Math.min(2, hs.d / 3), n = Math.max(2, Math.round(hs.w / 6)), fw = Math.min(1.5, hs.w / (2 * n)), col = [0.1, 0.1, 0.11];
        out.push(box(x0, y1 - base, x0 + hs.w, y1, 0.3, hs.h, col, to, { mat: "anodised", sink: true }));
        for (let k = 0; k < n; k++) { const fx = x0 + (hs.w - fw) * k / (n - 1); out.push(box(fx, y0, fx + fw, y1 - base, 0.3, hs.h, col, to, { mat: "anodised", sink: true })); }
      }
    } else if ((m = /^LED-(\d)MM$/.exec(name))) {
      const r = +m[1] / 2, H = m[1] === "5" ? 8.6 : 5.3, col = C.led;
      out.push(cylZ(0, 0, r + 0.4, 1.5, 2.5, col, to, { alpha: 0.75 }), cylZ(0, 0, r, 2.5, 1.5 + H - r * 0.6, col, to, { alpha: 0.75 }), cylZ(0, 0, r * 0.7, 1.5 + H - r * 0.6, 1.5 + H - r * 0.2, col, to, { alpha: 0.75 }), cylZ(0, 0, r * 0.35, 1.5 + H - r * 0.2, 1.5 + H, col, to, { alpha: 0.75 }));
      pads.forEach(p => lead(p.x, p.y, 1.5));
    } else if ((m = /^POT-(\w+)$/.exec(name))) {
      const r = fp.silk.find(s => s.t === "rect"), c = fp.silk.find(s => s.t === "circle"), H = { "9MM": 6.5, "16MM": 9, "24MM": 12 }[m[1]] || 9;
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, 0.5, H, C.pot, to), cylZ(c.x, c.y, 3.5, H, H + 2, C.metal, to), cylZ(c.x, c.y, 3, H + 2, H + 17, C.metal, to));
      pads.forEach(p => { lead(p.x, p.y, 3); out.push(cylY(p.x, 3, 0.4, Math.min(p.y, r.y + r.h), Math.max(p.y, r.y + r.h), C.lead, to)); });
    } else if (name === "TRIM-3296W") {
      out.push(box(-4.75, -2.4, 4.75, 2.4, 0.5, 10, C.trim, to), cylZ(-3.9, -1.5, 0.9, 10, 11, C.metal, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "NUTUBE-6P1") {
      // Korg's Nutube lying flat 2.5 mm over the board on its leads: the 45 × 16 mm glass sandwich, 5.6 mm thick,
      // its two green phosphor anodes and the filament wires between them showing through
      const z0 = 2.5, z1 = z0 + 5.6;
      pads.forEach(p => lead(p.x, p.y, z0 + 0.3));
      if (opts.tubes !== false) out.push(box(-22.5, -14, 22.5, 2, z0, z1, C.glass, to, { alpha: 0.35, glass: true, heat: true }),
        box(-9.8, -9, -3.4, -4, z0 + 1.2, z0 + 1.6, [0.35, 0.95, 0.55], to, { inner: true }), box(3.4, -9, 9.8, -4, z0 + 1.2, z0 + 1.6, [0.35, 0.95, 0.55], to, { inner: true }),
        box(-12, -6.6, 12, -6.4, z0 + 2.4, z0 + 2.5, C.getter, to, { inner: true }), cylZ(0, -6.5, 4, z1, z1 + 0.8, C.glass, to, { alpha: 0.35, glass: true }));
    } else if ((m = /^SOCKET-([A-Z0-9]+)(-CAP)?(?:\.([A-Z0-9-]+))?$/.exec(name))) {
      // the valve's own envelope where its datasheet gives it (tube-db.js TUBE_BULBS), else the socket's usual one
      const k = m[1], S = D.SOCKETS[k] || { body: 26 }, tb = tubeOf(g), [td, th] = (tb && tb.bulb && tb.bulb.d ? [tb.bulb.d, tb.bulb.h] : null) || (g.type === "delayrelay" ? [28, 68] : null) || TUBE[k] || [22, 50];   // an Amperite delay relay's glass: 28 × 68 mm (r-type.org)
      const real = m[3] && (root.TUBE_SOCKETS || []).find(x => x.id === m[3] && x.body);
      const dark = k === "OCTAL" || k === "UX4" || k === "UX6";
      let zs = 6;
      if (real) {
        // the real socket: its body's parts, the steel flange, the aluminium shield, from its drawing
        const col = { white: C.ceramic, black: C.bakelite, brown: C.sockBrown, tan: C.sockTan }[real.col] || C.ceramic;
        real.body.forEach(([d, z1, z2]) => out.push(cylZ(0, 0, d / 2, z1, z2, col, to)));
        zs = Math.max(...real.body.map(b => b[2]));
        const F = real.flange;
        if (F && real.screw) {
          const o = B().gcFlange(real), holes = (fp.holes || []).map(h => [h.x, h.y, h.d]);
          out.push(prism("z", o, F.z, F.z + F.t, real.mat === "ceramic" || real.col === "tan" || real.shield ? C.metal : col, to));
          // the screw heads standing in the flange's holes
          holes.forEach(([x, y, d]) => out.push(cylZ(x, y, d / 2 + 1.2, F.z + F.t, F.z + F.t + 1.6, C.metal, to)));
        } else if (F) out.push(cylZ(0, 0, F.d / 2, F.z, F.z + F.t, col, to));
        if (real.shield) out.push(cylZ(0, 0, real.shield[0] / 2, real.shield[1], real.shield[2], C.metal, to, { alpha: 0.85 }));
        (real.ears || []).forEach(([a, r]) => { const x = r * Math.sin(a * Math.PI / 180), y = -r * Math.cos(a * Math.PI / 180); out.push(cylZ(x, y, 1.6, 0, 1.5, col, to)); });
        pads.forEach(p => lead(p.x, p.y, 1));
      } else {
        out.push(cylZ(0, 0, S.body / 2, 0, zs, dark ? C.bakelite : C.ceramic, to));
        pads.forEach(p => lead(p.x, p.y, 1));
      }
      if (opts.tubes !== false) {
        const rr = td / 2;
        if (m[2]) out.push(cylZ(0, 0, Math.min(4.5, rr * 0.3), zs + th, zs + th + 6, C.metal, to));   // the top cap
        out.push(cylZ(0, 0, rr, zs + 0.15, zs + th * 0.86, C.glass, to, { alpha: 0.3, glass: true, heat: true }), cylZ(0, 0, rr * 0.82, zs + th * 0.86, zs + th * 0.95, C.glass, to, { alpha: 0.3, glass: true, heat: true }),
          cylZ(0, 0, rr * 0.45, zs + th * 0.95, zs + th, C.glass, to, { alpha: 0.3, glass: true, heat: true }),
          box(-rr * 0.55, -rr * 0.25, rr * 0.55, rr * 0.25, zs + th * 0.2, zs + th * 0.7, C.plate, to, { inner: true }),
          cylZ(0, 0, rr * 0.6, zs + th * 0.8, zs + th * 0.82, C.getter, to, { inner: true }));
        // its hardware (the Tube shield, Retainer and Top cap fields; CadLib.tubeHardware)
        const L = root.CadLib, hw = L && L.tubeHardware && tb ? L.tubeHardware(tb) : null, ps = (g.members || []).map(q => q.params || {});
        const pick = k => (ps.find(q => q[k]) || {})[k] || "";
        if (hw && hw.shield && pick("shield") === "yes") out.push(cylZ(0, 0, rr + 1.2, zs, zs + hw.shieldH, C.metal, to, { alpha: 0.9 }), cylZ(0, 0, rr * 0.5, zs + hw.shieldH, zs + hw.shieldH + 0.6, C.metal, to));
        if (hw && hw.retainer && pick("retainer") === "clamp") out.push(cylZ(0, 0, rr + 1, zs, zs + Math.min(12, th * 0.15), C.metal, to));
        if (hw && hw.retainer && pick("retainer") === "spring") {
          // two spring wires up the sides from the chassis to a ring over the bulb's shoulder
          const zt = zs + th * 0.9;
          out.push(cylZ(-(rr + 1.5), 0, 0.6, 0, zt, C.metal, to), cylZ(rr + 1.5, 0, 0.6, 0, zt, C.metal, to), cylX(0, zt, 0.6, -(rr + 1.5), rr + 1.5, C.metal, to));
        }
        if (hw && hw.cap && m[2] && pick("capc") !== "no") { const rc = hw.cap === '9/16"' ? 9 : 5; out.push(cylZ(0, 0, rc, zs + th + 2, zs + th + 14, C.ceramic, to)); }
      }
    } else if ((m = /^(?:XFMR-EI(\d+)-\w+|CHOKE-EI(\d+))$/.exec(name))) {
      const s = +(m[1] || m[2]), W = s, Dd = Math.round(s * 0.85), H = s * 0.82;
      out.push(box(-W / 2, -Dd * 0.27, W / 2, Dd * 0.27, 0, H, C.core, to), box(-W * 0.31, -Dd / 2 + 1.5, W * 0.31, -Dd * 0.27, H * 0.14, H * 0.86, C.coil, to, { cover: ["y2"] }), box(-W * 0.31, Dd * 0.27, W * 0.31, Dd / 2 - 1.5, H * 0.14, H * 0.86, C.coil, to, { cover: ["y1"] }));
      pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^TERM-([\d.]+)-(\d+)$/.exec(name))) {
      const p0 = +m[1], n = +m[2], W = n * p0, Hh = p0 >= 7 ? 10 : 8, Z = p0 >= 7 ? 12 : 10;
      out.push(box(-W / 2, -Hh / 2, W / 2, Hh / 2, 0, Z, C.terminal, to));
      pads.forEach(p => { lead(p.x, p.y, 0.5); out.push(cylZ(p.x, 1, p0 * 0.28, Z, Z + 0.4, C.metal, to)); out.push(box(p.x - p0 * 0.3, -Hh / 2 - 0.01, p.x + p0 * 0.3, -Hh / 2 + 1.5, 2, Z - 4, C.black, to)); });
      const p1 = padOne(pads); out.push(pin1Dot(p1.x, Hh / 2 - 1, Z, to));
    } else if ((m = /^JACK-(RCA|3\.5|6\.35)$/.exec(name))) {
      const r = fp.silk.find(s => s.t === "rect"), front = r.y + r.h, [H, sr, sl] = { RCA: [12, 4.2, 8], "3.5": [5.5, 2.5, 2.5], "6.35": [15, 4.6, 5] }[m[1]];
      out.push(box(r.x, r.y, r.x + r.w, front, 0.3, H, C.jack, to), cylY(0, H / 2, sr, front, front + sl, C.metal, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
      const p1 = padOne(pads); out.push(pin1Dot(Math.min(Math.max(p1.x, r.x + 0.6), r.x + r.w - 0.6), Math.min(Math.max(p1.y, r.y + 0.6), front - 0.6), H, to));
    } else if (name === "SMA-V") {
      // the square flange on the board, the threaded barrel and its PTFE insulator up top
      out.push(box(-3.175, -3.175, 3.175, 3.175, 0, 1.6, C.metal, to), cylZ(0, 0, 3.15, 1.6, 9.5, C.metal, to), cylZ(0, 0, 2.1, 9.5, 9.55, C.ceramic, to));
      pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^TOGGLE-/.exec(name))) {
      const r = fp.silk.find(s => s.t === "rect");
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, 0.5, 10, C.black, to), cylZ(0, 0, 3, 10, 19, C.metal, to), cylZ(0, 0, 1.1, 19, 30, C.metal, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "DO-201AD" || name === "R-6") {
      const L = name === "R-6" ? 9.1 : 9.5, Dm = name === "R-6" ? 9.1 : 5.3, h = 7.62, zc = Dm / 2 + 0.4;
      out.push(cylX(0, zc, Dm / 2, -L / 2, L / 2, C.diode, to), cylX(0, zc, Dm / 2 + 0.05, -L / 2 + 0.1 * L, -L / 2 + 0.22 * L, C.band, to));
      [-1, 1].forEach(sg => { out.push(cylX(0, zc, 0.65, sg < 0 ? -h : L / 2, sg < 0 ? -L / 2 : h, C.lead, to)); lead(sg * h, 0, zc); });
    } else if (name === "BRIDGE-DIP4") {
      out.push(box(-3.2, -4.2, 3.2, 4.2, 0.5, 3.8, C.black, to)); pads.forEach(p => lead(p.x, p.y, 1));
    } else if (name === "BRIDGE-SIL4") {
      out.push(box(-9.5, -1.75, 9.5, 1.75, 1.5, 11.5, C.black, to)); pads.forEach(p => lead(p.x, p.y, 1.5));
    } else if ((m = /^BRIDGE-(GBU|KBU)$/.exec(name))) {
      const r = fp.silk.find(q => q.t === "rect"), H = m[1] === "GBU" ? 18 : 19;
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, 2, 2 + H, C.black, to)); pads.forEach(p => lead(p.x, p.y, 2));
    } else if (name === "BRIDGE-WOB") {
      out.push(cylZ(0, 0, 4.9, 1, 6.2, C.black, to)); pads.forEach(p => lead(p.x, p.y, 1));
    } else if ((m = /^JACK-NMJ(4|6)HCD2$/.exec(name))) {
      // the body standing on its pins, the threaded ferrule out of the front (left)
      const [b, f] = fp.silk.filter(q => q.t === "rect");
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0.3, 14.5, C.jack, to), cylX(f.y + f.h / 2, 7.4, 4.6, f.x, b.x, C.metal, to), cylX(f.y + f.h / 2, 7.4, 3.2, f.x - 0.01, f.x, C.black, to));
      pads.forEach(p => lead(p.x, p.y, 0.5));
      const p1 = padOne(pads); out.push(pin1Dot(p1.x, p1.y, 14.5, to));
    } else if ((m = /^JACK-NJ(2|3|5)FD-V$/.exec(name))) {
      // the body on the board, the threaded bushing up top with the plug's hole (approximate)
      const b = fp.silk.find(q => q.t === "rect"), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0, 17, C.jack, to), cylZ(cx, cy, 4.75, 17, 23, C.metal, to), cylZ(cx, cy, 3.25, 23, 23.05, C.black, to));
      pads.forEach(p => lead(p.x, p.y, 0.5));
      const p1 = padOne(pads); out.push(pin1Dot(p1.x, p1.y, 17, to));
    } else if ((m = /^RELAY-(G5LE-1|G5V-2|G6K-2|TQ2)$/.exec(name))) {
      // the sealed case (Omron: G5LE 22.5 × 16.5 × 18.8 mm, G5V-2 20.5 × 10.1 × 11.5 mm, G6K-2P
      // 10 × 6.5 × 5 mm; Panasonic TQ2 14 × 9 × 5 mm) over its outline
      const b = fp.silk.find(q => q.t === "rect"), hz = { "G5LE-1": 18.8, "G5V-2": 11.5, "G6K-2": 5, TQ2: 5 }[m[1]];
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0, hz, m[1] === "G5LE-1" ? C.black : C.generic, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^(ACDC-IRM|ACDC-HLK|DCDC-SIP4)$/.exec(name))) {
      // the potted module's black box over its outline (21.5, 15 and 10.1 mm tall), standing on its pins
      const b = fp.silk.find(q => q.t === "rect"), hz = { "ACDC-IRM": 21.5, "ACDC-HLK": 15, "DCDC-SIP4": 10.1 }[m[1]];
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0, hz, C.black, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^CMC-(RN1[1-5]\d)$/.exec(name))) {
      // the potted Schaffner RN housing (height h from its datasheet) over its outline
      const b = fp.silk.find(q => q.t === "rect"), hh = ((root.CadLib && root.CadLib.CMC_HOUSINGS) || {})[m[1]];
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0, hh ? hh.h : 15, C.black, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "VTL5C") {
      // the black sealed case lying on the board, its leads bent down at each end
      const b = fp.silk.find(q => q.t === "rect"), zc = b.h / 2 + 0.4;
      out.push(box(b.x, b.y, b.x + b.w, b.y + b.h, 0.4, 0.4 + b.h * 0.8, C.black, to));
      pads.forEach(p => { const left = p.x < b.x; lead(p.x, p.y, zc * 0.6); out.push(cylX(p.y, zc * 0.6, 0.25, left ? p.x : b.x + b.w, left ? b.x : p.x, C.lead, to)); });
    } else if (name === "NEON-T2") {
      // the glass bulb standing on its leads, faintly orange with the neon in it
      const c = fp.silk.find(q => q.t === "circle");
      out.push(cylZ(c.x, c.y, 3.2, 3, 16, C.neon, to, { alpha: 0.45, glass: true }), cylZ(c.x, c.y, 1.6, 16, 18, C.neon, to, { alpha: 0.45, glass: true }));
      pads.forEach(p => lead(p.x, p.y, 3));
    } else if (name === "SW-PUSH-6MM") {
      const c = fp.silk.find(q => q.t === "circle");
      out.push(box(0.25, -0.75, 6.25, 5.25, 0, 3.5, C.black, to), cylZ(c.x, c.y, c.r, 3.5, 5, C.black, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if ((m = /^HEADER-1x(\d+)$/.exec(name))) {
      const r = fp.silk.find(q => q.t === "rect");
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, 0, 2.5, C.black, to));
      const p1 = padOne(pads), p2 = padTwo(pads);
      pads.forEach(p => out.push(box(p.x - 0.32, p.y - 0.32, p.x + 0.32, p.y + 0.32, -3 - t, 8.5, pinCol(p, p1, p2, C.metal), to)));
      out.push(pin1Dot(p1.x - r.x < r.x + r.w - p1.x ? r.x + 0.5 : r.x + r.w - 0.5, p1.y, 2.5, to));
    } else if (fp.xt) {
      xtBody(fp, pads, out, to, t, lead);
    } else if (fp.molex) {
      molexBody(fp, pads, out, to, t);
    } else if ((m = /^FASTON-(6\.3|4\.8)$/.exec(name))) {
      const w = m[1] === "6.3" ? 6.35 : 4.75;
      out.push(box(-w / 2 - 0.8, -1.2, w / 2 + 0.8, 1.2, 0, 1.2, C.metal, to), box(-w / 2, -0.4, w / 2, 0.4, 1.2, 9, C.metal, to)); lead(0, 0, 0.5);
    } else if ((m = /^FUSE-(5X20|6\.3X32)$/.exec(name))) {
      // the clips on their pins, the glass cartridge with its end caps held between them
      const [L, P, , , F, Df] = D.FUSES[m[1]], h = L / 2, r = Df / 2 - 0.1, zc = r + 2;
      [-1, 1].forEach(sg => { out.push(box(sg * h - sg * P - 0.6 * sg, -r - 0.4, sg * h + 0.6 * sg, r + 0.4, 0, zc, C.metal, to)); });
      out.push(cylX(0, zc, r, -F / 2 + 4.5, F / 2 - 4.5, C.glass, to, { alpha: 0.5, glass: true }), cylX(0, zc, r, -F / 2, -F / 2 + 4.5, C.metal, to), cylX(0, zc, r, F / 2 - 4.5, F / 2, C.metal, to), cylX(0, zc, 0.15, -F / 2 + 4.5, F / 2 - 4.5, C.lead, to, { inner: true }));
      pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "FUSE-TR5") {
      out.push(cylZ(0, 0, 4.25, 1, 8.5, C.black, to)); pads.forEach(p => lead(p.x, p.y, 1));
    } else if ((m = /^(MOV|NTC)-D([\d.]+)-P([\d.]+)$/.exec(name))) {
      // the disc on edge over its leads (a varistor blue, an inrush thermistor black)
      const r = +m[2] / 2, w = fp.silk.find(q => q.t === "rect").h, zc = r + 3;
      out.push(cylY(0, zc, r, -w / 2, w / 2, m[1] === "MOV" ? C.trim : C.black, to)); pads.forEach(p => lead(p.x, p.y, zc - r * 0.6));
    } else if ((m = /^LCD-([A-Za-z0-9-]+?)(-I2C)?$/.exec(name)) && root.TubeLcd && root.TubeLcd.MODELS[m[1]]) {
      // a display module standing on its header: the pins and their black spacer, the module's PCB at 10 mm,
      // and on it the metal bezel with the glass (LCDs) or the bare glass panel (OLEDs); under a character
      // module on its I²C backpack, the backpack board with its blue contrast trimmer
      const md = root.TubeLcd.MODELS[m[1]], i2c = !!m[2], o = fp.silk[0], va = fp.silk[1], zb = 10, zt = zb + 1.6;
      const p0 = g.members && g.members[0] && g.members[0].params, bl = md.kind === "char" ? (p0 && p0.backlight) || "blue" : md.ctl === "pcd8544" ? "pcd" : md.ctl === "st7920" ? "blue" : "yg";
      const glass = md.oled ? [0.04, 0.04, 0.05] : bl === "blue" ? [0.1, 0.25, 0.75] : bl === "yg" ? [0.62, 0.78, 0.12] : [0.68, 0.72, 0.64];
      const xs = pads.map(p => p.x), ys = pads.map(p => p.y), hx0 = Math.min(...xs) - 1.27, hx1 = Math.max(...xs) + 1.27, hy0 = Math.min(...ys) - 1.27, hy1 = Math.max(...ys) + 1.27;
      out.push(box(hx0, hy0, hx1, hy1, 0, 2.5, C.black, to));
      pads.forEach(p => { lead(p.x, p.y, 0.5); out.push(box(p.x - 0.32, p.y - 0.32, p.x + 0.32, p.y + 0.32, 0, i2c ? zb - 3.2 : zb + 1.6, C.gold, to)); });
      if (i2c) {
        // the backpack (PCF8574) soldered under the module's own 16-pin header, its pins bent out to the 4-pin header
        const b = fp.silk[2];
        out.push(box(b.x, -9.5, o.x + 42, 9.5, zb - 4.8, zb - 3.2, [0.08, 0.08, 0.09], to), box(o.x + 10, -3, o.x + 17, 3, zb - 6.6, zb - 4.8, [0.15, 0.3, 0.85], to));
      }
      if (md.kind === "led") {
        // an LED module: its PCB (the MAX7219's blue, Adafruit's black), the matrix blocks or the digit displays on it,
        // black with a dark red face
        out.push(box(o.x, o.y, o.x + o.w, o.y + o.h, zb, zt, md.ctl === "max7219" ? [0.08, 0.22, 0.5] : [0.06, 0.06, 0.07], to));
        const blocks = md.chips > 1 ? md.chips : md.digits === 8 ? 2 : 1, bw = va.w / blocks, hz = md.digits ? 8 : 7;
        for (let k = 0; k < blocks; k++) {
          const bx = va.x + k * bw;
          out.push(box(bx + 0.15, va.y, bx + bw - 0.15, va.y + va.h, zt, zt + hz - 0.1, [0.05, 0.05, 0.05], to), box(bx + 0.6, va.y + 0.6, bx + bw - 0.6, va.y + va.h - 0.6, zt + hz - 0.1, zt + hz, [0.3, 0.05, 0.04], to));
        }
      } else {
      out.push(box(o.x, o.y, o.x + o.w, o.y + o.h, zb, zt, md.oled || md.ctl === "pcd8544" ? [0.1, 0.22, 0.55] : [0.06, 0.38, 0.18], to));
      if (md.oled) {
        out.push(box(va.x - 1.5, va.y - 1.2, va.x + va.w + 1.5, va.y + va.h + 3, zt, zt + 1.4, glass, to, { glass: true }));
      } else {
        const fx0 = Math.max(o.x + 1, va.x - 5), fx1 = Math.min(o.x + o.w - 1, va.x + va.w + 5), fy0 = Math.max(o.y + 5, va.y - 5), fy1 = Math.min(o.y + o.h - 1, va.y + va.h + 5);
        out.push(box(fx0, fy0, fx1, fy1, zt, zt + (md.ctl === "pcd8544" ? 3 : 7), C.metal, to), box(va.x, va.y, va.x + va.w, va.y + va.h, zt, zt + (md.ctl === "pcd8544" ? 3.1 : 7.1), glass, to, { glass: true }));
      }
      }
    } else if (fp.mcu && fp.smd) {
      // a radio module soldered down: its small board, the shield can, the antenna end left bare
      const r = fp.silk[0];
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, 0, 0.8, [0.08, 0.08, 0.09], to), box(r.x + 1, r.y + 7, r.x + r.w - 1, r.y + r.h - 1.2, 0.8, 3.1, C.metal, to));
    } else if (fp.mcu) {
      // a microcontroller board on header sockets: the sockets (8.5 mm), the board's pins, its PCB, and on it
      // the chip (or the radio module under its can), the USB socket, the power jack
      const r = fp.silk[0], zs = 8.5, zb = 11, zt = zb + 1.6, id = fp.mcu, unoForm = /^(uno|leonardo|unor4|mega)$/.test(id), esp = id === "esp32";
      const pcb = id === "uno" || id === "mega" || id === "leonardo" ? [0, 0.42, 0.47] : id === "unor4" ? [0.05, 0.3, 0.5] : id === "pico" ? [0.05, 0.35, 0.15] : /^(nano|micro|promini|d1mini)$/.test(id) ? [0.08, 0.2, 0.5] : [0.1, 0.1, 0.11];
      // the socket strips: the pads in runs of three or more along x, the rest in runs along y, 2.54 mm apart
      const strip = run => { const a = run[0], b = run[run.length - 1]; out.push(box(Math.min(a.x, b.x) - 1.27, Math.min(a.y, b.y) - 1.27, Math.max(a.x, b.x) + 1.27, Math.max(a.y, b.y) + 1.27, 0, zs, C.black, to)); };
      const runs = (list, u, v, least) => {
        const rows = new Map(), rest = [];
        list.forEach(p => { const k = p[v].toFixed(2); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(p); });
        rows.forEach(row => {
          row.sort((a, b) => a[u] - b[u]);
          let run = [row[0]];
          const flush = () => { if (run.length >= least) strip(run); else rest.push(...run); };
          for (let i = 1; i < row.length; i++) { if (Math.abs(row[i][u] - run[run.length - 1][u] - 2.54) > 0.05) { flush(); run = []; } run.push(row[i]); }
          flush();
        });
        return rest;
      };
      runs(runs(pads, "x", "y", 3), "y", "x", 1);
      pads.forEach(p => { lead(p.x, p.y, 0.5); out.push(box(p.x - 0.32, p.y - 0.32, p.x + 0.32, p.y + 0.32, zs, zb, C.gold, to)); });
      out.push(box(r.x, r.y, r.x + r.w, r.y + r.h, zb, zt, pcb, to));
      if (unoForm) {
        // the UNO's board: the chip (the R3's in its DIP socket), the USB socket, the barrel jack, the capacitors
        const x0 = r.x + 34.29;      // the left end's parts keep their place on the longer Mega
        if (id === "uno") out.push(box(x0 - 1, 7, x0 + 35, 15.5, zt, zt + 4.2, C.black, to), box(x0, 8, x0 + 34, 14.5, zt + 4.2, zt + 7.6, [0.14, 0.14, 0.15], to));
        else { const cx = id === "mega" ? 8 : x0 + 8, h = id === "mega" ? 8 : id === "unor4" ? 5 : 3.8; out.push(box(cx - h, 4 - h, cx + h, 4 + h, zt, zt + 1.2, C.black, to)); }
        if (id === "leonardo" || id === "unor4") out.push(box(x0 - 35.8, -15.1 + (id === "unor4" ? 0 : 0.5), x0 - 28.3, -6.6 - (id === "unor4" ? 0 : 0.5), zt, zt + 3.2, C.metal, to));
        else out.push(box(x0 - 40.6, -17.1, x0 - 24.6, -5.1, zt, zt + 11, C.metal, to));
        out.push(box(x0 - 36.2, 14.3, x0 - 22.7, 23.3, zt, zt + 11, C.black, to));
        out.push(cylZ(x0 - 14, 17, 3.2, zt, zt + 5.5, C.ecapTop, to), cylZ(x0 - 6, 17, 3.2, zt, zt + 5.5, C.ecapTop, to), box(x0 - 16, -2, x0 - 5, 2.6, zt, zt + 3.5, C.metal, to));
      } else if (esp) {
        // the WROOM module: its shield can, the antenna end over the board's top edge; USB, the two buttons
        out.push(box(-9, r.y - 6, 9, r.y + 19.5, zt, zt + 0.8, [0.08, 0.08, 0.09], to), box(-8, r.y + 1.5, 8, r.y + 18.5, zt + 0.8, zt + 3.1, C.metal, to));
        out.push(box(-3.8, r.y + r.h - 5.6, 3.8, r.y + r.h + 0.4, zt, zt + 2.6, C.metal, to), box(-10.5, r.y + r.h - 5, -7, r.y + r.h - 1.5, zt, zt + 1.6, C.metal, to), box(7, r.y + r.h - 5, 10.5, r.y + r.h - 1.5, zt, zt + 1.6, C.metal, to));
      } else if (id === "nano") {
        // the Nano: the ATmega328P (TQFP) in the middle, the mini-USB socket at the top, the reset button
        out.push(box(-3.5, -2, 3.5, 5, zt, zt + 1.2, C.black, to), box(-3.9, r.y - 1.5, 3.9, r.y + 7.5, zt, zt + 3.9, C.metal, to), box(-1.7, 9, 1.7, 12.4, zt, zt + 2, C.metal, to));
      } else {
        // the other boards, from their footprint's list: the chip, a radio module (its board, then its can), sockets, buttons
        (fp.body || []).forEach(q => {
          const [x1, y1, x2, y2] = q.box;
          if (q.k === "can") { const m = q.base; out.push(box(m[0], m[1], m[2], m[3], zt, zt + 0.8, [0.08, 0.08, 0.09], to), box(x1, y1, x2, y2, zt + 0.8, zt + 0.8 + q.h, C.metal, to)); }
          else out.push(box(x1, y1, x2, y2, zt, zt + q.h, q.k === "chip" ? C.black : C.metal, to));
        });
      }
    } else if (name === "TOROID-T37" || name === "TOROID-T50") {
      // the ring lying flat (iron powder red, ferrite grey), its leads down at the pads
      const big = name === "TOROID-T50", ro = big ? 6.35 : 4.75, ri = big ? 3.85 : 2.6, h = big ? 4.83 : 3.25;
      out.push(tubeZ(0, 0, ro, ri, 0.5, 0.5 + h, [0.62, 0.16, 0.14], to));
      pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "SOT-143") {
      out.push(box(-1.45, -0.65, 1.45, 0.65, 0.05, 1.0, C.black, to));
    } else if (name === "MICRO-X") {
      // the small round plastic body with its four flat leads out to the pads
      out.push(cylZ(0, 0, 1.0, 0.05, 1.4, C.black, to));
      [[-1.9, 0, -0.8, 0], [1.9, 0, 0.8, 0], [0, -1.9, 0, -0.8], [0, 1.9, 0, 0.8]].forEach(([x1, y1, x2, y2]) => out.push(box(Math.min(x1, x2) - (x1 === x2 ? 0.25 : 0), Math.min(y1, y2) - (y1 === y2 ? 0.25 : 0), Math.max(x1, x2) + (x1 === x2 ? 0.25 : 0), Math.max(y1, y2) + (y1 === y2 ? 0.25 : 0), 0, 0.12, C.lead, to)));
    } else if (name === "CD636") {
      // the mixer's square plastic case over its six pads
      out.push(box(-3.45, -3.9, 3.45, 3.9, 0.1, 3.8, [0.85, 0.85, 0.82], to));
    } else if (name === "DGMOS-X4") {
      // the round body over its four leads
      out.push(cylZ(0, 0, 3.6, 0.8, 3.8, C.black, to)); pads.forEach(p => lead(p.x, p.y, 0.8));
    } else if (name === "RFX-4" || name === "RFX-5") {
      // the small case with its leads
      out.push(box(-4.6, -4, 4.6, 4, 0.4, 5.2, C.black, to)); pads.forEach(p => lead(p.x, p.y, 0.4));
    } else if (name === "CERFIL-SIP3") {
      // the flat moulded body standing on its three leads
      out.push(box(-3.5, -1.7, 3.5, 1.7, 0.5, 7, [0.2, 0.3, 0.55], to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "SMA-EDGE") {
      // the flange at the board's edge, the barrel out past it, the centre pin on its pad
      out.push(box(-3.15, 2.6, 3.15, 3.6, 0, 6.35, C.metal, to), cylY(0, 3.2, 3.15, 3.6, 9.9, C.metal, to), box(-0.4, -1.8, 0.4, 2.6, 0, 0.4, C.metal, to));
    } else if (name === "BNC-RA" || name === "F-RA") {
      // the square housing on the board and the round barrel to the front
      const bnc = name === "BNC-RA", r = fp.silk.find(s => s.t === "rect"), hb = bnc ? 12 : 10.5, front = r.y + (bnc ? 12 : 10);
      out.push(box(r.x, r.y, r.x + r.w, front, 0, hb, bnc ? C.metal : C.black, to), cylY(0, hb / 2, bnc ? 4.8 : 4.75, front, r.y + r.h, C.metal, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    } else if (name === "UFL") {
      out.push(box(-1.5, -1.5, 1.5, 1.5, 0, 0.3, C.black, to), cylZ(0, 0, 1.0, 0.3, 1.25, C.metal, to));
    } else if (name === "TRIMCAP-5MM") {
      // the small square body with the round rotor and its slot on top
      out.push(box(-2.5, -2.4, 2.5, 2.4, 0.3, 2.6, C.black, to), cylZ(0, 0, 1.8, 2.6, 3.0, C.ceramic, to), box(-1.4, -0.25, 1.4, 0.25, 3.0, 3.05, C.black, to));
      pads.forEach(p => lead(p.x, p.y, 0.3));
    } else if (name === "OPT-T10") {
      // the black socket housing, 10 mm tall, its square fibre opening on the far face (a dark recess), on its leads
      out.push(box(-4.85, -11.8, 4.85, 1.7, 0, 10, C.black, to), box(-1.8, -11.85, 1.8, -10.8, 3.2, 6.8, C.generic, to));
      pads.forEach(p => lead(p.x, p.y, 0));
    } else if (name === "XTAL-HC49S") {
      // the low can: a metal box with round ends, 3.5 mm tall, on its two leads
      out.push(box(-3.2, -2.3, 3.2, 2.3, 0.3, 3.8, C.metal, to), cylZ(-3.2, 0, 2.3, 0.3, 3.8, C.metal, to), cylZ(3.2, 0, 2.3, 0.3, 3.8, C.metal, to));
      pads.forEach(p => lead(p.x, p.y, 0.3));
    } else if (name === "XTAL-3X8") {
      // the cylinder laid flat beyond its leads
      out.push(cylY(0, 1.6, 1.5, -10, -2, C.metal, to));
      pads.forEach(p => { lead(p.x, p.y, 1.6); out.push(box(p.x - 0.15, -2, p.x + 0.15, p.y, 1.45, 1.75, C.lead, to)); });
    } else if (/^DIP-\d+$|-DIP\d+$/.test(name)) {
      // the moulded body (7.62 mm row pitch: 6.35 mm wide, 3.3 mm thick) standing on its leads
      const r = fp.silk.find(q => q.t === "rect");
      // each lead up beside the body and in at the paddle's height; the frame's own lead (the one nearest the middle) joined to the paddle by its finger
      const cy = r.y + r.h / 2, pz = 1.9, fl = pads.filter(p => p.x > 0).sort((a, b) => Math.abs(a.y - cy) - Math.abs(b.y - cy))[0];
      out.push(...moulded([-3.2, r.y, 0.5, 3.2, r.y + r.h, 3.8], 3, Math.min(r.h - 2, 5), pz, Math.min(2, r.h - 3), to, null, fl ? [1.5, fl.y - 0.25, 3.2, fl.y + 0.25] : null));
      pads.forEach(p => { const sg = Math.sign(p.x); lead(p.x, p.y, 1); out.push(box(Math.min(p.x - 0.3, p.x + 0.3), p.y - 0.25, Math.max(p.x - 0.3, p.x + 0.3), p.y + 0.25, 1, pz + 0.15, C.lead, to), box(Math.min(sg * 3.2, p.x - sg * 0.3), p.y - 0.25, Math.max(sg * 3.2, p.x - sg * 0.3), p.y + 0.25, pz, pz + 0.15, C.lead, to)); });
    } else if (/^SIP-\d+$/.test(name)) {
      // the moulded body standing on its row of leads (a THAT 2180: 3 mm thick, 6.5 mm tall)
      const r = fp.silk.find(q => q.t === "rect");
      out.push(box(r.x, -1.5, r.x + r.w, 1.5, 1.5, 8, C.black, to)); pads.forEach(p => lead(p.x, p.y, 1.5));
    } else if (fp.smd) {
      smdBody(g, fp, out, to);
    } else if (/^WIRE-/.test(name)) {
      pads.forEach((p, i) => out.push(cylZ(p.x, p.y, 0.8, 0, 8, i % 2 ? C.wireBlack : C.wireRed, to)));
    } else {
      const b = fp.box; out.push(box(b[0], b[1], b[2], b[3], 0, 5, C.generic, to)); pads.forEach(p => lead(p.x, p.y, 0.5));
    }
    const res = out.filter(Boolean);
    res.forEach((s, i) => { s.ref = g.ref; s.name = `${g.ref}${res.length > 1 ? "-" + (i + 1) : ""}`; if (!s.mat || !MATERIALS[s.mat]) s.mat = matKey(s.color, g.type); });
    // where the part makes its heat: its die, winding or bulb where drawn, else every body but its leads and pins
    if (!res.some(s => s.heat)) res.forEach(s => { if (s.mat !== "lead" && s.mat !== "gold" && !s.inner) s.heat = true; });
    return res;
  }

  // Surface-mount bodies, standing on the board's surface (z = 0) between their pads
  function smdBody(g, fp, out, to) {
    const D = B().FPDATA, name = fp.name, pads = fp.pads;
    let m;
    if ((m = /^(CHIP|LED)-(\d{4})$/.exec(name))) {
      // a chip: the body between two tinned end caps; a resistor black on top, a capacitor tan, an LED a clear lens
      const [L, W, H] = D.CHIPS[m[2]], e = Math.min(0.5, L * 0.2), led = m[1] === "LED";
      const col = led ? C.ceramic : g.type === "resistor" ? C.black : g.type === "inductor" ? C.core : C.chipCap;
      out.push(box(-L / 2 + e, -W / 2, L / 2 - e, W / 2, 0, H, col, to), box(-L / 2, -W / 2, -L / 2 + e, W / 2, 0, H, C.metal, to), box(L / 2 - e, -W / 2, L / 2, W / 2, 0, H, C.metal, to));
      if (led) out.push(box(-L / 2 + e, -W / 2 + 0.1, L / 2 - e, W / 2 - 0.1, H, H + 0.25, C.led, to, { alpha: 0.75 }));
    } else if (name === "ANT-3216") {
      // a ceramic chip, its feed mark on top toward pad 1
      out.push(box(-1.1, -0.8, 1.1, 0.8, 0, 1.3, C.ceramic, to), box(-1.6, -0.8, -1.1, 0.8, 0, 1.3, C.metal, to), box(1.1, -0.8, 1.6, 0.8, 0, 1.3, C.metal, to), box(-1.1, -0.2, -0.4, 0.2, 1.3, 1.32, C.chipCap, to));
    } else if (D.SMD_DIODES[name]) {
      const [L, W, H] = D.SMD_DIODES[name];
      if (name === "MINIMELF") out.push(cylX(0, W / 2, W / 2, -L / 2, L / 2, C.glassRed, to), cylX(0, W / 2 + 0.02, W / 2 + 0.02, -L / 2, -L / 2 + 0.6, C.diode, to));
      else {
        out.push(box(-L / 2, -W / 2, L / 2, W / 2, 0.1, H, C.black, to), box(-L / 2 + 0.3, -W / 2, -L / 2 + 0.3 + L * 0.12, W / 2, H, H + 0.02, C.band, to));
        // the terminals: from under the body's end out over the pad
        pads.forEach(p => { const sg = Math.sign(p.x), a = sg * (L / 2 - 0.6), b = p.x + sg * Math.max(0.3, p.w / 2 - 0.3), hw = Math.min(W, p.h) / 2 * 0.7; out.push(box(Math.min(a, b), -hw, Math.max(a, b), hw, 0, 0.15, C.lead, to)); });
      }
    } else if ((m = /^CP-SMD-D([\d.]+)$/.exec(name))) {
      const d = +m[1], H = D.SMD_ECAP[m[1]][3], b = d / 2 + 0.15, r = d / 2;
      out.push(...ecapBody(r, 1, H - 0.3, C.metal, "alBare", to), box(-b, -b, b, b, 0, 1, C.black, to, { cover: ["z2"] }), cylZ(0, 0, r * 0.94, H - 0.3, H, C.ecapTop, to, { cover: ["z1"] }));
      pads.forEach(p => out.push(box(p.x - Math.sign(p.x) * 0.3 - 0.6, -0.35, p.x - Math.sign(p.x) * 0.3 + 0.6, 0.35, 0, 0.1, C.lead, to)));
    } else if ((m = /^SOT-23-/.exec(name))) {
      // the lone lead's side carries the paddle (the collector, the drain): its finger out to that lead
      const up = pads.filter(p => p.y < 0), fl = up.length === 1 ? up[0] : pads.filter(p => p.y > 0)[0], fs = fl ? Math.sign(fl.y) : 1;
      out.push(...moulded([-1.45, -0.65, 0.1, 1.45, 0.65, 1.0], 1.2, 0.8, 0.4, 0.5, to, null, fl ? [fl.x - 0.2, fs < 0 ? -0.65 : 0.4, fl.x + 0.2, fs < 0 ? -0.4 : 0.65] : null));
      pads.forEach(p => { const sg = Math.sign(p.y); out.push(box(p.x - 0.2, Math.min(p.y, sg * 0.65), p.x + 0.2, Math.max(p.y, sg * 0.65), 0, 0.12, C.lead, to), box(p.x - 0.2, Math.min(sg * 0.65, sg * 0.85), p.x + 0.2, Math.max(sg * 0.65, sg * 0.85), 0.12, 0.55, C.lead, to)); });
    } else if ((m = /^(SOT-89|SOT-223|DPAK|D2PAK)-/.exec(name))) {
      const T = D.TABBED[m[1]], [L, W, H] = T.body, yb = T.py - T.ph / 2 - 0.3, y0 = yb - W;
      // the tab, soldered flat under and behind the body, the die on it inside the moulding; the leads out of the body's front
      // the frame runs on under the moulding past its middle (it carries the die there), so the die's heat reaches the
      // soldered tab and the board through copper, as in the real part, not through the epoxy
      const ty0 = T.ty - T.th / 2 + 0.2, ty1 = Math.min(yb - 0.5, Math.max(T.ty + T.th / 2 - 0.2, (y0 + yb) / 2 + 0.9)), a = Math.max(y0, ty0), b = Math.min(yb, ty1);
      const most = Math.min(b - a - 0.4, T.tw - 1, L - 0.6), dw = most > 0.4 ? dieSide(g, { "SOT-89": 1.2, "SOT-223": 1.8, DPAK: 2.5, D2PAK: 3.5 }[m[1]], most) : 0, cy = (a + b) / 2;
      const die = dw > 0.3 ? [-dw / 2, cy - dw / 2, 0.15, dw / 2, cy + dw / 2, 0.15 + DIE_T] : null;
      if (die) out.push(...boxAround([-L / 2, y0, 0.15, L / 2, yb, H], die, C.black, to, null, ["z1"]));
      else out.push(box(-L / 2, y0, L / 2, yb, 0.15, H, C.black, to, { cover: ["z1"] }));
      out.push(box(-T.tw / 2 + 0.3, ty0, T.tw / 2 - 0.3, ty1, 0, 0.15, C.metal, to, { mat: "tab", main: true }));
      if (die) out.push(box(die[0], die[1], die[3], die[4], die[2], die[5], C.die, to, DIE));
      pads.slice(0, T.pins).forEach(p => out.push(box(p.x - 0.3, yb, p.x + 0.3, p.y + T.ph / 2 - 0.3, 0, 0.15, C.lead, to)));
    } else if ((m = /^SOIC-(\d+)(W?)$/.exec(name))) {
      // (W: the wide body, 7.5 mm, 2.35 mm tall)
      const n = +m[1], wide = !!m[2], hw = wide ? 3.75 : 1.95, L = (n / 2 - 1) * 1.27 + (wide ? 1.4 : 1.1) + 0.6, H = wide ? 2.35 : 1.6;
      const fl = pads.filter(p => p.x > 0).sort((a, b) => Math.abs(a.y) - Math.abs(b.y))[0];
      out.push(...moulded([-hw, -L / 2, 0.15, hw, L / 2, H], wide ? 3 : 2.4, Math.min(L - 0.8, wide ? 4 : 3), 0.6, Math.min(1.6, L - 1.2), to, null, fl ? [wide ? 1.5 : 1.2, fl.y - 0.2, hw, fl.y + 0.2] : null));
      // gull-wing leads: the foot on the pad, up beside the body to the paddle's height (the frame's own lead meets its finger there)
      pads.forEach(p => { const sg = Math.sign(p.x); out.push(box(Math.min(p.x, sg * hw), p.y - 0.2, Math.max(p.x, sg * hw) - sg * 0.2, p.y + 0.2, 0, 0.15, C.lead, to), box(Math.min(sg * hw, sg * (hw + 0.2)), p.y - 0.2, Math.max(sg * hw, sg * (hw + 0.2)), p.y + 0.2, 0.15, 0.75, C.lead, to)); });
    } else if ((m = /^HTSSOP-(32|44|56)/.exec(name))) {
      // a PowerPAD TSSOP: 6.1 mm wide, 1.1 mm tall; the pad up (no "-EP") shows as metal on top
      const n = +m[1], L = n === 32 ? 11 : 14, sig = pads.filter(p => p.name !== "EP");
      out.push(box(-3.05, -L / 2, 3.05, L / 2, 0.1, 1.1, C.black, to));
      if (!/-EP$/.test(name)) out.push(box(-1.8, -L / 2 + 1.5, 1.8, L / 2 - 1.5, 1.1, 1.13, C.metal, to));
      sig.forEach(p => { const sg = Math.sign(p.x); out.push(box(Math.min(p.x, sg * 3.05), p.y - 0.12, Math.max(p.x, sg * 3.05), p.y + 0.12, 0, 0.12, C.lead, to)); });
    } else if ((m = /^(SSOP-24|SSOP-28|HTSSOP-16-EP|HTSSOP-24-EP|HSOP-8-EP|MPSO-30)$/.exec(name))) {
      // the motor drivers' small-outline packages: body half-width, half-length and height (mm), gull-wing leads out to the pads
      const [hw, hl, H] = { "SSOP-24": [2.8, 3.9, 1.5], "SSOP-28": [2.65, 5.1, 1.75], "HTSSOP-16-EP": [2.2, 2.5, 1.1], "HTSSOP-24-EP": [2.2, 3.9, 1.1], "HSOP-8-EP": [1.95, 2.45, 1.6], "MPSO-30": [8.0, 8.6, 2.35] }[m[1]];
      const sig = pads.filter(p => !/^(EP|VCC|OUTA|OUTB)$/.test(p.name)), lw = m[1] === "MPSO-30" ? 0.25 : m[1] === "HSOP-8-EP" ? 0.2 : 0.12;
      out.push(box(-hw, -hl, hw, hl, 0.1, H, C.black, to));
      sig.forEach(p => { const sg = Math.sign(p.x); out.push(box(Math.min(p.x, sg * hw), p.y - lw, Math.max(p.x, sg * hw), p.y + lw, 0, 0.12, C.lead, to)); });
    } else if (name === "QFN-30-EP") {
      // a 5 × 3 mm QFN, 0.75 mm tall: the terminals show as metal at the body's edge, the pad under it
      out.push(box(-2.5, -1.5, 2.5, 1.5, 0.02, 0.75, C.black, to));
      pads.filter(p => p.name !== "EP").forEach(p => { const v = Math.abs(p.y) > 1.2; out.push(v ? box(p.x - 0.1, Math.sign(p.y) * 1.15, p.x + 0.1, Math.sign(p.y) * 1.52, 0, 0.2, C.lead, to) : box(Math.sign(p.x) * 2.15, p.y - 0.1, Math.sign(p.x) * 2.52, p.y + 0.1, 0, 0.2, C.lead, to)); });
    } else if (name === "LQFP-48") {
      // a 7 × 7 mm LQFP, 1.6 mm tall: gull-wing leads on all four sides out to the pads
      out.push(box(-3.5, -3.5, 3.5, 3.5, 0.1, 1.6, C.black, to));
      pads.forEach(p => { const v = Math.abs(p.y) > Math.abs(p.x), sg = Math.sign(v ? p.y : p.x); out.push(v ? box(p.x - 0.11, Math.min(p.y, sg * 3.5), p.x + 0.11, Math.max(p.y, sg * 3.5), 0, 0.12, C.lead, to) : box(Math.min(p.x, sg * 3.5), p.y - 0.11, Math.max(p.x, sg * 3.5), p.y + 0.11, 0, 0.12, C.lead, to)); });
    } else if (name === "TO-263-7" || name === "TO-263-5") {
      // D²PAK-7 / -5: the moulding over the tab, the tab's metal behind it and soldered under it, the leads out of the front
      out.push(box(-4.95, -6.4, 4.95, 2.8, 0.15, 4.4, C.black, to, { cover: ["z1"] }));
      out.push(box(-4.0, -7.4, 4.0, 1.5, 0, 0.15, C.metal, to, { mat: "tab", main: true }), box(-3.3, -7.4, 3.3, -6.4, 0.15, 1.45, C.metal, to));
      pads.filter(p => p.name !== "TAB").forEach(p => out.push(box(p.x - 0.3, 2.8, p.x + 0.3, p.y + 1.7, 0, 0.15, C.lead, to)));
    } else if (name === "TRIM-TC33") {
      out.push(box(-1.9, -1.8, 1.9, 1.8, 0, 1.2, C.trim, to), cylZ(0, 0, 1.2, 1.2, 1.9, C.ceramic, to));
    } else {
      const b = fp.box; out.push(box(b[0] + 0.25, b[1] + 0.25, b[2] - 0.25, b[3] - 0.25, 0, 1, C.generic, to));
    }
  }

  // ---------------------------------------------------------------------------
  // The board: the outline extruded to its thickness, with every drilled hole through it
  // ---------------------------------------------------------------------------
  function boardSolid(board, model, keep) {
    const o = board.outline, t = board.stackup.thickness || 1.6, R = board.rules;
    let ring = B().outlinePoly(o, 0).map(([x, y]) => [x, -y]);
    const area = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    if (area < 0) ring = ring.reverse();                       // counter-clockwise seen from above
    ring = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
    let holes = [];
    model.pads.forEach(p => { if (keep.has(p.part) && !p.smd && B().edgeDist(p.x, p.y, o) > p.drill / 2) holes.push([p.x, p.y, p.drill / 2]); });
    board.vias.forEach(v => holes.push([v.x, v.y, (v.drill || R.viaDrill) / 2]));
    (board.holes || []).forEach(h => holes.push([h.x, h.y, h.d / 2]));
    (model.holes || []).forEach(h => { if (keep.has(h.part)) holes.push([h.x, h.y, h.d / 2]); });
    // a board with a shape of its own: a hole that breaks through the edge or into a cut-out is left out
    // (a solid cannot have it), and the cut-outs are openings through the board like the holes
    const OL = root.BoardOutline, shaped = !!(OL && OL.isShape(o)), cuts = shaped ? OL.polys(o, 0.02).slice(1) : [];
    if (shaped) holes = holes.filter(([x, y, r]) => OL.dist(o, x, y) > r + 0.01);
    const V = [], F = [], n = ring.length;
    ring.forEach(([x, y]) => V.push([x, y, 0])); ring.forEach(([x, y]) => V.push([x, y, t]));
    const topLoops = [ring.map((_, i) => n + i)], botLoops = [ring.map((_, i) => i)];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = ring[i], b = ring[j]; F.push(face(V, [[i, j, n + j, n + i]], [b[1] - a[1], a[0] - b[0], 0])); }
    holes.forEach(([x, y, r]) => {
      const k = sides(r), c = circle(r, k), base = V.length;
      c.forEach(([u, v]) => V.push([x + u, -y + v, 0])); c.forEach(([u, v]) => V.push([x + u, -y + v, t]));
      botLoops.push(c.map((_, i) => base + i)); topLoops.push(c.map((_, i) => base + k + i));
      for (let i = 0; i < k; i++) {
        const j = (i + 1) % k, q = [base + i, base + j, base + k + j, base + k + i], f = face(V, [q], sub([x, -y, t / 2], avg(q.map(e => V[e]))));
        f.vn = f.loops[0].map(e => unit([x - V[e][0], -y - V[e][1], 0])); F.push(f);
      }
    });
    cuts.forEach(pl => {
      // counter-clockwise seen from above (as the edge), its walls facing into the opening
      let c = pl.map(([x, y]) => [x, -y]); if (c.reduce((a, p, i) => { const q = c[(i + 1) % c.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) c = c.reverse();
      const k = c.length, base = V.length;
      c.forEach(([x, y]) => V.push([x, y, 0])); c.forEach(([x, y]) => V.push([x, y, t]));
      botLoops.push(c.map((_, i) => base + i)); topLoops.push(c.map((_, i) => base + k + i));
      for (let i = 0; i < k; i++) { const j = (i + 1) % k, a = c[i], b = c[j]; F.push(face(V, [[base + i, base + j, base + k + j, base + k + i]], [a[1] - b[1], b[0] - a[0], 0])); }
    });
    F.push(face(V, topLoops, [0, 0, 1]), face(V, botLoops, [0, 0, -1]));
    // the true shape for STEP: the outline's straight sides and quarter-circle corners (counter-clockwise
    // seen from above, world y = -board y), and the holes as circles
    const Rc = Math.max(0, Math.min(o.r || 0, o.w / 2, o.h / 2)), W = o.w, H = o.h, outer = [];
    const corner = (p, c) => { if (Rc > 1e-6) outer.push({ p, c, r: Rc }); };
    const line = p => outer.push({ p });
    line([Rc, -H]); corner([W - Rc, -H], [W - Rc, -H + Rc]); line([W, -H + Rc]); corner([W, -Rc], [W - Rc, -Rc]);
    line([W - Rc, 0]); corner([Rc, 0], [Rc, -Rc]); line([0, -Rc]); corner([0, -H + Rc], [Rc, -H + Rc]);
    let segs = outer.filter((s, i) => { const q = outer[(i + 1) % outer.length].p; return s.c || Math.hypot(s.p[0] - q[0], s.p[1] - q[1]) > 1e-6; });
    const rh = holes.map(([x, y, r]) => ({ c: [x, -y], r }));
    if (shaped) {
      // its own lines and arcs: every loop counter-clockwise in the world (y turned over). The edge runs
      // the other way round there, so it is walked backwards; a cut-out already runs that way
      const loops = o.shape.map((l, li) => {
        const S = OL.loopSegs(l);
        return li ? S.map(q => (q.t === "A" ? { p: [q.x1, -q.y1], c: [q.cx, -q.cy], r: q.r, cw: q.sw > 0 } : { p: [q.x1, -q.y1] }))
          : S.slice().reverse().map(q => (q.t === "A" ? { p: [q.x2, -q.y2], c: [q.cx, -q.cy], r: q.r, cw: q.sw < 0 } : { p: [q.x2, -q.y2] }));
      });
      segs = loops[0]; loops.slice(1).forEach(l => rh.push({ segs: l }));
    }
    const round = { o: [0, 0, 0], a: [0, 0, 1], x: [1, 0, 0], h: t, outer: segs, holes: rh };
    return { name: "Board", ref: "", color: C.board, alpha: 1, verts: V, faces: F, board: true, uv: { w: o.w, h: o.h }, round };
  }

  /** The whole board in 3D: { board, bodies } (opts.tubes: draw the valves on their sockets) */
  function scene(board, model, opts) {
    opts = opts || {};
    const keep = root.BoardFab ? root.BoardFab.placedParts(board, model) : new Set(model.parts.map(g => g.key)), t = board.stackup.thickness || 1.6;
    const bodies = [];
    // each part with its solder joints (opts.joints false: without them)
    if (opts.parts !== false) model.parts.forEach(g => { if (!g.place || !g.fp || !keep.has(g.key)) return; const sol = partBodies(g, t, opts); bodies.push(...sol); if (opts.joints !== false) bodies.push(...solderJoints(g, sol, t).map((s, i) => Object.assign(s, { ref: g.ref, name: `${g.ref}-solder-${i + 1}` }))); });
    return { board: boardSolid(board, model, keep), bodies, t };
  }

  // ---------------------------------------------------------------------------
  // STEP AP214 (ISO 10303-21): each solid a MANIFOLD_SOLID_BREP of ADVANCED_FACEs whose edges are
  // shared (each edge used once in each direction), coloured with STYLED_ITEMs; round solids and the
  // board with true circles and cylinders, the rest planar
  // ---------------------------------------------------------------------------
  function step(sc, meta) {
    const L = [];
    let id = 0;
    const E = s => { L.push(`#${++id}=${s};`); return `#${id}`; };
    const R = v => { let s = (Math.abs(v) < 5e-7 ? 0 : +v.toFixed(6)).toString(); if (!/[.eE]/.test(s)) s += "."; return s; };
    const str = t => `'${String(t || "").replace(/[^\x20-\x7e]/g, "?").replace(/'/g, "''")}'`;
    const pt = p => E(`CARTESIAN_POINT('',(${p.map(R).join(",")}))`), dir = d => E(`DIRECTION('',(${d.map(R).join(",")}))`);
    const title = (meta && meta.title) || "board";
    const ctxApp = E("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
    E(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ctxApp})`);
    const pc = E(`PRODUCT_CONTEXT('',${ctxApp},'mechanical')`);
    const prod = E(`PRODUCT(${str(title)},${str(title)},'',(${pc}))`);
    E(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${prod}))`);
    const pdf = E(`PRODUCT_DEFINITION_FORMATION('','',${prod})`), pdc = E(`PRODUCT_DEFINITION_CONTEXT('part definition',${ctxApp},'design')`);
    const pd = E(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`), pds = E(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
    const mm = E("( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )"), rad = E("( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )"), sr = E("( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )");
    const unc = E(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),${mm},'distance_accuracy_value','confusion accuracy')`);
    const ctx = E(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
    const origin = E(`AXIS2_PLACEMENT_3D('',${pt([0, 0, 0])},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
    const solids = [], styles = [], styleCache = new Map();
    const style = (c, alpha) => {
      const k = c.join(",") + "/" + (alpha || 1); if (styleCache.has(k)) return styleCache.get(k);
      const col = E(`COLOUR_RGB('',${c.map(R).join(",")})`), fill = E(`FILL_AREA_STYLE('',(${E(`FILL_AREA_STYLE_COLOUR('',${col})`)}))`);
      const parts = [E(`SURFACE_STYLE_FILL_AREA(${fill})`)]; if (alpha < 1) parts.push(E(`SURFACE_STYLE_TRANSPARENT(${R(1 - alpha)})`));
      const psa = E(`PRESENTATION_STYLE_ASSIGNMENT((${E(`SURFACE_STYLE_USAGE(.BOTH.,${E(`SURFACE_SIDE_STYLE('',(${parts.join(",")}))`)})`)}))`);
      styleCache.set(k, psa); return psa;
    };
    // a solid with its true shape: a profile extruded along a (o: base point, a: axis, x: u direction,
    // h: length). outer: segments CCW about a, each { p: [u, v] start, c?: [u, v] arc centre, r } (a
    // line or a counter-clockwise arc to the next start; one arc whose end is its start: a full circle);
    // holes: circles { c, r }. Lines become PLANEs, arcs CYLINDRICAL_SURFACEs, the ends PLANEs.
    const roundFaces = g => {
      const A = g.a, X = g.x, Y = [A[1] * X[2] - A[2] * X[1], A[2] * X[0] - A[0] * X[2], A[0] * X[1] - A[1] * X[0]];
      const at = ([u, v], w) => [0, 1, 2].map(k => g.o[k] + u * X[k] + v * Y[k] + w * A[k]);
      const vec = ([u, v]) => [0, 1, 2].map(k => u * X[k] + v * Y[k]);
      const place = (p, n, r) => E(`AXIS2_PLACEMENT_3D('',${pt(p)},${dir(n)},${dir(r)})`);
      const lineE = (va, vb, pa, pb) => { const d = sub(pb, pa); return E(`EDGE_CURVE('',${va},${vb},${E(`LINE('',${pt(pa)},${E(`VECTOR('',${dir(unit(d))},${R(Math.hypot(...d))})`)})`)},.T.)`); };
      // an arc turns counter-clockwise about the axis; a clockwise one (cw) is a circle about the axis turned over
      const arcE = (va, vb, c, r, w, cw) => E(`EDGE_CURVE('',${va},${vb},${E(`CIRCLE('',${place(at(c, w), cw ? A.map(v => -v) : A, X)},${R(r)})`)},.T.)`);
      const oe = (e, fw) => E(`ORIENTED_EDGE('',*,*,${e},${fw ? ".T." : ".F."})`);
      const bound = (edges, outer) => E(`${outer ? "FACE_OUTER_BOUND" : "FACE_BOUND"}('',${E(`EDGE_LOOP('',(${edges.join(",")}))`)},.T.)`);
      const faces = [], botHoles = [], topHoles = [];
      // one closed profile: its edges at both ends and its side faces (hole walls face the axis)
      const ring = (segs, hole) => {
        const n = segs.length, vb = segs.map(s => E(`VERTEX_POINT('',${pt(at(s.p, 0))})`)), vt = segs.map(s => E(`VERTEX_POINT('',${pt(at(s.p, g.h))})`));
        const up = segs.map((s, i) => lineE(vb[i], vt[i], at(s.p, 0), at(s.p, g.h)));
        const eb = [], et = [];
        segs.forEach((s, i) => {
          const j = (i + 1) % n, q = segs[j].p;
          eb.push(s.c ? arcE(vb[i], vb[j], s.c, s.r, 0, s.cw) : lineE(vb[i], vb[j], at(s.p, 0), at(q, 0)));
          et.push(s.c ? arcE(vt[i], vt[j], s.c, s.r, g.h, s.cw) : lineE(vt[i], vt[j], at(s.p, g.h), at(q, g.h)));
          // the loop turns counter-clockwise about the normal that looks away from the material: the other
          // way round on a hole's wall. The face keeps its surface's own normal (a plane's: to the right of
          // travel; a cylinder's: away from its axis) where that is the same one: on the outer profile's
          // lines and counter-clockwise arcs, and on a hole's clockwise arcs (a bulge of material into it)
          const same = s.c ? !!s.cw === hole : !hole;
          const loop = hole ? [oe(eb[i], false), oe(up[i], true), oe(et[i], true), oe(up[j], false)] : [oe(eb[i], true), oe(up[j], true), oe(et[i], false), oe(up[i], false)];
          let surf;
          if (s.c) surf = E(`CYLINDRICAL_SURFACE('',${place(at(s.c, 0), A, X)},${R(s.r)})`);
          else { const d = unit(vec([q[0] - s.p[0], q[1] - s.p[1]])), nrm = [d[1] * A[2] - d[2] * A[1], d[2] * A[0] - d[0] * A[2], d[0] * A[1] - d[1] * A[0]]; surf = E(`PLANE('',${place(at(s.p, 0), nrm, d)})`); }
          faces.push(E(`ADVANCED_FACE('',(${bound(loop, true)}),${surf},${same ? ".T." : ".F."})`));
        });
        return { eb, et };
      };
      const o = ring(g.outer, false);
      // a hole: a circle { c, r }, or any closed profile { segs } (counter-clockwise, like the outer one)
      g.holes.forEach(h => { const e = ring(h.segs || [{ p: [h.c[0] + h.r, h.c[1]], c: h.c, r: h.r }], true); botHoles.push(bound(e.eb.map(q => oe(q, true)), false)); topHoles.push(bound(e.et.map(q => oe(q, false)).reverse(), false)); });
      const bot = bound(o.eb.map(e => oe(e, false)).reverse(), true), top = bound(o.et.map(e => oe(e, true)), true);
      faces.push(E(`ADVANCED_FACE('',(${[bot].concat(botHoles).join(",")}),${E(`PLANE('',${place(g.o, A.map(c => -c), X)})`)},.T.)`));
      faces.push(E(`ADVANCED_FACE('',(${[top].concat(topHoles).join(",")}),${E(`PLANE('',${place(at([0, 0], g.h), A, X)})`)},.T.)`));
      return faces;
    };
    [sc.board].concat(sc.bodies).forEach(s => {
      if (s.round) {
        const solid = E(`MANIFOLD_SOLID_BREP(${str(s.name)},${E(`CLOSED_SHELL('',(${roundFaces(s.round).join(",")}))`)})`);
        solids.push(solid); styles.push(E(`STYLED_ITEM('color',(${style(s.color, s.alpha)}),${solid})`));
        return;
      }
      const V = s.verts, vp = V.map(p => E(`VERTEX_POINT('',${pt(p)})`)), edges = new Map();
      const edge = (a, b) => {
        const k = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (!edges.has(k)) { const lo = Math.min(a, b), hi = Math.max(a, b), d = sub(V[hi], V[lo]), len = Math.hypot(...d); edges.set(k, { lo, e: E(`EDGE_CURVE('',${vp[lo]},${vp[hi]},${E(`LINE('',${pt(V[lo])},${E(`VECTOR('',${dir(unit(d))},${R(len)})`)})`)},.T.)`) }); }
        const ed = edges.get(k); return E(`ORIENTED_EDGE('',*,*,${ed.e},${a === ed.lo ? ".T." : ".F."})`);
      };
      const faces = s.faces.map(f => {
        const bounds = f.loops.map((l, k) => { const loop = E(`EDGE_LOOP('',(${l.map((a, i) => edge(a, l[(i + 1) % l.length])).join(",")}))`); return E(`${k ? "FACE_BOUND" : "FACE_OUTER_BOUND"}('',${loop},.T.)`); });
        const p0 = V[f.loops[0][0]], ref = unit(sub(V[f.loops[0][1]], p0));
        const plane = E(`PLANE('',${E(`AXIS2_PLACEMENT_3D('',${pt(p0)},${dir(f.n)},${dir(ref)})`)})`);
        return E(`ADVANCED_FACE('',(${bounds.join(",")}),${plane},.T.)`);
      });
      const solid = E(`MANIFOLD_SOLID_BREP(${str(s.name)},${E(`CLOSED_SHELL('',(${faces.join(",")}))`)})`);
      solids.push(solid); styles.push(E(`STYLED_ITEM('color',(${style(s.color, s.alpha)}),${solid})`));
    });
    const rep = E(`ADVANCED_BREP_SHAPE_REPRESENTATION(${str(title)},(${[origin].concat(solids).join(",")}),${ctx})`);
    E(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
    E(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styles.join(",")}),${ctx})`);
    const stamp = (meta && meta.date) || new Date().toISOString().slice(0, 19);
    return ["ISO-10303-21;", "HEADER;", `FILE_DESCRIPTION((${str(title + " - printed circuit board with parts")}),'2;1');`,
      `FILE_NAME(${str((meta && meta.file) || "board.step")},${str(stamp)},('Tube Amp CAD'),(''),${str("Tube Amp CAD " + ((meta && meta.version) || ""))},'Tube Amp CAD','');`,
      "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", "ENDSEC;", "DATA;", ...L, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
  }

  /** One part on a small piece of board, for the inspector's preview: solids, centred on the part */
  function preview(g, opts) {
    const t = 1.6, fp = g.fp, G = { ...g, place: { x: 0, y: 0, rot: 0, side: "F" } }, to = ([x, y, z]) => [x, -y, z], b = fp.box, m = 2;
    const solids = [box(b[0] - m, b[1] - m, b[2] + m, b[3] + m, 0, t, C.board, to)];
    fp.pads.forEach(p => {
      const ring = p.shape === "rect" ? box(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2, t, t + 0.05, [0.83, 0.65, 0.17], to) : cylZ(p.x, p.y, Math.min(p.w, p.h) / 2, t, t + 0.05, [0.83, 0.65, 0.17], to);
      solids.push(ring, p.smd ? null : cylZ(p.x, p.y, p.drill / 2, t + 0.05, t + 0.06, [0.02, 0.02, 0.02], to));
    });
    return solids.filter(Boolean).concat(partBodies(G, t, opts || {}));
  }
  // the size a footprint's body has when nothing says otherwise (the part number, a size set by hand):
  // { l, d } axial, { l, w, h } a film box, { d, h } a can; null for the other footprints
  function standardBody(name) {
    const D = B().FPDATA, n = String(name || "");
    let m;
    if ((m = /^(?:AXIAL|DIODE)-([\d.]+)$/.exec(n)) && D.AXIAL[m[1]]) return { kind: "axial", l: D.AXIAL[m[1]][0], d: D.AXIAL[m[1]][1] };
    if ((m = /^BOX-([\d.]+)$/.exec(n)) && D.BOX[m[1]]) { const [l, w] = D.BOX[m[1]]; return { kind: "box", l, w, h: w * 1.5 + 3 }; }
    if ((m = /^RADIAL-D([\d.]+)-P/.exec(n))) return { kind: "can", d: +m[1], h: RADIAL_H[+m[1]] || +m[1] * 1.6 };
    if ((m = /^SNAPIN-D(\d+)$/.exec(n))) return { kind: "can", d: +m[1], h: SNAPIN_H[+m[1]] || +m[1] * 1.6 };
    return null;
  }
  root.Board3D = { scene, step, MATERIALS, matKey, FACE_KEYS, dieR, partBodies, solderJoints, boardSolid, preview, standardBody, triangles, COLORS: C, TUBE, BODY_PACKAGES, BODY_COLORS, BODY_SHAPES, CONN_KINDS, CONN_SIDES, defaultBody, bodyTidy, bodyHeight, outlineLoop };
})(typeof window !== "undefined" ? window : globalThis);
