//! The board grid router's search: board-pathfinder.js `astar` as WebAssembly (board-router.wasm,
//! built by scripts/build-wasm.mjs). The same steps in the same order as the JavaScript, with the same
//! binary heap, so it finds the same paths: the router's results do not depend on which one runs.
//!
//! board-pathfinder.js lays out every array in this module's memory and passes their byte offsets
//! in a table at `tab` (i32 each, in this order):
//!   0 HT (u8, layers × cells: shut to the net's tracks)   1 HV (u8, cells: shut to its vias)
//!   2 histT (f32)  3 histV (f32)  4 nearT (u8, cells)  5 softT (u16)  6 softV (u16)
//!   7 goal (i32, states + 1)  8 tcost (f64, states + 1: what finishing at a target state costs)
//!   9 term (i32, states + 1: == termTok where the state is one of the net's terminals)  10 termTok
//!   11 SB (16 bytes per state + 1: distance f64, parent i32, mark i32)  12 heap  13 heap capacity (entries)
//!   14 pm (f64 per layer: what a pour's layer adds)  15 tree states (i32)  16 tree costs (f64)  17 tree count
//!   18 target states (i32)  19 target costs (f64)  20 target count  21 nx  22 ny  23 N (cells)  24 NL (layers)  25 run
//! Returns the state the path ends at (follow the parents in SB back to -1), -1 when there is no
//! path, -2 when the heap needs more room (lay out a bigger one and search again).
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

macro_rules! rd { ($t:ty, $b:expr, $k:expr) => { *(($b + ($k as usize) * core::mem::size_of::<$t>()) as *const $t) } }
macro_rules! wr { ($t:ty, $b:expr, $k:expr, $v:expr) => { *(($b + ($k as usize) * core::mem::size_of::<$t>()) as *mut $t) = $v } }

// the eight neighbours, in the JavaScript's order (the order decides ties)
const DI: [i32; 8] = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ: [i32; 8] = [0, 0, 1, -1, 1, -1, 1, -1];
const SQ2: f64 = core::f64::consts::SQRT_2;

/// A binary min-heap of keys by priority, 16 bytes an entry (priority f64, key i32), as the JavaScript's.
struct Heap { base: usize, n: i32, cap: i32 }
impl Heap {
    #[inline(always)] unsafe fn pri(&self, i: i32) -> f64 { *((self.base + 16 * i as usize) as *const f64) }
    #[inline(always)] unsafe fn key(&self, i: i32) -> i32 { *((self.base + 16 * i as usize + 8) as *const i32) }
    #[inline(always)] unsafe fn set(&self, i: i32, k: i32, p: f64) {
        *((self.base + 16 * i as usize) as *mut f64) = p;
        *((self.base + 16 * i as usize + 8) as *mut i32) = k;
    }
    /// false when it is full
    #[inline(always)] unsafe fn push(&mut self, k: i32, p: f64) -> bool {
        if self.n == self.cap { return false; }
        let mut i = self.n;
        self.n += 1;
        while i > 0 {
            let up = (i - 1) >> 1;
            let pu = self.pri(up);
            if pu <= p { break; }
            self.set(i, self.key(up), pu);
            i = up;
        }
        self.set(i, k, p);
        true
    }
    #[inline(always)] unsafe fn pop(&mut self) -> i32 {
        let top = self.key(0);
        self.n -= 1;
        let (k, p, n) = (self.key(self.n), self.pri(self.n), self.n);
        let mut i = 0;
        loop {
            let mut c = 2 * i + 1;
            if c >= n { break; }
            if c + 1 < n && self.pri(c + 1) < self.pri(c) { c += 1; }
            let pc = self.pri(c);
            if pc >= p { break; }
            self.set(i, self.key(c), pc);
            i = c;
        }
        self.set(i, k, p);
        top
    }
}

// Math.max / Math.min on numbers that are never NaN here
#[inline(always)] fn fmax(a: f64, b: f64) -> f64 { if a > b { a } else { b } }
#[inline(always)] fn fmin(a: f64, b: f64) -> f64 { if a < b { a } else { b } }

