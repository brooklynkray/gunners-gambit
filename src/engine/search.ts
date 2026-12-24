// How the computer thinks: look ahead as far as time allows, judge what it finds, and remember what it has seen.
import { B, Board, from, K, N, P, promo, Q, R, taken, to, uci } from './board';

export const MATE = 30_000;
/** A liking for some positions over others, which is what gives an opponent a character. */
export interface Taste { attack?: number; solid?: number }
export interface Found { move: string; score: number; line: string[]; depth: number; nodes: number }
const KN = [-33, -31, -18, -14, 14, 18, 31, 33], DIAG = [-17, -15, 15, 17], LINE = [-16, -1, 1, 16], ALL = [...DIAG, ...LINE], RAY = [[], [], KN, DIAG, LINE, ALL], WORTH = [0, 100, 320, 330, 500, 950, 5000];
const PASSED = [0, 4, 8, 18, 40, 72, 118, 0], MOB = [0, 0, 4, 4, 2, 1];
const wf = new Int8Array(10), bf = new Int8Array(10), wLow = new Int8Array(10), bHigh = new Int8Array(10), wHigh = new Int8Array(10), bLow = new Int8Array(10);

/** What a quiet position is worth, in hundredths of a pawn, to the side about to move. */
export function judge(b: Board, taste?: Taste, tasteSide = 0): number {
  const a = b.at; let mg = b.mg, eg = b.eg, wb = 0, bb = 0, heavy = 0, light = 0; wf.fill(0); bf.fill(0); wLow.fill(8); bLow.fill(8); wHigh.fill(-1); bHigh.fill(-1);
  for (let s = 0; s < 120; s = s & 8 ? s + 8 : s + 1) { const p = a[s]; if (s & 0x88 || !p) continue; const f = (s & 7) + 1, r = s >> 4; if (p === P) { wf[f]++; if (r < wLow[f]) wLow[f] = r; if (r > wHigh[f]) wHigh[f] = r; } else if (p === P + 8) { bf[f]++; if (r < bLow[f]) bLow[f] = r; if (r > bHigh[f]) bHigh[f] = r; } else if ((p & 7) >= R && (p & 7) < K) heavy++; else if ((p & 7) < R) light++; }
  const pawns = wf.some((n) => n > 0) || bf.some((n) => n > 0); if (!pawns && !heavy && light < 2) return 0;
  const zone = [0, 0];
  for (let s = 0; s < 120; s = s & 8 ? s + 8 : s + 1) {
    const p = a[s]; if (s & 0x88 || !p) continue; const c = p >> 3, k = c ? -1 : 1, t = p & 7, f = (s & 7) + 1, r = c ? 7 - (s >> 4) : s >> 4, mine = c ? bf : wf, theirs = c ? wf : bf;
    if (t === P) {
      if (mine[f] > 1) { mg -= k * 9; eg -= k * 15; } if (!mine[f - 1] && !mine[f + 1]) { mg -= k * 12; eg -= k * 11; }
      const y = s >> 4, free = c ? Math.min(wLow[f - 1], wLow[f], wLow[f + 1]) >= y : Math.max(bHigh[f - 1], bHigh[f], bHigh[f + 1]) <= y; if (free) { mg += k * (PASSED[r] >> 1); eg += k * PASSED[r]; }
    } else if (t === K) { let bare = 0; for (let g = f - 1; g <= f + 1; g++) if (g > 0 && g < 9 && !mine[g]) bare++; mg -= k * bare * 16; }
    else {
      const foe = b.king[c ^ 1]; let n = 0, hot = 0;
      for (const d of RAY[t]) { let x = s + d; while (!(x & 0x88)) { const o = a[x]; if (!o || o >> 3 !== c) { n++; if (Math.abs((x >> 4) - (foe >> 4)) < 2 && Math.abs((x & 7) - (foe & 7)) < 2) hot++; } if (o || t === N) break; x += d; } }
      mg += k * n * MOB[t]; eg += k * n * MOB[t]; if (hot) zone[c] += hot * (t === Q ? 9 : t === R ? 7 : 5);
      if (t === B) { if (c) bb++; else wb++; } if (t === R && !mine[f]) { mg += k * (theirs[f] ? 11 : 24); eg += k * 9; }
    }
  }
  if (wb > 1) { mg += 26; eg += 44; } if (bb > 1) { mg -= 26; eg -= 44; } mg += zone[0] - zone[1];
  if (taste) { const k = tasteSide ? -1 : 1; mg += k * (taste.attack ?? 0) * zone[tasteSide]; mg -= k * (taste.solid ?? 0) * zone[tasteSide ^ 1]; }
  const ph = Math.min(24, b.phase); let v = (mg * ph + eg * (24 - ph)) / 24; if (!pawns && Math.abs(v) < 420) v /= 4;
  return Math.round(b.side ? -v : v) + 8;
}

