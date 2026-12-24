// The flat board: the same match seen from straight above, for serious games.
import type { Color, Match, PieceSymbol, Square } from '../chess/match';
import type { Marks } from '../scene/table';

export class Flat {
  readonly el = document.createElement('div'); private b = document.createElement('div'); private cells = new Map<Square, HTMLElement>(); private side: Color = 'w'; private lifted: HTMLElement | null = null;
  constructor(private art: Record<Color, Record<PieceSymbol, string>>) { this.el.id = 'flat'; this.el.hidden = true; this.b.className = 'b'; this.el.append(this.b); this.turn('w'); }
  turn(side: Color): void {
    this.side = side; this.b.replaceChildren(); this.cells.clear();
    for (let i = 0; i < 64; i++) { const k = side === 'w' ? i : 63 - i, f = k % 8, r = 7 - (k >> 3), sq = `${'abcdefgh'[f]}${r + 1}` as Square, d = document.createElement('div'); d.dataset.sq = sq; d.className = (f + r) % 2 ? 'q' : 'q d'; if (i % 8 === 0) d.innerHTML += `<em class="r">${r + 1}</em>`; if (i >= 56) d.innerHTML += `<em class="f">${'abcdefgh'[f]}</em>`; this.cells.set(sq, d); this.b.append(d); }
  }
  size(p: { l: number; r: number; t: number; b: number }): void { const s = Math.floor(Math.min(innerWidth - p.l - p.r, innerHeight - p.t - p.b) - 34); this.b.style.width = `${s}px`; this.el.style.padding = `${p.t}px ${p.r}px ${p.b}px ${p.l}px`; }
  draw(match: Match, m: Marks, side: Color): void {
    if (side !== this.side) this.turn(side); this.lifted = null;
    const go = new Map(m.legal.map((l) => [l.to, !!l.captured]));
    for (const [sq, d] of this.cells) {
      const p = match.chess.get(sq), key = p ? p.color + p.type : ''; if (d.dataset.p !== key) { d.dataset.p = key; d.querySelector('img')?.remove(); if (p) { const i = new Image(); i.src = this.art[p.color][p.type]; i.className = p.color === 'w' ? 'brass' : 'steel'; i.alt = ''; d.append(i); } } else { const i = d.querySelector('img'); if (i) { i.style.transform = ''; i.style.zIndex = ''; } }
      const dark = (sq.charCodeAt(0) + Number(sq[1])) % 2 === 0; d.className = `q${dark ? ' d' : ''}${m.last && (m.last.from === sq || m.last.to === sq) ? ' last' : ''}${m.selected === sq ? ' sel' : ''}${m.check === sq ? ' chk' : ''}${go.has(sq) ? (go.get(sq) ? ' hit' : ' go') : ''}${m.cursor === sq ? ' cur' : ''}${m.hint?.includes(sq) ? ' hint' : ''}${m.blame?.includes(sq) ? ' blame' : ''}`;
    }
  }
  pick(x: number, y: number): Square | null { return ((document.elementsFromPoint(x, y).find((e) => (e as HTMLElement).dataset?.sq) as HTMLElement | undefined)?.dataset.sq as Square) ?? null; }
  drag(sq: Square, x: number, y: number): void { const d = this.cells.get(sq), i = d?.querySelector('img'); if (!d || !i) return; const r = d.getBoundingClientRect(); i.style.transform = `translate(${x - r.left - r.width / 2}px, ${y - r.top - r.height / 2}px) scale(1.15)`; i.style.zIndex = '9'; d.style.zIndex = '9'; this.lifted = d; }
  release(): void { if (this.lifted) { this.lifted.style.zIndex = ''; const i = this.lifted.querySelector('img'); if (i) i.style.transform = ''; } this.lifted = null; }
}
