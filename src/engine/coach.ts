// What the coach makes of a move. Everything said here is checked against the position first: no vague praise, no guesses.
import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js';
import { MATE } from './search';

export interface View { move: string; score: number; line: string[]; depth: number }
export type Grade = 'best' | 'good' | 'slip' | 'mistake' | 'blunder';
export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIDE = { w: 'Brass', b: 'Steel' };

/** The chance of winning from here, 0 to 100, for the side the score belongs to. A pawn matters less when you are a rook up. */
export const chance = (score: number): number => 100 / (1 + Math.exp(-0.0037 * Math.max(-1500, Math.min(1500, score))));
/** Moves until mate, counted in the mating side's own moves. Null: no forced mate seen. */
export const mateIn = (score: number): number | null => (Math.abs(score) > MATE - 300 ? Math.ceil((MATE - Math.abs(score)) / 2) : null);

/** `before` and `after` are both from the point of view of the player who moved. */
export function grade(before: number, after: number, best: boolean): Grade { const d = chance(before) - chance(after); return best || d < 2 ? 'best' : d < 6 ? 'good' : d < 12 ? 'slip' : d < 22 ? 'mistake' : 'blunder'; }
/** How well somebody played, out of 100, from how much each move cost them. */
export function accuracy(costs: number[]): number { if (!costs.length) return 100; return Math.round(costs.reduce((n, c) => n + Math.max(0, Math.min(100, 103.2 * Math.exp(-0.0435 * c) - 3.2)), 0) / costs.length); }

const step = (c: Chess, u: string): Move | null => { try { return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return null; } };
const count = (c: Chess, side: Color) => c.board().flat().reduce((n, p) => n + (p ? (p.color === side ? 1 : -1) * WORTH[p.type] : 0), 0);
/** Play a line out, and say what it won or lost for one side, stopping where the dust settles. */
export function swing(fen: string, line: string[], side: Color): number {
  const c = new Chess(fen), start = count(c, side); let now = 0; for (const u of line) { const m = step(c, u); if (!m) break; now = count(c, side) - start; } return now;
}

/** Pieces worth more than the attacker, or left with nobody guarding them, that this move hits. */
function targets(c: Chess, m: Move): PieceSymbol[] {
  const foe = c.turn(), out: PieceSymbol[] = [];
  for (const p of c.board().flat()) if (p && p.color === foe && p.type !== 'p' && c.attackers(p.square, m.color).includes(m.to) && (p.type === 'k' || WORTH[p.type] > WORTH[m.promotion ?? m.piece] || !c.attackers(p.square, foe).length)) out.push(p.type);
  return out.sort((a, b) => (b === 'k' ? 1 : 0) - (a === 'k' ? 1 : 0) || WORTH[b] - WORTH[a]);
}
const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** Why a good move is good, in one sentence. */
export function why(fen: string, v: View): string {
  const c = new Chess(fen), m = step(c, v.move); if (!m) return ''; const mate = v.score > 0 ? mateIn(v.score) : null, them = SIDE[c.turn()], me = NAME[m.piece];
  if (c.isCheckmate()) return 'It is checkmate.'; if (mate) return `It forces checkmate in ${mate}.`;
  const safe = !c.attackers(m.to, c.turn()).length, hit = targets(c, m), gain = swing(fen, v.line, m.color);
  if (hit.length > 1 && safe) return `Your ${me} attacks the ${and(hit.map((t) => NAME[t]))} at the same time.`;
  if (m.promotion) return `Your pawn becomes a ${NAME[m.promotion]}.`;
  if (m.captured) { const free = !c.attackers(m.to, c.turn()).length; return free ? `It takes a ${NAME[m.captured]} that nobody is guarding.` : gain > 0 ? `It takes a ${NAME[m.captured]}, and you come out ahead.` : `It trades off a ${NAME[m.captured]}.`; }
  if (m.isKingsideCastle() || m.isQueensideCastle()) return 'It tucks your king away and brings a rook into the game.';
  const was = new Chess(fen).attackers(m.from, c.turn()).length > 0 && m.piece !== 'p';
  if (c.inCheck()) return gain > 0 ? 'It gives check, and wins something next.' : 'It gives check, so they must answer it.';
  if (hit.length && safe) return `It attacks the ${NAME[hit[0]]}.`;
  if (was && safe) return `It gets your ${me} out of danger.`;
  if (gain >= 2) return 'It sets up something they cannot stop, and you win material.';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (m.color === 'w' ? '1' : '8')) return `It brings your ${me} into the game.`;
  if (m.piece === 'p' && 'cdef'.includes(m.to[0])) return 'It claims room in the middle of the board.';
  return `It puts your ${me} on a better square against ${them}.`;
}

/** What is wrong with a move, from the best answer to it. `fen` is the position after the move. */
export function trouble(fen: string, answer: View): string {
  const c = new Chess(fen), them = SIDE[c.turn()], me = c.turn() === 'w' ? 'b' : 'w', mate = answer.score > 0 ? mateIn(answer.score) : null, m = step(c, answer.move); if (!m) return '';
  if (c.isCheckmate()) return `${them} can checkmate you at once.`; if (mate) return `${them} can now force checkmate in ${mate}.`;
  const loss = -swing(fen, answer.line, me), hit = targets(c, m);
  if (m.captured && !c.attackers(m.to, me).length) return `${them} can take your ${NAME[m.captured]} on ${m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to} for nothing.`;
  if (m.captured && loss > 0) return `${them} can take your ${NAME[m.captured]} on ${m.to} and come out ahead.`;
  if (hit.length > 1) return `${them} can attack your ${and(hit.map((t) => NAME[t]))} at the same time, with the ${NAME[m.piece]} to ${m.to}.`;
  if (hit.length) return `${them} can go after your ${NAME[hit[0]]}, with the ${NAME[m.piece]} to ${m.to}.`;
  return `${them} gets the better of it with ${m.san}.`;
}
/** A move in words: "horse to f3". */
export function spoken(fen: string, u: string): string { const c = new Chess(fen), m = step(c, u); if (!m) return u; if (m.isKingsideCastle()) return 'castle on the short side'; if (m.isQueensideCastle()) return 'castle on the long side'; return `${NAME[m.piece]} ${m.captured ? 'takes on' : 'to'} ${m.to}${m.promotion ? ` and becomes a ${NAME[m.promotion]}` : ''}`; }