const BITS = 18, MASK = (1 << BITS) - 1; const tKey = new Int32Array(1 << BITS), tMove = new Int32Array(1 << BITS), tScore = new Int16Array(1 << BITS), tInfo = new Int16Array(1 << BITS);
class Stop extends Error {}

export class Thinker {
  nodes = 0; private until = 0; private most = Infinity; private killers = new Int32Array(256); private history = new Int32Array(15 * 128); private lists: number[][] = Array.from({ length: 160 }, () => []); private marks: number[][] = Array.from({ length: 160 }, () => []);
  constructor(private b: Board, private taste?: Taste, private tasteSide = b.side) { tInfo.fill(0); tKey.fill(0); }
  private get time(): void { if (this.nodes >= this.most || ((this.nodes & 1023) === 0 && performance.now() > this.until)) throw new Stop(); return undefined; }

  /** Play out the captures, so a judgement is never made halfway through an exchange. */
  private settle(alpha: number, beta: number, ply: number): number {
    this.nodes++; void this.time; const b = this.b, check = ply < 100 && b.check; let best = -MATE + ply;
    if (!check) { best = judge(b, this.taste, this.tasteSide); if (best >= beta || ply > 120) return best; if (best > alpha) alpha = best; }
    const list = b.gen(this.lists[ply], !check), mark = this.marks[ply]; for (let i = 0; i < list.length; i++) mark[i] = (WORTH[taken(list[i]) & 7] << 4) - WORTH[b.at[from(list[i])] & 7] + (promo(list[i]) === Q ? 9000 : 0);
    for (let i = 0; i < list.length; i++) { const m = this.pull(list, mark, i); if (!check && best + WORTH[taken(m) & 7] + (promo(m) ? 850 : 0) + 160 < alpha) continue; if (!b.play(m)) continue; const v = -this.settle(-beta, -alpha, ply + 1); b.undo(); if (v > best) { best = v; if (v > alpha) alpha = v; if (alpha >= beta) break; } }
    return best;
  }
  private pull(list: number[], mark: number[], i: number): number { let k = i; for (let j = i + 1; j < list.length; j++) if (mark[j] > mark[k]) k = j; const m = list[k], v = mark[k]; list[k] = list[i]; mark[k] = mark[i]; list[i] = m; mark[i] = v; return m; }

  search(depth: number, alpha: number, beta: number, ply: number, nul = true): number {
    const b = this.b, check = b.check; if (check) depth++; if (depth <= 0 || ply > 90) return this.settle(alpha, beta, ply);
    this.nodes++; void this.time; if (ply && (b.half >= 100 || b.seen)) return 0;
    const start = alpha, slot = b.h1 & MASK, known = tKey[slot] === b.h2 && tInfo[slot] !== 0, best0 = known ? tMove[slot] : 0;
    if (known && ply && tInfo[slot] >> 2 >= depth) { let v = tScore[slot]; if (v > MATE - 300) v -= ply; else if (v < -MATE + 300) v += ply; const k = tInfo[slot] & 3; if (k === 3 || (k === 1 && v <= alpha) || (k === 2 && v >= beta)) return v; }
    if (nul && !check && depth > 2 && beta < MATE - 300 && b.phase > 4 && beta - alpha === 1 && judge(b) >= beta) { b.pass(); const v = -this.search(depth - 3 - (depth > 6 ? 1 : 0), -beta, -beta + 1, ply + 1, false); b.unpass(); if (v >= beta) return v > MATE - 300 ? beta : v; }
    const list = b.gen(this.lists[ply]), mark = this.marks[ply], k = ply * 2;
    for (let i = 0; i < list.length; i++) { const m = list[i], c = taken(m) & 7; mark[i] = m === best0 ? 1e9 : c ? 1e7 + (WORTH[c] << 4) - WORTH[b.at[from(m)] & 7] : promo(m) === Q ? 1e7 : m === this.killers[k] ? 9e6 : m === this.killers[k + 1] ? 8e6 : this.history[b.at[from(m)] * 128 + to(m)]; }
    let best = -Infinity, pick = 0, n = 0;
    for (let i = 0; i < list.length; i++) {
      const m = this.pull(list, mark, i), quiet = !taken(m) && !promo(m), who = b.at[from(m)]; if (!b.play(m)) continue; n++; let v: number;
      if (n === 1) v = -this.search(depth - 1, -beta, -alpha, ply + 1);
      else { const cut = quiet && !check && depth > 2 && n > 4 ? (n > 14 && depth > 4 ? 2 : 1) : 0; v = -this.search(depth - 1 - cut, -alpha - 1, -alpha, ply + 1); if (v > alpha && (cut || v < beta)) v = -this.search(depth - 1, -beta, -alpha, ply + 1); }
      b.undo(); if (v > best) { best = v; pick = m; if (v > alpha) alpha = v; if (alpha >= beta) { if (quiet) { if (this.killers[k] !== m) { this.killers[k + 1] = this.killers[k]; this.killers[k] = m; } const h = who * 128 + to(m); this.history[h] = Math.min(7e6, this.history[h] + depth * depth); } break; } }
    }
    if (!n) return check ? -MATE + ply : 0;
    tKey[slot] = b.h2; tMove[slot] = pick; tScore[slot] = best > MATE - 300 ? best + ply : best < -MATE + 300 ? best - ply : best; tInfo[slot] = (Math.min(depth, 100) << 2) | (best <= start ? 1 : best >= beta ? 2 : 3);
    return best;
  }

