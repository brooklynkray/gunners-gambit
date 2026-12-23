import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { Match, type Square } from '../src/chess/match';

const run = (m: Match, s: string) => { for (const t of s.split(' ')) expect(m.play(t.slice(0, 2) as Square, t.slice(2, 4) as Square, t[4] as 'q'), t).not.toBeNull(); return m; };
const perft = (c: Chess, d: number): number => { if (!d) return 1; let n = 0; for (const m of c.moves()) { c.move(m); n += perft(c, d - 1); c.undo(); } return n; };

describe('rules', () => {
  it('counts every legal line correctly (perft)', () => {
    expect(perft(new Chess(), 3)).toBe(8902);
    expect(perft(new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 2)).toBe(2039);
  });
  it('refuses illegal moves', () => { const m = new Match(); expect(m.play('e2', 'e5')).toBeNull(); expect(m.play('e7', 'e5')).toBeNull(); expect(m.turn).toBe('w'); });
  it("ends with fool's mate", () => { const m = run(new Match(), 'f2f3 e7e5 g2g4 d8h4'); expect(m.result).toEqual({ winner: 'b', reason: 'checkmate' }); expect(m.legal('a2')).toEqual([]); });
  it('castles', () => { const m = run(new Match(), 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1'); expect(m.last!.isKingsideCastle()).toBe(true); expect(m.chess.get('f1')?.type).toBe('r'); });
  it('takes en passant', () => { const m = run(new Match(), 'e2e4 a7a6 e4e5 d7d5 e5d6'); expect(m.last!.isEnPassant()).toBe(true); expect(m.captured('w')).toEqual(['p']); expect(m.chess.get('d5')).toBeUndefined(); });
  it('promotes to the chosen piece', () => { const m = run(new Match(), 'a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 h7h6'); expect(m.needsPromotion('b7', 'a8')).toBe(true); expect(m.play('b7', 'a8', 'n')!.promotion).toBe('n'); expect(m.chess.get('a8')?.type).toBe('n'); });
  it('draws on threefold repetition', () => { const m = run(new Match(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'); expect(m.result).toEqual({ winner: null, reason: 'repetition' }); });
  it('finds stalemate', () => { const m = run(new Match(), 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'); expect(m.result).toEqual({ winner: null, reason: 'stalemate' }); });
});

describe('clocks and results', () => {
  it('waits for both first moves, then runs and adds the increment', () => {
    const m = new Match({ minutes: 5, increment: 3 }); m.tick(9000); m.play('e2', 'e4'); m.tick(9000); m.play('e7', 'e5');
    expect(m.clock).toEqual({ w: 300_000, b: 300_000 }); m.tick(10_000); m.play('g1', 'f3'); expect(m.clock.w).toBe(293_000);
  });
  it('loses on time', () => { const m = run(new Match({ minutes: 1, increment: 0 }), 'e2e4 e7e5'); expect(m.tick(59_000)).toBe(false); expect(m.tick(2000)).toBe(true); expect(m.result).toEqual({ winner: 'b', reason: 'time' }); });
  it('draws when time runs out against a bare king', () => { const m = new Match({ minutes: 1, increment: 0 }); m.chess.load('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'); run(m, 'a1a2 e8e7'); m.tick(61_000); expect(m.result).toEqual({ winner: null, reason: 'bare' }); });
  it('undo restores position, clock and a finished game', () => { const m = run(new Match(), 'f2f3 e7e5 g2g4 d8h4'); m.undo(); expect(m.result).toBeNull(); expect(m.turn).toBe('b'); });
  it('will not undo a resignation', () => { const m = run(new Match(), 'e2e4'); m.resign('b'); expect(m.result).toEqual({ winner: 'w', reason: 'resign' }); expect(m.undo()).toBeNull(); });
  it('saves and loads', () => { const m = run(new Match({ minutes: 5, increment: 3 }, { w: 'A', b: 'B' }), 'e2e4 d7d5 e4d5'); const n = Match.load(JSON.parse(JSON.stringify(m.save()))); expect(n.chess.fen()).toBe(m.chess.fen()); expect(n.captured('w')).toEqual(['p']); expect(n.lead('w')).toBe(1); expect(n.names.b).toBe('B'); });
});
