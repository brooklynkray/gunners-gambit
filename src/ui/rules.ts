// The rule book: short pages with little boards. Knows nothing about the match being played.
import type { Color, PieceSymbol } from '../chess/match';
import type { Page } from '../chess/why';

export type Chapter = Page | 'draws';
type Art = Record<Color, Record<PieceSymbol, string>>;
/** A corner of a board. Capitals are brass, small letters steel, `.` empty; `go` squares get a dot, `hit` a ring, `bad` turn red. Rows run from the top. */
interface Board { rows: string[]; go?: string; hit?: string; bad?: string; says: string }
const CHAPTERS: [Chapter, string][] = [['moves', 'Moves'], ['check', 'Check'], ['pins', 'Pins'], ['castling', 'Castling'], ['special', 'Special'], ['draws', 'Draws']];

function board(art: Art, b: Board): string {
  const n = b.rows[0].length, has = (s: string | undefined, x: number, y: number) => ` ${s ?? ''} `.includes(` ${x}${y} `);
  return `<figure><div class="mini" style="--n:${n}" role="img" aria-label="${b.says}">${b.rows.flatMap((r, y) => [...r].map((p, x) => { const c: Color = p === p.toUpperCase() ? 'w' : 'b'; return `<i class="${(x + y) % 2 ? 'd' : ''}${has(b.go, x, y) ? ' go' : ''}${has(b.hit, x, y) ? ' hit' : ''}${has(b.bad, x, y) ? ' bad' : ''}">${p === '.' ? '' : `<img class="${c === 'w' ? 'brass' : 'steel'}" src="${art[c][p.toLowerCase() as PieceSymbol]}" alt="">`}</i>`; })).join('')}</div><figcaption>${b.says}</figcaption></figure>`;
}

