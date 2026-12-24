// What two computers must agree on in an online match, and when to believe the other one. No network code here, so all of it can be tested.
import { Match, other, type Color, type Saved, type TimeControl } from '../chess/match';

export interface Seat { id: string; name: string }
/** Everything about a room. Each change raises `rev`; the higher `rev` wins. */
export interface Room { v: 1; rev: number; game: number; time: TimeControl | null; seats: Record<Color, Seat | null>; match: Saved | null; hold?: Hold }
/** A pause. It counts up by itself, apart from `rev`, so pausing can never clash with a move made at the same moment. */
export interface Hold { n: number; by: Color | null }

export const CODE = /^[a-z2-9]{12}$/;
/** Room codes are long enough that nobody can stumble into a match by guessing. */
export function newCode(): string { const a = 'abcdefghjkmnpqrstuvwxyz23456789', out: string[] = []; while (out.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && out.length < 12) out.push(a[b % 31]); return out.join(''); }
export const cleanName = (s: unknown, d = 'Friend') => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 18) : '') || d;

export const openRoom = (me: Seat, side: Color, time: TimeControl | null): Room => ({ v: 1, rev: 1, game: 1, time, seats: { w: side === 'w' ? me : null, b: side === 'b' ? me : null }, match: null });
export const seatOf = (r: Room, id: string): Color | null => (r.seats.w?.id === id ? 'w' : r.seats.b?.id === id ? 'b' : null);
export const emptySeat = (r: Room): Color | null => (r.seats.w ? (r.seats.b ? null : 'b') : 'w');
export const namesOf = (r: Room): Record<Color, string> => ({ w: r.seats.w?.name ?? 'Brass', b: r.seats.b?.name ?? 'Steel' });

/** Sit down in the empty chair and start the first game. */
export function join(r: Room, me: Seat): Room | null {
  const side = emptySeat(r); if (!side || seatOf(r, me.id)) return null;
  const n = { ...r, rev: r.rev + 1, seats: { ...r.seats, [side]: me } }; return { ...n, match: new Match(n.time, namesOf(n)).save() };
}
export function withMatch(r: Room, m: Match): Room { return { ...r, rev: r.rev + 1, match: m.save() }; }
export function rematch(r: Room): Room { const n = { ...r, rev: r.rev + 1, game: r.game + 1, seats: { w: r.seats.b, b: r.seats.w }, hold: undefined }; return { ...n, match: new Match(n.time, namesOf(n)).save() }; }

const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const REASONS = ['checkmate', 'stalemate', 'repetition', 'fifty', 'material', 'resign', 'time', 'agreed', 'bare'];
/** Check the shape of anything that arrives, and rebuild it from known parts. Null means ignore it. */
export function readRoom(x: unknown): Room | null {
  try {
    const r = x as Room; if (r?.v !== 1 || !Number.isInteger(r.rev) || r.rev < 1 || r.rev > 1e6 || !Number.isInteger(r.game) || r.game < 1) return null;
    const time = r.time === null ? null : num(r.time?.minutes) && r.time.minutes <= 180 && num(r.time.increment) && r.time.increment <= 60 ? { minutes: r.time.minutes, increment: r.time.increment } : undefined; if (time === undefined) return null;
    const seat = (s: Seat | null): Seat | null => { if (!s) return null; if (typeof s.id !== 'string' || !/^[\w-]{8,64}$/.test(s.id)) throw 0; return { id: s.id, name: cleanName(s.name) }; };
    const room: Room = { v: 1, rev: r.rev, game: r.game, time, seats: { w: seat(r.seats.w), b: seat(r.seats.b) }, match: null };
    if (r.hold !== undefined) { if (!Number.isInteger(r.hold?.n) || r.hold.n < 1 || r.hold.n > 1e6 || ![null, 'w', 'b'].includes(r.hold.by)) return null; room.hold = { n: r.hold.n, by: r.hold.by }; }
    if (r.match) {
      const m = r.match; if (typeof m.pgn !== 'string' || m.pgn.length > 20_000 || !num(m.clock?.w) || !num(m.clock?.b)) return null;
      const res = m.result; if (res && (!REASONS.includes(res.reason) || ![null, 'w', 'b'].includes(res.winner))) return null;
      const saved: Saved = { v: 1, pgn: m.pgn, time, clock: { w: m.clock.w, b: m.clock.b }, names: namesOf(room), result: res ? { winner: res.winner, reason: res.reason } : null };
      const played = Match.load(saved); if (played.chess.getHeaders().SetUp === '1') return null; // no invented positions
      if (res && ['checkmate', 'stalemate'].includes(res.reason) && !played.chess.isCheckmate() && !played.chess.isStalemate()) return null;
      room.match = saved;
    }
    return room;
  } catch { return null; }
}

/** What I have agreed to, or asked for, that lets the other side change more than their own move. */
export interface Consent { undo: boolean; draw: boolean; rematch: boolean }
export const NONE: Consent = { undo: false, draw: false, rematch: false };

const moves = (r: Room) => (r.match ? Match.load(r.match).chess.history() : []);
/** Which of two pauses is the later. If both changed at once, paused wins, then brass. */
export const laterHold = (a?: Hold, b?: Hold): Hold | undefined => { if (!a || !b) return a ?? b; if (a.n !== b.n) return a.n > b.n ? a : b; const k = (h: Hold) => (h.by === 'w' ? 2 : h.by === 'b' ? 1 : 0); return k(a) >= k(b) ? a : b; };
const tie = (r: Room) => JSON.stringify([!r.match?.result, r.seats, r.match?.result, r.match?.pgn]);
/** Should their version replace mine? Newer wins, but nobody may move my pieces, end my game or take moves back without my say. */
export function believe(mine: Room | null, theirs: Room, me: string, ok: Consent): boolean {
  if (!mine) return true;
  if (theirs.rev < mine.rev || (theirs.rev === mine.rev && tie(theirs) >= tie(mine))) return false;
  const side = seatOf(mine, me); if (!side) return true; // watching
  if (theirs.game !== mine.game) return theirs.game > mine.game && seatOf(theirs, me) !== null && (ok.rematch || !!mine.match?.result);
  if (seatOf(theirs, me) !== side) return false;
  const foe = other(side); if (mine.seats[foe] && theirs.seats[foe]?.id !== mine.seats[foe]!.id) return false;
  if (!mine.match) return true; if (!theirs.match) return false;
  const a = moves(mine), b = moves(theirs), same = b.length >= a.length && a.every((m, i) => m === b[i]);
  if (!same) {
    const back = b.every((m, i) => m === a[i]), end = theirs.match.result;
    // They resigned, agreed or saw the flag fall at the very moment I moved: the ending stands, without my last move
    if (back && end && b.length === a.length - 1 && (a.length % 2 === 1 ? 'w' : 'b') === side) return (end.reason === 'resign' && end.winner === side) || (end.reason === 'agreed' && ok.draw) || (['time', 'bare'].includes(end.reason) && !!mine.time);
    return ok.undo && back;
  }
  if (b.length > a.length + 1) return false;
  if (b.length === a.length + 1 && (a.length % 2 === 0 ? 'w' : 'b') !== foe) return false;
  const res = theirs.match.result; if (mine.match.result && !res) return ok.undo;
  if (!res || mine.match.result) return true;
  if (res.reason === 'resign') return res.winner === side;
  if (res.reason === 'agreed') return ok.draw;
  if (res.reason === 'time' || res.reason === 'bare') return !!mine.time;
  return true;
}