  private line(first: number, most: number): string[] {
    const b = this.b, out: string[] = []; let m = first, n = 0; while (m && n < most) { if (!b.legal().includes(m) || !b.play(m)) break; out.push(uci(m)); n++; if (b.seen) break; const s = b.h1 & MASK; m = tKey[s] === b.h2 && tInfo[s] ? tMove[s] : 0; } while (n--) b.undo(); return out;
  }
  /** The best move that can be found in the time (or in so many positions, which gives the same answer every time). */
  think(o: { ms?: number; depth?: number; nodes?: number }): Found | null {
    const moves = this.b.legal(), ply = this.b.ply; if (!moves.length) return null; this.nodes = 0; this.until = performance.now() + (o.ms ?? 1e9); this.most = o.nodes ?? Infinity; let got: Found = { move: uci(moves[0]), score: judge(this.b), line: [], depth: 0, nodes: 0 };
    try {
      for (let d = 1; d <= (o.depth ?? 40); d++) { const v = this.search(d, -MATE, MATE, 0), s = this.b.h1 & MASK; got = { move: uci(tMove[s]), score: v, line: this.line(tMove[s], Math.max(6, d)), depth: d, nodes: this.nodes }; if (Math.abs(v) > MATE - 300 && d > (MATE - Math.abs(v)) + 1) break; }
    } catch (e) { if (!(e instanceof Stop)) throw e; while (this.b.ply > ply) if (this.unwind()) continue; }
    return { ...got, nodes: this.nodes };
  }
  private unwind(): boolean { const b = this.b, m = (b as unknown as { moves: Int32Array }).moves[b.ply - 1]; if (m) b.undo(); else b.unpass(); return true; }
  /** Every legal move with its own score, for opponents who do not always choose the best. */
  rank(depth: number): { move: string; score: number }[] {
    this.until = performance.now() + 4000; const b = this.b; return b.legal().map((m) => { b.play(m); const n = b.ply; let v = 0; try { v = b.half >= 100 || b.seen ? 0 : -this.search(depth - 1, -MATE, MATE, 1); } catch (e) { if (!(e instanceof Stop)) throw e; while (b.ply > n) this.unwind(); v = -judge(b); } b.undo(); return { move: uci(m), score: v }; }).sort((x, y) => y.score - x.score);
  }
  /** What each move looks like to somebody who has not thought about the answer. */
  glance(): { move: string; score: number }[] { const b = this.b; return b.legal().map((m) => { b.play(m); const score = -judge(b, this.taste, this.tasteSide); b.undo(); return { move: uci(m), score }; }).sort((x, y) => y.score - x.score); }
}

/** Set the board up as it stands in a match, remembering how it got there. */
export function setUp(fen: string | undefined, moves: string[]): Board { const b = new Board(fen); for (const u of moves) { const m = b.find(u); if (!m) throw new Error(`no such move: ${u}`); b.play(m); } return b; }
