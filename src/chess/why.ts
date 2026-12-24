// Why a move is not allowed, in plain words. Everything said here is checked on the board first.
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

/** `squares` are the pieces to blame, to light up on the board. `page` is where the rule book explains it. */
export interface Refusal { text: string; squares: Square[]; page: Page }
export type Page = 'moves' | 'check' | 'pins' | 'castling' | 'special';
const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const HOW: Record<PieceSymbol, string> = {
  p: 'Pawns go straight forward one square, or two from where they start.', n: 'Knights move in an L: two squares one way, then one to the side.', b: 'Bishops only move diagonally.',
  r: 'Rooks only move in straight lines, not diagonally.', q: 'Queens move in straight lines or diagonally.', k: 'Kings move one square at a time.',
};
const foe = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const file = (s: string) => s.charCodeAt(0) - 97, rank = (s: string) => Number(s[1]) - 1, sq = (f: number, r: number) => `${'abcdefgh'[f]}${r + 1}` as Square, on = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const between = (a: Square, b: Square): Square[] => { const df = Math.sign(file(b) - file(a)), dr = Math.sign(rank(b) - rank(a)), out: Square[] = []; for (let f = file(a) + df, r = rank(a) + dr; on(f, r) && sq(f, r) !== b; f += df, r += dr) out.push(sq(f, r)); return out; };
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

/** The enemy pieces that would be attacking the king if this piece went there. */
function exposed(c: Chess, from: Square, to: Square): Square[] {
  const p = c.get(from)!, t = new Chess(c.fen()), passing = p.type === 'p' && from[0] !== to[0] && !c.get(to) ? (`${to[0]}${from[1]}` as Square) : null;
  t.remove(from); t.remove(to); if (passing) t.remove(passing); t.put(p, to);
  return t.attackers(t.findPiece({ type: 'k', color: p.color })[0], foe(p.color));
}

/** Squares the piece could reach if its own king's safety did not matter. */
function reach(c: Chess, from: Square): Square[] {
  const p = c.get(from)!, f = file(from), r = rank(from), out: Square[] = [], free = (a: number, b: number) => on(a, b) && c.get(sq(a, b))?.color !== p.color;
  if (p.type === 'p') {
    const up = p.color === 'w' ? 1 : -1; if (on(f, r + up) && !c.get(sq(f, r + up))) { out.push(sq(f, r + up)); if (r === (up > 0 ? 1 : 6) && !c.get(sq(f, r + 2 * up))) out.push(sq(f, r + 2 * up)); }
    for (const s of [-1, 1]) if (on(f + s, r + up) && (c.get(sq(f + s, r + up))?.color === foe(p.color) || c.fen().split(' ')[3] === sq(f + s, r + up))) out.push(sq(f + s, r + up));
    return out;
  }
  const line = [[1, 0], [-1, 0], [0, 1], [0, -1]], diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]], steps = p.type === 'n' ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] : p.type === 'b' ? diag : p.type === 'r' ? line : [...line, ...diag];
  for (const [a, b] of steps) for (let i = 1; i < (p.type === 'n' || p.type === 'k' ? 2 : 8) && free(f + a * i, r + b * i); i++) { out.push(sq(f + a * i, r + b * i)); if (c.get(sq(f + a * i, r + b * i))) break; }
  return out;
}

const named = (c: Chess, s: Square) => `the ${NAME[c.get(s)!.type]} on ${s}`;
/** The move obeys how the piece moves, but the king would be left in danger. */
function danger(c: Chess, from: Square, by: Square[], going?: Square): Refusal {
  const p = c.get(from)!, who = list(by.map((s) => named(c, s))), checks = c.attackers(c.findPiece({ type: 'k', color: p.color })[0], foe(p.color));
  if (p.type === 'k') return { text: going ? `Your king can't go to ${going}: ${who} ${by.length > 1 ? 'are' : 'is'} guarding it.` : `Every square your king could go to is guarded by the other side.`, squares: by, page: 'check' };
  if (checks.length > 1) return { text: `You are in check twice, from ${list(checks.map((s) => named(c, s)))}. Only your king can move.`, squares: checks, page: 'check' };
  if (checks.length) return { text: `You are in check from ${named(c, checks[0])}, and that doesn't stop it. Move your king, block it, or take it.`, squares: checks, page: 'check' };
  return { text: `That ${NAME[p.type]} is pinned. If it moves, ${who} can take your king.`, squares: by, page: 'pins' };
}

