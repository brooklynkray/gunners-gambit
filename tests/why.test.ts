import { describe, expect, it } from 'vitest';
import { Chess, SQUARES, type Square } from 'chess.js';
import { whyNot } from '../src/chess/why';
const after = (s: string) => { const c = new Chess(); for (const m of s.split(' ')) c.move(m); return c; };
const says = (c: Chess, from: string, to: string | null, words: RegExp, squares?: string[]) => { const r = whyNot(c, from as Square, to as Square | null); expect(r?.text).toMatch(words); if (squares) expect([...r!.squares].sort()).toEqual([...squares].sort()); return r!; };

describe('why not', () => {
  it("explains a king's pawn that will not move", () => {
    says(after('d4 d5 Qd2 Nf6 Qe3 Nc6'), 'e2', null, /blocked by your own queen on e3/, ['e3']);
    says(after('d4 e5 Qd3 Bb4+'), 'e2', 'e4', /in check from the bishop on b4/, ['b4']);
  });
  it('explains pins', () => { says(new Chess('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1'), 'e2', 'c3', /knight is pinned.*rook on e8/, ['e8']); says(new Chess('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1'), 'e2', null, /pinned/, ['e8']); });
  it('explains check, single and double', () => { says(new Chess('4k3/8/8/8/7b/8/P7/4K3 w - - 0 1'), 'a2', 'a3', /in check from the bishop on h4/, ['h4']); says(new Chess('4r1k1/8/8/8/7b/8/P7/4K3 w - - 0 1'), 'a2', null, /check twice/, ['e8', 'h4']); });
  it('explains guarded squares, even behind the king', () => { says(new Chess('4k3/8/8/8/8/8/8/r3K3 w - - 0 1'), 'e1', 'f1', /guarding it/, ['a1']); says(new Chess('3r2k1/8/8/8/8/8/8/4K3 w - - 0 1'), 'e1', 'd1', /can't go to d1: the rook on d8/, ['d8']); });
  it('explains castling', () => {
    says(after('e4 e5 Nf3 Nc6'), 'e1', 'g1', /bishop on f1 is between your king and rook/, ['f1']); says(new Chess('4k3/8/8/8/8/8/8/R3K2R w Q - 0 1'), 'e1', 'g1', /rook on h1 has moved/); says(new Chess('4k3/8/8/8/8/8/8/R3K2R w - - 0 1'), 'e1', 'g1', /your king has moved/);
    says(new Chess('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1'), 'e1', 'g1', /through check.*rook on f8/, ['f8']); says(new Chess('4k1r1/8/8/8/8/8/8/R3K2R w KQ - 0 1'), 'e1', 'g1', /into check/, ['g8']); says(new Chess('k3r3/8/8/8/8/8/8/R3K2R w KQ - 0 1'), 'e1', 'g1', /while you are in check/, ['e8']);
  });
  it('explains pawns', () => { const c = after('e4 e5'); says(c, 'e4', 'e5', /blocked by the pawn on e5/); says(c, 'e4', 'e3', /never go backwards/); says(c, 'e4', 'd5', /only move diagonally/); says(c, 'd2', 'd5', /two from where they start/); says(after('e4 a6 e5 d5 a3 a5'), 'e5', 'd6', /straight after/, ['d5']); says(after('d3 a6'), 'd3', 'd5', /very first move/); });
  it('explains the rest', () => { const c = new Chess(); says(c, 'a1', 'a5', /Your own pawn on a2 is in the way/, ['a2']); says(c, 'g1', 'g3', /in an L/); says(c, 'c1', null, /nowhere to go/); says(c, 'd1', 'e3', /straight lines or diagonally/); });
  // The two must never disagree: silent exactly when the move is allowed, and it must blame somebody when the king is the reason
  it('has an answer for every illegal move, and none for a legal one', () => {
    let seed = 7; const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n, wrong: string[] = []; let asked = 0;
    for (let g = 0; g < 14; g++) { const c = new Chess(); for (let i = 0; i < 70 && !c.isGameOver(); i++) { const ms = c.moves({ verbose: true });
      if (i % 5 === g % 5) for (const p of c.board().flat()) if (p?.color === c.turn()) { const go = new Set(ms.filter((m) => m.from === p.square).map((m) => m.to)); for (const to of [null, ...SQUARES]) if (to !== p.square) { asked++; const r = whyNot(c, p.square, to), free = to ? go.has(to) : go.size > 0; if (!r !== free || (r && (/undefined| on \.|: is|, $/.test(r.text) || (['pins', 'check'].includes(r.page) && !r.squares.length)))) wrong.push(`${c.fen()} ${p.square}${to}: ${r?.text}`); } }
      c.move(ms[pick(ms.length)]); } }
    expect(wrong).toEqual([]); expect(asked).toBeGreaterThan(50000);
  }, 40000);
});
