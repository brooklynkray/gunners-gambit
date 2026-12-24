import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { Board, uci } from '../src/engine/board';
import { judge, MATE, setUp, Thinker } from '../src/engine/search';

const perft = (b: Board, d: number): number => { if (!d) return 1; let n = 0; for (const m of b.gen([])) if (b.play(m)) { n += perft(b, d - 1); b.undo(); } return n; };
const KIWI = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
const best = (fen: string, nodes = 60_000) => new Thinker(new Board(fen)).think({ nodes })!;

describe('the fast board', () => {
  it('counts every line correctly', () => {
    expect(perft(new Board(), 4)).toBe(197_281); expect(perft(new Board(KIWI), 3)).toBe(97_862); expect(perft(new Board('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 4)).toBe(43_238);
    expect(perft(new Board('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), 3)).toBe(9_467); expect(perft(new Board('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8'), 3)).toBe(62_379);
  });
  it('agrees with chess.js all the way through random matches, and puts everything back', () => {
    let s = 7; const r = (n: number) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let g = 0; g < 12; g++) {
      const c = new Chess(), b = new Board();
      for (let i = 0; i < 90 && !c.isGameOver(); i++) {
        const theirs = c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort(), ours = b.legal(); expect(ours.map(uci).sort()).toEqual(theirs);
        const m = ours[r(ours.length)], u = uci(m), before = [b.h1, b.h2, b.mg, b.eg, b.phase, b.ep, b.rights, ...b.at].join(); b.play(m); b.undo(); expect([b.h1, b.h2, b.mg, b.eg, b.phase, b.ep, b.rights, ...b.at].join()).toBe(before);
        b.play(m); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); expect(b.check).toBe(c.inCheck());
      }
    }
  });
});

describe('thinking', () => {
  it('judges both sides alike', () => { expect(judge(new Board())).toBe(8); expect(judge(new Board('4k3/8/8/3p4/8/8/8/4K3 w - - 0 1'))).toBe(judge(new Board('4k3/8/8/8/3P4/8/8/4K3 b - - 0 1'))); });
  it('finds mates, soonest first', () => {
    expect(best('6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1')).toMatchObject({ move: 'd1d8', score: MATE - 1 });
    expect(best('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1')).toMatchObject({ move: 'a1a6', score: MATE - 3 });
  });
  it('takes what is free and saves what is attacked', () => { expect(best('4k3/8/8/3q4/8/4N3/8/4K3 w - - 0 1').move).toBe('e3d5'); expect(best('4k3/8/2p5/3Q4/8/8/8/4K3 w - - 0 1').move).toBe('d5c6'); });
  it('sees a position it has been in before', () => {
    expect(setUp(undefined, ['g1f3', 'g8f6', 'f3g1']).seen).toBe(false); expect(setUp(undefined, ['g1f3', 'g8f6', 'f3g1', 'f6g8']).seen).toBe(true);
  });
  it('knows when nobody can win', () => { expect(judge(new Board('4k3/8/8/8/8/8/8/4KB2 w - - 0 1'))).toBe(0); });
  it('leaves the board as it found it, even when cut short', () => { const b = new Board(KIWI), was = [...b.at, b.h1, b.h2, b.ply].join(); new Thinker(b).think({ nodes: 5_000 }); expect([...b.at, b.h1, b.h2, b.ply].join()).toBe(was); });
});
