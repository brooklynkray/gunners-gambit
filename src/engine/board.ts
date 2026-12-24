// The computer's own fast board. chess.js still decides what is legal in a match; this one is built for speed.
// Squares are 0x88: rank * 16 + file. Pieces: 1-6 brass (p n b r q k), 9-14 steel.
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
export const from = (m: number) => m & 127, to = (m: number) => (m >> 7) & 127, taken = (m: number) => (m >> 14) & 15, promo = (m: number) => (m >> 18) & 7, flag = (m: number) => m >> 21;
const EP = 1, CASTLE = 2, DOUBLE = 3;
const make = (f: number, t: number, cap = 0, pro = 0, fl = 0) => f | (t << 7) | (cap << 14) | (pro << 18) | (fl << 21);
const KN = [-33, -31, -18, -14, 14, 18, 31, 33], KI = [-17, -16, -15, -1, 1, 15, 16, 17], DIAG = [-17, -15, 15, 17], LINE = [-16, -1, 1, 16];
const RAYS: number[][] = [[], [], [], DIAG, LINE, KI, []];
export const name = (s: number) => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const square = (s: string) => s.charCodeAt(0) - 97 + (Number(s[1]) - 1) * 16;
export const uci = (m: number) => name(from(m)) + name(to(m)) + ' nbrq'[Math.max(0, promo(m) - 1)].trim();

// ---- where each piece likes to stand, for the middle of the game and the end
const MG = [0, 88, 330, 342, 492, 965, 0], EG = [0, 108, 302, 318, 534, 985, 0];
export const PHASE = [0, 0, 1, 1, 2, 4, 0];
const mg = new Int16Array(15 * 128), eg = new Int16Array(15 * 128);
for (let t = P; t <= K; t++) for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
  const c = 3 - Math.max(Math.abs(f - 3.5) - 0.5, Math.abs(r - 3.5) - 0.5), mid = f === 3 || f === 4; let a = 0, b = 0;
  if (t === P) { a = [0, 0, 3, 8, 18, 32, 52, 0][r] + (mid ? [0, -16, 6, 20, 16, 8, 0, 0][r] : f === 2 && r === 3 ? 8 : 0); b = [0, 0, 5, 13, 27, 50, 86, 0][r]; }
  if (t === N) { a = c * 14 - 26 + (r === 4 || r === 5 ? 9 : 0) - (r === 0 ? 8 : 0); b = c * 11 - 20; }
  if (t === B) { a = c * 7 - 8 - (r === 0 ? 12 : 0) + (r === 1 && (f === 1 || f === 6) ? 10 : 0); b = c * 5 - 7; }
  if (t === R) { a = (r === 6 ? 18 : 0) + (r === 0 && mid ? 7 : 0); b = r === 6 ? 14 : 0; }
  if (t === Q) { a = c * 2 - (r > 1 && r < 5 ? 5 : 0); b = c * 8 - 10; }
  if (t === K) { a = r === 0 ? [16, 30, 16, -4, 0, -6, 32, 18][f] : r === 1 ? -22 : -50 - r * 9; b = c * 15 - 22; }
  mg[t * 128 + r * 16 + f] = MG[t] + a; eg[t * 128 + r * 16 + f] = EG[t] + b;
  mg[(t + 8) * 128 + (7 - r) * 16 + f] = -(MG[t] + a); eg[(t + 8) * 128 + (7 - r) * 16 + f] = -(EG[t] + b);
}

// ---- a number for every position, so ones already seen are recognised
let seed = 20261223; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const Z1 = new Int32Array(15 * 128).map(rnd), Z2 = new Int32Array(15 * 128).map(rnd), C1 = new Int32Array(16).map(rnd), C2 = new Int32Array(16).map(rnd), E1 = new Int32Array(128).map(rnd), E2 = new Int32Array(128).map(rnd), T1 = rnd(), T2 = rnd();
const KEEP = new Uint8Array(128).fill(15); KEEP[square('e1')] = 12; KEEP[square('h1')] = 14; KEEP[square('a1')] = 13; KEEP[square('e8')] = 3; KEEP[square('h8')] = 11; KEEP[square('a8')] = 7;