function page(k: Chapter, art: Art, names: Record<PieceSymbol, string>): string {
  const b = (x: Board) => board(art, x), piece = (t: PieceSymbol, name: string, text: string, x: Board) => `<section><div><h3>${name}<small>${names[t]}</small></h3><p>${text}</p></div>${b(x)}</section>`;
  if (k === 'moves') return `<p>Brass moves first, then you take turns. Land on an enemy piece to take it. Nobody can jump over a piece, except knights.</p>
    ${piece('p', 'Pawn', 'Straight forward one square, or two on its first move. It takes diagonally, one square ahead. It never goes backwards.', { rows: ['.....', '.....', '.p.p.', '..P..', '.....'], go: '22 21', hit: '12 32', says: 'Dots: where it goes. Rings: what it takes.' })}
    ${piece('n', 'Knight', 'An L: two squares one way, then one to the side. The only piece that can jump.', { rows: ['.....', '.....', '..N..', '.....', '.....'], go: '10 30 01 41 03 43 14 34', says: 'Eight squares, all an L away.' })}
    ${piece('b', 'Bishop', 'Diagonally, as far as it likes. It stays on the same colour all game.', { rows: ['.....', '.....', '..B..', '.....', '.....'], go: '00 11 33 44 40 31 13 04', says: 'Diagonals only.' })}
    ${piece('r', 'Rook', 'Forwards, backwards or sideways, as far as it likes.', { rows: ['.....', '.....', '..R..', '.....', '.....'], go: '20 21 23 24 02 12 32 42', says: 'Straight lines only.' })}
    ${piece('q', 'Queen', 'A rook and a bishop in one. The strongest piece you have.', { rows: ['.....', '.....', '..Q..', '.....', '.....'], go: '20 21 23 24 02 12 32 42 00 11 33 44 40 31 13 04', says: 'Any direction, any distance.' })}
    ${piece('k', 'King', 'One square in any direction, but never onto a square the enemy is guarding.', { rows: ['.....', '.....', '..K..', '.....', '.....'], go: '11 21 31 12 32 13 23 33', says: 'One step at a time.' })}
    <p><b>What they are worth, roughly:</b> pawn 1, knight 3, bishop 3, rook 5, queen 9. The king is worth the whole game.</p>`;
  if (k === 'check') return `<p>If an enemy piece could take your king next move, you are <b>in check</b>. You must deal with it now. Any move that doesn't is not allowed, even with a piece on the far side of the board.</p><p>There are three ways out: <b>move</b> the king, <b>block</b> the line, or <b>take</b> the piece giving check. A knight's check can't be blocked.</p>
    <div class="pair">${b({ rows: ['....r', '.....', '.....', '...B.', '....K'], go: '42', hit: '40', bad: '44', says: 'In check from the rook. The bishop can block on the dot.' })}${b({ rows: ['k...R', 'p....', '.....', '...R.', '..K..'].map((r, i) => (i === 1 ? '...R.' : i === 3 ? '.....' : r)), bad: '00', says: 'Checkmate. Nowhere to go, nothing to block with.' })}</div>
    <p><b>Checkmate:</b> in check with no way out. The game is over. You never actually take the king.</p>`;
  if (k === 'pins') return `<p>This is the one that catches everybody. If a piece is the only thing standing between your king and an enemy queen, rook or bishop, it is <b>pinned</b>. Moving it would leave your king in check, so you can't.</p>
    <div class="pair">${b({ rows: ['..r..', '.....', '.....', '..N..', '..K..'], bad: '20', says: 'The knight is pinned by the rook. It cannot move at all.' })}${b({ rows: ['..r..', '.....', '.....', '..R..', '..K..'], go: '22 21', hit: '20', says: 'This rook is pinned too, but can move along the line, or take.' })}</div>
    <p><b>Getting out of it:</b> move your king off the line, put something else in the way, or take the piece doing the pinning.</p>`;
  if (k === 'castling') return `<p>Once a game, your king and a rook can move together. The king goes <b>two squares</b> towards the rook, and the rook hops over to the other side. To do it here, move the king two squares.</p>
    <div class="pair">${b({ rows: ['........', 'PPP..PPP', 'R...K..R'], go: '22 62', says: 'Before: the king can go either way.' })}${b({ rows: ['........', 'PPP..PPP', 'R....RK.'], says: 'After castling to the right.' })}</div>
    <p>You can only castle if:</p><ul><li>that king and that rook have never moved</li><li>there is nothing between them</li><li>you are not in check</li><li>the king doesn't pass over, or land on, a square the enemy is guarding</li></ul>`;
  if (k === 'special') return `<h3>Promotion</h3><p>Get a pawn to the far end and it becomes a queen, rook, bishop or knight. You choose, even if you still have your queen.</p>
    <h3>Taking in passing (en passant)</h3><p>If an enemy pawn uses its two square first move to land right beside your pawn, you can take it as if it had only moved one. You must do it straight away, or the chance is gone.</p>
    <div class="pair">${b({ rows: ['...p.', '.....', '..P..', '.....'], go: '31', says: 'The steel pawn is about to jump past.' })}${b({ rows: ['.....', '.....', '..Pp.', '.....'], go: '31', hit: '32', says: 'Move to the dot, and the pawn beside you is taken.' })}</div>`;
  return `<p>Nobody wins if:</p><ul><li><b>Stalemate:</b> the player to move is not in check, but has no legal move</li><li><b>Three times:</b> the same position comes up three times, with the same player to move</li><li><b>Fifty moves:</b> fifty moves each with nothing taken and no pawn moved</li><li><b>Not enough left:</b> neither side has the pieces to give checkmate</li><li><b>Agreed:</b> one player offers and the other accepts</li></ul>
    ${b({ rows: ['k....', '..Q..', '.K...', '.....'], says: 'Stalemate, with steel to move. The king is not in check, but has nowhere to go. A draw!' })}
    <h3>The clock</h3><p>Clocks start once both sides have moved. Run out of time and you lose, unless the other side has only a king left, which is a draw. The clocks stop while the match is paused.</p>`;
}

export const rulesCard = (paused: boolean) => `<h2>Rule book</h2>${paused ? '<p class="held">The match is paused. Take your time.</p>' : ''}<div class="tabs" role="group" aria-label="Chapters">${CHAPTERS.map(([k, t]) => `<button class="btn" data-ch="${k}">${t}</button>`).join('')}</div><div class="page" tabindex="-1"></div><button class="btn main" data-n style="width:100%">Back to the game</button>`;
export function wireRules(el: HTMLElement, first: Chapter, art: Art, names: Record<PieceSymbol, string>): void {
  const show = (k: Chapter) => { const p = el.querySelector<HTMLElement>('.page')!; p.innerHTML = page(k, art, names); p.scrollTop = 0; for (const b of el.querySelectorAll<HTMLElement>('[data-ch]')) { b.classList.toggle('on', b.dataset.ch === k); b.setAttribute('aria-pressed', String(b.dataset.ch === k)); } };
  for (const b of el.querySelectorAll<HTMLElement>('[data-ch]')) b.onclick = () => show(b.dataset.ch as Chapter); show(first);
}