function castling(c: Chess, from: Square, to: Square): Refusal {
  const p = c.get(from)!, r = from[1], short = to[0] === 'g', rights = c.getCastlingRights(p.color), corner = `${short ? 'h' : 'a'}${r}` as Square, rook = c.get(corner), page = 'castling' as const, enemy = foe(p.color);
  if (rook?.type !== 'r' || rook.color !== p.color) return { text: `You can't castle that way: there is no rook of yours on ${corner}.`, squares: [], page };
  if (!rights.k && !rights.q) return { text: "You can't castle: your king has moved, or both of your rooks have.", squares: [from], page };
  if (!(short ? rights.k : rights.q)) return { text: `You can't castle that way: the rook on ${corner} has moved.`, squares: [corner], page };
  const full = between(from, corner).filter((s) => c.get(s)); if (full.length) return { text: `You can't castle yet: ${full.length > 1 ? 'there are pieces' : `${named(c, full[0])} is`} between your king and rook.`, squares: full, page };
  const now = c.attackers(from, enemy); if (now.length) return { text: `You can't castle while you are in check from ${list(now.map((s) => named(c, s)))}.`, squares: now, page };
  const over = `${short ? 'f' : 'd'}${r}` as Square, pass = c.attackers(over, enemy); if (pass.length) return { text: `You can't castle through check: ${list(pass.map((s) => named(c, s)))} ${pass.length > 1 ? 'are' : 'is'} guarding ${over}.`, squares: pass, page };
  const land = c.attackers(to, enemy); return { text: `You can't castle into check: ${list(land.map((s) => named(c, s)))} ${land.length > 1 ? 'are' : 'is'} guarding ${to}.`, squares: land, page };
}

function pawn(c: Chess, from: Square, to: Square): Refusal {
  const p = c.get(from)!, up = p.color === 'w' ? 1 : -1, df = file(to) - file(from), dr = (rank(to) - rank(from)) * up, t = c.get(to), page = 'moves' as const;
  if (dr < 0) return { text: 'Pawns never go backwards.', squares: [], page };
  if (df === 0) {
    const ahead = sq(file(from), rank(from) + up), stop = c.get(ahead) ? ahead : t && dr === 2 ? to : null, first = rank(from) === (up > 0 ? 1 : 6);
    if (stop && (dr === 1 || (dr === 2 && first))) return { text: `Your pawn is blocked by ${c.get(stop)!.color === p.color ? 'your own ' + NAME[c.get(stop)!.type] : 'the ' + NAME[c.get(stop)!.type]} on ${stop}. Pawns can't jump, or take straight ahead.`, squares: [stop], page };
    if (dr === 2 && !first) return { text: 'A pawn can only go two squares on its very first move.', squares: [], page };
    return { text: HOW.p, squares: [], page };
  }
  if (Math.abs(df) === 1 && dr === 1) {
    const beside = sq(file(to), rank(from)), b = c.get(beside);
    if (b?.type === 'p' && b.color !== p.color && rank(from) === (up > 0 ? 4 : 3)) return { text: `You can only take in passing straight after the pawn on ${beside} moves two squares.`, squares: [beside], page: 'special' };
    return { text: 'Pawns only move diagonally when they are taking something, and that square is empty.', squares: [], page };
  }
  return { text: `${HOW.p} They take one square diagonally.`, squares: [], page };
}

/** Why the piece on `from` may not go to `to`, or, with no `to`, why it cannot go anywhere. Null: nothing is stopping it. */
export function whyNot(c: Chess, from: Square, to: Square | null = null): Refusal | null {
  const p = c.get(from); if (!p || p.color !== c.turn()) return null; const can = reach(c, from), home = p.type === 'k' && from === (p.color === 'w' ? 'e1' : 'e8'), castles = home && to !== null && to[1] === from[1] && 'cg'.includes(to[0]);
  if (to === null) {
    if (c.moves({ square: from }).length) return null;
    if (can.length) return danger(c, from, [...new Set(can.flatMap((s) => exposed(c, from, s)))]);
    if (p.type === 'p') { const next = sq(file(from), rank(from) + (p.color === 'w' ? 1 : -1)); return pawn(c, from, next); }
    return { text: `That ${NAME[p.type]} has nowhere to go: your own pieces are in the way.`, squares: [], page: 'moves' };
  }
  if (to === from || ((castles || can.includes(to)) && c.moves({ square: from, verbose: true }).some((m) => m.to === to))) return null;
  if (can.includes(to)) return danger(c, from, exposed(c, from, to), to);
  const t = c.get(to); if (t?.color === p.color) return { text: `Your own ${NAME[t.type]} is on ${to}.`, squares: [to], page: 'moves' };
  if (castles) return castling(c, from, to);
  if (p.type === 'p') return pawn(c, from, to);
  const df = Math.abs(file(to) - file(from)), dr = Math.abs(rank(to) - rank(from)), aligned = p.type === 'b' ? df === dr : p.type === 'r' ? !df || !dr : p.type === 'q' ? df === dr || !df || !dr : false;
  const stop = aligned ? between(from, to).find((s) => c.get(s)) : undefined;
  if (stop) return { text: `${c.get(stop)!.color === p.color ? `Your own ${NAME[c.get(stop)!.type]}` : `The ${NAME[c.get(stop)!.type]}`} on ${stop} is in the way. Only knights can jump.`, squares: [stop], page: 'moves' };
  return { text: HOW[p.type], squares: [], page: 'moves' };
}
