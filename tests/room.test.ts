import { describe, expect, it } from 'vitest';
import { Match, type Square } from '../src/chess/match';
import { believe, cleanName, CODE, join, laterHold, newCode, NONE, openRoom, readRoom, rematch, seatOf, withMatch, type Room } from '../src/net/room';
const A = { id: 'aaaaaaaaaa', name: 'A' }, B = { id: 'bbbbbbbbbb', name: 'B' }, C = { id: 'cccccccccc', name: 'C' };
const base = () => join(openRoom(A, 'w', { minutes: 5, increment: 3 }), B)!;
const play = (r: Room, ...s: string[]) => s.reduce((q, t) => { const m = Match.load(q.match!); expect(m.play(t.slice(0, 2) as Square, t.slice(2, 4) as Square)).not.toBeNull(); return withMatch(q, m); }, r);
const over = (r: Room, f: (m: Match) => void) => { const m = Match.load(r.match!); f(m); return withMatch(r, m); };

describe('rooms', () => {
  it('makes codes that are long and unlike each other', () => { const s = new Set(Array.from({ length: 500 }, newCode)); expect(s.size).toBe(500); for (const c of s) expect(c).toMatch(CODE); });
  it('seats two, and only two', () => { const r = base(); expect(seatOf(r, B.id)).toBe('b'); expect(join(r, C)).toBeNull(); expect(join(r, A)).toBeNull(); });
  it('survives the journey as text', () => { const r = play(base(), 'e2e4', 'e7e5'); expect(readRoom(JSON.parse(JSON.stringify(r)))).toEqual(r); });
  it('swaps sides for a rematch', () => { const r = rematch(base()); expect(seatOf(r, A.id)).toBe('b'); expect(r.game).toBe(2); expect(Match.load(r.match!).moves).toHaveLength(0); });
  it('throws out rubbish', () => { const r = base(); for (const x of [null, 5, {}, { ...r, rev: 'x' }, { ...r, seats: null }, { ...r, match: { ...r.match, pgn: '1. e5' } }, { ...r, match: { ...r.match, clock: { w: NaN, b: 1 } } }, { ...r, match: { ...r.match, result: { winner: 'w', reason: 'checkmate' } } }, { ...r, match: { ...r.match, pgn: '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/QQQQK3 w - - 0 1"]\n\n*' } }]) expect(readRoom(x)).toBeNull(); });
  it('cleans names', () => { expect(cleanName('  \u202eBob\u0000 ')).toBe('Bob'); expect(cleanName(7)).toBe('Friend'); expect(cleanName('x'.repeat(99))).toHaveLength(18); });
});
describe('who to believe', () => {
  const r = play(base(), 'e2e4');
  it('takes a newer version with their one move', () => { expect(believe(r, play(r, 'e7e5'), A.id, NONE)).toBe(true); expect(believe(play(r, 'e7e5'), r, A.id, NONE)).toBe(false); });
  it('never lets them move for me', () => { expect(believe(base(), play(base(), 'e2e4'), A.id, NONE)).toBe(false); expect(believe(r, play(r, 'e7e5', 'g1f3'), A.id, NONE)).toBe(false); });
  it('never lets them rewrite history', () => { const fake = { ...play(base(), 'd2d4'), rev: 99 }; expect(believe(r, fake, A.id, NONE)).toBe(false); });
  it('takes moves back only with consent', () => { const back = over(r, (m) => m.undo()); expect(believe(r, back, A.id, NONE)).toBe(false); expect(believe(r, back, A.id, { ...NONE, undo: true })).toBe(true); });
  it('lets them resign, but not on my behalf', () => { expect(believe(r, over(r, (m) => m.resign('b')), A.id, NONE)).toBe(true); expect(believe(r, over(r, (m) => m.resign('w')), A.id, NONE)).toBe(false); });
  it('needs my say for a draw or an early new game', () => { const d = over(r, (m) => m.agreeDraw()); expect(believe(r, d, A.id, NONE)).toBe(false); expect(believe(r, d, A.id, { ...NONE, draw: true })).toBe(true); expect(believe(r, rematch(r), A.id, NONE)).toBe(false); });
  it('will not swap my opponent for a stranger', () => { expect(believe(r, { ...r, rev: 50, seats: { ...r.seats, b: C } }, A.id, NONE)).toBe(false); });
  it('lets a resignation stand if I moved at the same moment', () => { const b = play(r, 'e7e5'), quit = over(b, (m) => m.resign('b')), mine = play(b, 'g1f3'); expect(believe(mine, quit, A.id, NONE)).toBe(true); expect(believe(quit, mine, B.id, NONE)).toBe(false); });
  it('lets a watcher follow along', () => { expect(believe(r, play(r, 'e7e5', 'g1f3'), 'watcher-01', NONE)).toBe(true); });
});
describe('pausing', () => {
  it('travels with the room, and rubbish does not', () => { const r = { ...base(), hold: { n: 3, by: 'w' as const } }; expect(readRoom(JSON.parse(JSON.stringify(r)))).toEqual(r); expect(readRoom({ ...r, hold: { n: 0, by: 'w' } })).toBeNull(); expect(readRoom({ ...r, hold: { n: 1, by: 'x' } })).toBeNull(); });
  it('agrees on the same pause whichever way round it is asked', () => { const all = [undefined, { n: 1, by: 'w' as const }, { n: 1, by: 'b' as const }, { n: 1, by: null }, { n: 2, by: null }]; for (const a of all) for (const b of all) expect(laterHold(a, b)).toEqual(laterHold(b, a)); expect(laterHold({ n: 1, by: 'w' }, { n: 2, by: null })!.by).toBeNull(); });
  it('does not outlive a rematch', () => { expect(rematch({ ...base(), hold: { n: 1, by: 'w' } }).hold).toBeUndefined(); });
});