export class Board {
  readonly at = new Uint8Array(128); readonly king = [0, 0]; side = 0; rights = 0; ep = -1; half = 0; mg = 0; eg = 0; phase = 0; h1 = 0; h2 = 0; ply = 0;
  private past = new Int32Array(8 * 2048); private moves = new Int32Array(2048);

  constructor(fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    const [rows, side, rights, ep, half] = fen.split(' '); let r = 7, f = 0;
    for (const c of rows) { if (c === '/') { r--; f = 0; } else if (c > '0' && c < '9') f += Number(c); else { const t = ' pnbrqk'.indexOf(c.toLowerCase()); this.put(r * 16 + f, c === c.toLowerCase() ? t + 8 : t); f++; } }
    if (side === 'b') { this.side = 1; this.h1 ^= T1; this.h2 ^= T2; }
    for (const c of rights) { const i = 'KQkq'.indexOf(c); if (i >= 0) this.rights |= 1 << i; } this.h1 ^= C1[this.rights]; this.h2 ^= C2[this.rights];
    if (ep && ep !== '-') { this.ep = square(ep); this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; } this.half = Number(half) || 0;
  }
  private put(s: number, p: number): void { const i = p * 128 + s; this.at[s] = p; this.mg += mg[i]; this.eg += eg[i]; this.phase += PHASE[p & 7]; this.h1 ^= Z1[i]; this.h2 ^= Z2[i]; if ((p & 7) === K) this.king[p >> 3] = s; }
  private lift(s: number): number { const p = this.at[s], i = p * 128 + s; this.at[s] = 0; this.mg -= mg[i]; this.eg -= eg[i]; this.phase -= PHASE[p & 7]; this.h1 ^= Z1[i]; this.h2 ^= Z2[i]; return p; }

  attacked(s: number, by: number): boolean {
    const a = this.at, o = by << 3, d = by ? 16 : -16;
    for (const x of [s + d - 1, s + d + 1]) if (!(x & 0x88) && a[x] === o + P) return true;
    for (let i = 0; i < 8; i++) { const x = s + KN[i]; if (!(x & 0x88) && a[x] === o + N) return true; const y = s + KI[i]; if (!(y & 0x88) && a[y] === o + K) return true; }
    for (let i = 0; i < 4; i++) {
      let x = s + DIAG[i]; while (!(x & 0x88)) { const p = a[x]; if (p) { if (p === o + B || p === o + Q) return true; break; } x += DIAG[i]; }
      x = s + LINE[i]; while (!(x & 0x88)) { const p = a[x]; if (p) { if (p === o + R || p === o + Q) return true; break; } x += LINE[i]; }
    }
    return false;
  }
  get check(): boolean { return this.attacked(this.king[this.side], this.side ^ 1); }

  /** Every move the pieces can make. Some may leave the king in check: `play` refuses those. */
  gen(out: number[], loud = false): number[] {
    out.length = 0; const a = this.at, me = this.side << 3, up = this.side ? -16 : 16, home = this.side ? 6 : 1, last = this.side ? 0 : 7;
    for (let s = 0; s < 120; s = s & 8 ? s + 8 : s + 1) {
      const p = a[s]; if (s & 0x88 || !p || (p & 8) !== me) continue; const t = p & 7;
      if (t === P) {
        const one = s + up, end = one >> 4 === last;
        if (!a[one]) { if (end) { for (let q = Q; q >= N; q--) if (!loud || q === Q) out.push(make(s, one, 0, q)); } else if (!loud) { out.push(make(s, one)); if (s >> 4 === home && !a[one + up]) out.push(make(s, one + up, 0, 0, DOUBLE)); } }
        for (let d = -1; d < 2; d += 2) { const x = one + d; if (x & 0x88) continue; const c = a[x]; if (c && (c & 8) !== me) { if (end) for (let q = Q; q >= N; q--) out.push(make(s, x, c, q)); else out.push(make(s, x, c)); } else if (x === this.ep) out.push(make(s, x, (me ^ 8) + P, 0, EP)); }
      } else if (t === N || t === K) {
        const D = t === N ? KN : KI; for (let i = 0; i < 8; i++) { const x = s + D[i]; if (x & 0x88) continue; const c = a[x]; if (c ? (c & 8) !== me : !loud) out.push(make(s, x, c)); }
        if (t === K && !loud) { const by = this.side ^ 1, w = this.rights >> (this.side * 2); if (w & 1 && !a[s + 1] && !a[s + 2] && !this.attacked(s, by) && !this.attacked(s + 1, by)) out.push(make(s, s + 2, 0, 0, CASTLE)); if (w & 2 && !a[s - 1] && !a[s - 2] && !a[s - 3] && !this.attacked(s, by) && !this.attacked(s - 1, by)) out.push(make(s, s - 2, 0, 0, CASTLE)); }
      } else for (const d of RAYS[t]) { let x = s + d; while (!(x & 0x88)) { const c = a[x]; if (c) { if ((c & 8) !== me) out.push(make(s, x, c)); break; } if (!loud) out.push(make(s, x)); x += d; } }
    }
    return out;
  }

