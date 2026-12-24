import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { BOTS, choose } from '../src/engine/bots';
import { accuracy, chance, grade, mateIn, spoken, trouble, why } from '../src/engine/coach';
import { report } from '../src/engine/review';
import { MATE, setUp, Thinker } from '../src/engine/search';
import { Match } from '../src/chess/match';
import DRILLS from '../src/engine/drills.json';

const uci = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');
const view = (move: string, score = 0, line = [move]) => ({ move, score, line, depth: 1 });
/** Every move that forces mate in one or two, worked out with chess.js alone and not our engine. */
const mating = (c: Chess, n: number): string[] => c.moves({ verbose: true }).filter((m) => {
  if (n > 1 && m.san.includes('#')) return true; c.move(m); let all = true; const replies = c.moves({ verbose: true });
  if (!replies.length) all = c.isCheckmate(); else if (n === 1) all = false; else for (const r of replies) { c.move(r); const ok = c.moves().some((s) => s.endsWith('#')); c.undo(); if (!ok) { all = false; break; } }
  c.undo(); return all;
}).map(uci);

describe('the battery', () => {
  it('always plays a legal move, and none where there is none', () => {
    for (const bot of BOTS) { const c = new Chess(), ms: string[] = []; for (let i = 0; i < 16; i++) { const x = choose(setUp(undefined, ms), bot, 25)!; expect(() => c.move({ from: x.move.slice(0, 2), to: x.move.slice(2, 4), promotion: x.move[4] })).not.toThrow(); ms.push(x.move); } }
    expect(choose(setUp('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', []), BOTS[3])).toBeNull();
  }, 20000);
  it('the strong ones never miss a mate in one', () => { for (const bot of BOTS.slice(3)) expect(choose(setUp('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', []), bot, 200)!.move).toBe('a1a8'); });
  it('has six different people, with something to say each time', () => { expect(new Set(BOTS.map((b) => b.name)).size).toBe(6); for (const b of BOTS) for (const l of Object.values(b.lines)) { expect(l.length).toBeGreaterThan(0); for (const s of l) expect(s).not.toMatch(/[–—]/); } });
});

describe('the coach', () => {
  it('grades by what a move costs', () => { expect(chance(0)).toBe(50); expect(grade(0, 0, true)).toBe('best'); expect(grade(0, -900, false)).toBe('blunder'); expect(grade(1400, 1100, false)).toBe('best'); expect(mateIn(MATE - 3)).toBe(2); expect(mateIn(200)).toBeNull(); expect(accuracy([])).toBe(100); expect(accuracy([0, 0])).toBe(100); expect(accuracy([50])).toBeLessThan(20); });
  it('says true things about good moves', () => {
    expect(why('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', view('a1a8', MATE - 1))).toBe('It is checkmate.');
    expect(why('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', view('c3d5'))).toMatch(/takes a queen that nobody is guarding/);
    expect(why('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', view('d5c7'))).toMatch(/king and rook at the same time/);
  });
  it('says what is wrong with bad ones', () => { const c = new Chess(); for (const s of ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+']) c.move(s); expect(trouble(c.fen(), view('e8f7', 900))).toBe('Steel can take your queen on f7 for nothing.'); });
  it('puts moves into words', () => { expect(spoken(new Chess().fen(), 'g1f3')).toBe('knight to f3'); expect(spoken('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('castle on the short side'); });
});

describe('the review', () => {
  it('finds the move that lost the match', () => {
    const m = new Match(null); for (const u of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) m.play(u.slice(0, 2) as never, u.slice(2, 4) as never); const ms = m.moves.map(uci);
    const views = ms.map((_, i) => new Thinker(setUp(undefined, ms.slice(0, i))).think({ depth: 4 })), r = report(m.moves, [...views, null], true, 'w'); expect(r.key.at(-1)!.move.san).toBe('g4'); expect(r.score.b).toBeGreaterThan(r.score.w);
  });
});

describe('the drills', () => {
  it('are all different and legal from start to finish', () => { expect(new Set(DRILLS.map((d) => d.fen)).size).toBe(DRILLS.length); for (const d of DRILLS) { const c = new Chess(d.fen); for (const u of d.line) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (d.kind !== 'win') expect(c.isCheckmate(), d.fen).toBe(true); } });
  it('each mate has exactly one way to begin, proved with the other rules library', () => { for (const d of DRILLS) if (d.kind !== 'win') expect(mating(new Chess(d.fen), d.kind === 'mate1' ? 1 : 2), d.fen).toEqual([d.line[0]]); }, 60000);
});