/// A* from the tree's states to any of the target's. p: the grid's pitch (mm); pf: the price factor of
/// this pass; via, couple, bend: the router's VIA, COUPLE and BEND; tb0..tb3: the target's box in cells.
#[no_mangle]
pub unsafe extern "C" fn astar(tab: usize, p: f64, pf: f64, via: f64, couple: f64, bendk: f64, tb0: f64, tb1: f64, tb2: f64, tb3: f64) -> i32 {
    let g = |k: usize| rd!(i32, tab, k);
    let (ht, hv, hist_t, hist_v, near_t, soft_t, soft_v, goal) = (g(0) as usize, g(1) as usize, g(2) as usize, g(3) as usize, g(4) as usize, g(5) as usize, g(6) as usize, g(7) as usize);
    let (tcost, term, term_tok, sb, hbase, hcap, pm) = (g(8) as usize, g(9) as usize, g(10), g(11) as usize, g(12) as usize, g(13), g(14) as usize);
    let (tree_s, tree_c, tree_n, tgt_s, tgt_c, tgt_n) = (g(15) as usize, g(16) as usize, g(17), g(18) as usize, g(19) as usize, g(20));
    let (nx, ny, nn, nl, run) = (g(21), g(22), g(23), g(24), g(25));
    let s2n = nl * nn;
    let sink = s2n;
    // a state's mark: run when it is reached or bettered, run + 1 once its neighbours are looked at
    let run1 = run + 1;
    macro_rules! dist { ($s:expr) => { rd!(f64, sb, 2 * ($s as usize)) } }
    macro_rules! set_dist { ($s:expr, $v:expr) => { wr!(f64, sb, 2 * ($s as usize), $v) } }
    macro_rules! parent { ($s:expr) => { rd!(i32, sb, 4 * ($s as usize) + 2) } }
    macro_rules! set_parent { ($s:expr, $v:expr) => { wr!(i32, sb, 4 * ($s as usize) + 2, $v) } }
    macro_rules! mark { ($s:expr) => { rd!(i32, sb, 4 * ($s as usize) + 3) } }
    macro_rules! set_mark { ($s:expr, $v:expr) => { wr!(i32, sb, 4 * ($s as usize) + 3, $v) } }

    for q in 0..tgt_n {
        let s = rd!(i32, tgt_s, q);
        wr!(i32, goal, s, run);
        wr!(f64, tcost, s, rd!(f64, tgt_c, q));
    }
    let k2 = SQ2 - 1.0;
    // the octile distance to the target's box
    let hx = |i: f64, j: f64| -> f64 {
        let dx = fmax(fmax(0.0, tb0 - i), i - tb2);
        let dy = fmax(fmax(0.0, tb1 - j), j - tb3);
        p * (fmax(dx, dy) + k2 * fmin(dx, dy))
    };
    let mut q = Heap { base: hbase, n: 0, cap: hcap };
    for t in 0..tree_n {
        let s = rd!(i32, tree_s, t);
        let c = rd!(f64, tree_c, t);
        if (mark!(s) | 1) == run1 && dist!(s) <= c { continue; }
        set_mark!(s, run); set_dist!(s, c); set_parent!(s, -1);
        let cell = s % nn;
        if !q.push(s, c + hx((cell % nx) as f64, ((cell - cell % nx) / nx) as f64)) { return -2; }
    }
    let pd = p * SQ2;
    let bend = bendk * p;
    let max_pops = 4 * s2n;
    let mut found = -1;
    let mut pops = 0;
    while q.n > 0 {
        let s = q.pop();
        pops += 1;
        if s == sink { found = parent!(sink); break; }
        // an entry left behind when its state was bettered, the state already done at its best
        if mark!(s) == run1 { if pops > max_pops { break; } continue; }
        set_mark!(s, run1);
        let ds = dist!(s);
        if rd!(i32, goal, s) == run {
            let nd = ds + rd!(f64, tcost, s);
            if mark!(sink) != run || dist!(sink) > nd {
                set_mark!(sink, run); set_dist!(sink, nd); set_parent!(sink, s);
                if !q.push(sink, nd) { return -2; }
            }
        }
        let l = s / nn;
        let c = s - l * nn;
        let i = c % nx;
        let j = (c - i) / nx;
        let ln = l * nn;
        let pml = rd!(f64, pm, l);
        let pr = parent!(s);
        let pdir = if pr >= 0 && pr / nn == l { s - pr } else { 0 };
        for d in 0..8 {
            let a = i + DI[d];
            let b = j + DJ[d];
            if a < 0 || b < 0 || a >= nx || b >= ny { continue; }
            let c2 = b * nx + a;
            let s2 = ln + c2;
            if rd!(u8, ht, s2) != 0 && rd!(i32, goal, s2) != run && rd!(i32, term, s2) != term_tok { continue; }
            let step = if d < 4 { p } else { pd };
            let cost = step * (1.0 + rd!(f32, hist_t, s2) as f64 + couple * rd!(u8, near_t, c2) as f64 + pml) * (1.0 + pf * rd!(u16, soft_t, s2) as f64)
                + (if pdir != 0 && s2 - s != pdir { bend } else { 0.0 });
            let nd = ds + cost;
            if (mark!(s2) | 1) == run1 && dist!(s2) <= nd { continue; }
            set_mark!(s2, run); set_dist!(s2, nd); set_parent!(s2, s);
            if !q.push(s2, nd + hx(a as f64, b as f64)) { return -2; }
        }
        if rd!(u8, hv, c) == 0 {
            let vc = via * (1.0 + rd!(f32, hist_v, c) as f64) * (1.0 + pf * rd!(u16, soft_v, c) as f64);
            let h = hx(i as f64, j as f64);
            for l2 in 0..nl {
                if l2 == l { continue; }
                let s2 = l2 * nn + c;
                let nd = ds + vc;
                if rd!(u8, ht, s2) != 0 && rd!(i32, goal, s2) != run && rd!(i32, term, s2) != term_tok { continue; }
                if (mark!(s2) | 1) == run1 && dist!(s2) <= nd { continue; }
                set_mark!(s2, run); set_dist!(s2, nd); set_parent!(s2, s);
                if !q.push(s2, nd + h) { return -2; }
            }
        }
        if pops > max_pops { break; }
    }
    found
}
