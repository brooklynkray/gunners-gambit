// Going over a finished match: what each move cost, and the handful worth talking about.
import type { Color, Move } from 'chess.js';
import { accuracy, chance, grade, type Grade, type View } from './coach';
import { MATE } from './search';

export interface Verdict { ply: number; move: Move; before: View; after: View | null; cost: number; grade: Grade }
export interface Report { verdicts: Verdict[]; score: Record<Color, number>; key: Verdict[] }
/** `views[i]` is the position before move i; the last one is the position at the end, or null if the match was over. */
export function report(moves: Move[], views: (View | null)[], mated: boolean, seat: Color | null, most = 5): Report {
  const verdicts: Verdict[] = [];
  moves.forEach((move, ply) => {
    const before = views[ply], after = views[ply + 1] ?? null; if (!before) return; const last = ply === moves.length - 1, u = move.from + move.to + (move.promotion ?? '');
    const now = after ? -after.score : last && mated ? MATE : last ? 0 : before.score, best = before.move === u, cost = best ? 0 : Math.max(0, chance(before.score) - chance(now)); verdicts.push({ ply, move, before, after, cost, grade: grade(before.score, now, best) });
  });
  const of = (c: Color) => accuracy(verdicts.filter((v) => v.move.color === c).map((v) => v.cost));
  const key = verdicts.filter((v) => (!seat || v.move.color === seat) && v.cost >= 6).sort((a, b) => b.cost - a.cost).slice(0, most).sort((a, b) => a.ply - b.ply);
  return { verdicts, score: { w: of('w'), b: of('b') }, key };
}