  /** Make a move. False, with nothing changed, if it would leave the king in check. */
  play(m: number): boolean {
    const f = from(m), t = to(m), fl = flag(m), i = this.ply * 8, x = this.past, me = this.side;
    x[i] = this.rights; x[i + 1] = this.ep; x[i + 2] = this.half; x[i + 3] = this.h1; x[i + 4] = this.h2; this.moves[this.ply++] = m;
    if (this.ep >= 0) { this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; this.ep = -1; }
    this.half = taken(m) || (this.at[f] & 7) === P ? 0 : this.half + 1;
    if (fl === EP) this.lift(t + (me ? 16 : -16)); else if (this.at[t]) this.lift(t);
    const p = this.lift(f); this.put(t, promo(m) ? promo(m) + (me << 3) : p);
    if (fl === CASTLE) { const k = t > f; this.put(k ? t - 1 : t + 1, this.lift(k ? t + 1 : t - 2)); }
    if (fl === DOUBLE) { this.ep = (f + t) >> 1; this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; }
    const r = this.rights & KEEP[f] & KEEP[t]; if (r !== this.rights) { this.h1 ^= C1[this.rights] ^ C1[r]; this.h2 ^= C2[this.rights] ^ C2[r]; this.rights = r; }
    this.side ^= 1; this.h1 ^= T1; this.h2 ^= T2;
    if (this.attacked(this.king[me], me ^ 1)) { this.undo(); return false; } return true;
  }
  undo(): void {
    const m = this.moves[--this.ply], f = from(m), t = to(m), fl = flag(m), i = this.ply * 8, x = this.past; this.side ^= 1; const me = this.side, p = this.lift(t);
    this.put(f, promo(m) ? P + (me << 3) : p);
    if (fl === EP) this.put(t + (me ? 16 : -16), taken(m)); else if (taken(m)) this.put(t, taken(m));
    if (fl === CASTLE) { const k = t > f; this.put(k ? t + 1 : t - 2, this.lift(k ? t - 1 : t + 1)); }
    this.rights = x[i]; this.ep = x[i + 1]; this.half = x[i + 2]; this.h1 = x[i + 3]; this.h2 = x[i + 4];
  }
  /** Pass the move, to see how much a threat is worth. */
  pass(): void { const i = this.ply * 8, x = this.past; x[i] = this.rights; x[i + 1] = this.ep; x[i + 2] = this.half; x[i + 3] = this.h1; x[i + 4] = this.h2; this.moves[this.ply++] = 0; if (this.ep >= 0) { this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; this.ep = -1; } this.half = 0; this.side ^= 1; this.h1 ^= T1; this.h2 ^= T2; }
  unpass(): void { const i = --this.ply * 8, x = this.past; this.side ^= 1; this.ep = x[i + 1]; this.half = x[i + 2]; this.h1 = x[i + 3]; this.h2 = x[i + 4]; }
  /** Has this exact position been on the board before? */
  get seen(): boolean { for (let i = this.ply - 2, n = this.half; n >= 2 && i >= 0; i -= 2, n -= 2) if (this.past[i * 8 + 3] === this.h1 && this.past[i * 8 + 4] === this.h2) return true; return false; }
  legal(): number[] { return this.gen([]).filter((m) => { if (!this.play(m)) return false; this.undo(); return true; }); }
  find(u: string): number { return this.legal().find((m) => uci(m) === u) ?? 0; }
}
