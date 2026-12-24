// One game of chess: rules, clocks and results. Knows nothing about screens, so online play can drive the same object.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type { Color, Move, PieceSymbol, Square };
export type Reason = 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'resign' | 'time' | 'agreed' | 'bare';
export interface Result { winner: Color | null; reason: Reason }
export interface TimeControl { minutes: number; increment: number }
export interface Saved { v: 1; pgn: string; time: TimeControl | null; clock: Record<Color, number>; names: Record<Color, string>; result: Result | null }

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

export class Match {
  readonly chess = new Chess();
  result: Result | null = null;
  clock: Record<Color, number>;
  /** Clock readings before each move, so taking a move back gives the time back too. */
  private readings: Record<Color, number>[] = [];

  /** Where it started, when that is not the usual place. */
  from: string | undefined;

  constructor(readonly time: TimeControl | null = null, public names: Record<Color, string> = { w: 'Brass', b: 'Steel' }) {
    const ms = (time?.minutes ?? 0) * 60_000;
    this.clock = { w: ms, b: ms };
  }

  /** A match that begins from some other position: a drill. */
  static at(fen: string, names?: Record<Color, string>): Match { const m = new Match(null, names); m.chess.load(fen); m.from = fen; m.result = m.judge(); return m; }

  get turn(): Color { return this.chess.turn(); }
  get moves(): Move[] { return this.chess.history({ verbose: true }); }
  get last(): Move | undefined { return this.moves.at(-1); }
  /** Clocks start once both sides have moved, as over the board courtesy allows. */
  get running(): boolean { return !!this.time && !this.result && this.chess.history().length >= 2; }

  legal(from: Square): Move[] { return this.result ? [] : this.chess.moves({ square: from, verbose: true }); }

  needsPromotion(from: Square, to: Square): boolean { return this.legal(from).some((m) => m.to === to && !!m.promotion); }

  play(from: Square, to: Square, promotion?: PieceSymbol): Move | null {
    const found = this.legal(from).find((m) => m.to === to && (!m.promotion || m.promotion === (promotion ?? 'q')));
    if (!found) return null;
    const side = this.turn, before = { ...this.clock }, ran = this.running;
    const move = this.chess.move({ from, to, promotion: found.promotion });
    this.readings.push(before);
    if (ran) this.clock[side] += this.time!.increment * 1000;
    this.result = this.judge();
    return move;
  }

  private judge(): Result | null {
    const c = this.chess;
    if (c.isCheckmate()) return { winner: other(c.turn()), reason: 'checkmate' };
    if (c.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (c.isInsufficientMaterial()) return { winner: null, reason: 'material' };
    if (c.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
    if (c.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty' };
    return null;
  }

  /** Take time off the player to move. Returns true at the moment a flag falls. */
  tick(ms: number): boolean {
    if (!this.running) return false;
    const side = this.turn;
    this.clock[side] = Math.max(0, this.clock[side] - ms);
    if (this.clock[side] > 0) return false;
    // A bare king cannot win on time
    const bare = !this.chess.board().flat().some((p) => p && p.color === other(side) && p.type !== 'k');
    this.result = bare ? { winner: null, reason: 'bare' } : { winner: other(side), reason: 'time' };
    return true;
  }

  undo(): Move | null {
    if (this.result && !['checkmate', 'stalemate', 'repetition', 'fifty', 'material'].includes(this.result.reason)) return null;
    const m = this.chess.undo();
    if (!m) return null;
    const back = this.readings.pop();
    if (back) this.clock = back;
    this.result = null;
    return m;
  }

  resign(side: Color): void { this.result ??= { winner: other(side), reason: 'resign' }; }
  agreeDraw(): void { this.result ??= { winner: null, reason: 'agreed' }; }

  /** Pieces this side has captured, best first. */
  captured(by: Color): PieceSymbol[] {
    return this.moves.filter((m) => m.color === by && m.captured).map((m) => m.captured!).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  }

  /** How far ahead on material this side is, promotions included. */
  lead(side: Color): number {
    let n = 0;
    for (const p of this.chess.board().flat()) if (p) n += p.color === side ? VALUE[p.type] : -VALUE[p.type];
    return n;
  }

  kingSquare(side: Color): Square { return this.chess.findPiece({ type: 'k', color: side })[0]; }

  save(): Saved { return { v: 1, pgn: this.chess.pgn(), time: this.time, clock: { ...this.clock }, names: { ...this.names }, result: this.result }; }

  static load(s: Saved): Match {
    const m = new Match(s.time, s.names);
    m.chess.loadPgn(s.pgn);
    m.clock = { ...s.clock };
    m.readings = m.chess.history().map(() => ({ ...s.clock }));
    m.result = s.result ?? m.judge();
    return m;
  }
}
