import './ui/style.css';
import { Match, other, type Color, type Move, type PieceSymbol, type Square, type TimeControl } from './chess/match';
import { Stage, type Quality } from './scene/stage';
import { liftHorse, makePieces } from './scene/pieces';
import { Fx } from './scene/fx';
import { portraits, Table, type Marks } from './scene/table';
import { Sound } from './audio/sound';
import { Flat } from './ui/flat';
import { crest } from './ui/crest';
import { LINES, Online, type Desk } from './net/online';
import type { Room } from './net/room';
import { whyNot, type Refusal } from './chess/why';
import { rulesCard, wireRules, type Chapter } from './ui/rules';
import { Brain } from './engine/brain';
import { BOTS, botOf, choose, type BotId, type Moment } from './engine/bots';
import { chance, grade, mateIn, NAME, spoken, trouble, why, type View } from './engine/coach';
import { report, type Report } from './engine/review';
import { setUp } from './engine/search';
import DRILLS from './engine/drills.json';
declare const __APP_VERSION__: string;

const ui = document.querySelector<HTMLElement>('#ui')!, canvas = document.querySelector<HTMLCanvasElement>('#view')!, params = new URLSearchParams(location.search);
const store = { get: <T>(k: string, d: T): T => { try { return (JSON.parse(localStorage.getItem(`gg.${k}`)!) as T) ?? d; } catch { return d; } }, set: (k: string, v: unknown) => localStorage.setItem(`gg.${k}`, JSON.stringify(v)), del: (k: string) => localStorage.removeItem(`gg.${k}`) };
const html = (s: string): HTMLElement => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild as HTMLElement; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const touch = matchMedia('(pointer: coarse)').matches;

const settings = { quality: (touch ? 'low' : 'high') as Quality, turn: true, flat: false, ...store.get('settings', {}) };
if (params.get('q')) settings.quality = params.get('q') as Quality;
const RANKS: Record<PieceSymbol, string> = { p: 'Gunner', r: 'Field gun', n: 'Gun horse', b: 'Padre', q: 'Master Gunner', k: 'Commanding Officer' };
const TIMES: [string, string, TimeControl | null][] = [['None', 'no clock', null], ['3+2', 'blitz', { minutes: 3, increment: 2 }], ['5+3', 'blitz', { minutes: 5, increment: 3 }], ['10+5', 'rapid', { minutes: 10, increment: 5 }], ['30+0', 'long', { minutes: 30, increment: 0 }]];

const load = html(`<div id="load">${crest()}<i><b></b></i></div>`); ui.append(load);
const sound = new Sound(), stage = new Stage(canvas, settings.quality);
await Promise.all([document.fonts.load('600 40px Cinzel'), document.fonts.load('600 20px "Barlow Condensed"')]);
const horse = liftHorse(await stage.build((k) => { load.querySelector('b')!.style.width = `${k * 100}%`; }));
const kit = makePieces(horse), fx = new Fx(stage.airy, stage.scene), table = new Table(stage, kit, fx, { place: (k) => sound.place(k), capture: (g) => sound.capture(g), lift: () => sound.lift() });
const art = portraits(kit, stage.scene.environment!), flat = new Flat(art);

// ---- the match being played
let match = new Match(), playing = false, busy = 0, side: Color = 'w', selected: Square | null = null, cursor: Square | null = null, hover: Square | null = null, lowTick = 0, net: Online | null = null;
interface Solo { bot: BotId; seat: Color; coach: boolean }
interface Drill { n: number; step: number; slips: number; done: boolean }
interface Review { whole: Match; seat: Color | null; ply: number; report: Report | null; at: number }
let solo: Solo | null = null, drill: Drill | null = null, review: Review | null = null, hint: Square[] = [], blame: Square[] = [], thinking = false;
const uci = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');

const icon = (d: string) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const hud = html(`<div id="hud" hidden><div class="plate" data-top></div><div id="coach" role="status" hidden></div><div id="log"></div><div id="acts">
  ${[['undo', 'Undo', '<path d="M9 7H15a5 5 0 0 1 0 10H8M9 7l3-3M9 7l3 3"/>'], ['flip', 'Turn', '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"/>'], ['view', '2D', '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.500"/>'], ['rules', 'Rules', '<path d="M12 6.500C10 5 7 4.500 4 5v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.500-6 0-8 1.500zM12 6.500V19.500"/>'], ['draw', 'Draw', '<path d="M4 9h16M4 15h16"/>'], ['resign', 'Resign', '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'], ['menu', 'Menu', '<path d="M4 7h16M4 12h16M4 17h16"/>'], ['new', 'New', '<path d="M12 5v14M5 12h14"/>'], ['hint', 'Hint', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900V15h7v-1.100A6 6 0 0 0 12 3z"/>'], ['say', 'Say', '<path d="M4 5h16v11H10l-5 4v-4H4z"/>']].map(([k, t, d]) => `<button class="btn" data-act="${k}" aria-label="${t}">${icon(d)}<span>${t}</span></button>`).join('')}
  </div><div class="plate" data-bottom></div></div>`);
const call = html('<div id="call" class="serif" role="status"></div>');
ui.append(flat.el, hud, call);

const clockText = (ms: number) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return ms < 10_000 && ms > 0 ? (Math.floor(ms / 100) / 10).toFixed(1) : `${m}:${String(s % 60).padStart(2, '0')}`; };
const said = html('<div id="said" role="status"></div>'); ui.append(said);
const toast = (t: string, who?: Color) => { const e = html(`<div class="toast">${who ? `<i class="pip ${who}"></i><b>${esc(match.names[who])}</b>` : ''}<span>${esc(t)}</span></div>`); said.append(e); while (said.children.length > 3) said.firstChild!.remove(); setTimeout(() => e.classList.add('out'), 3600); setTimeout(() => e.remove(), 4100); };
const announce = (t: string) => { call.textContent = t; call.classList.remove('show'); void call.offsetWidth; call.classList.add('show'); };

function plates(): void {
  for (const [sel, c] of [['[data-top]', other(side)], ['[data-bottom]', side]] as [string, Color][]) {
    const lead = match.lead(c), el = hud.querySelector<HTMLElement>(sel)!; el.classList.toggle('turn', match.turn === c && !match.result); el.dataset.c = c;
    el.innerHTML = `<div class="who"><i class="pip ${c}"></i><span>${esc(match.names[c])}</span>${net ? `<small class="${net.isHere(c) ? 'here' : ''}">${c === net.side ? (net.up ? 'you' : 'offline') : net.isHere(c) ? 'here' : 'away'}</small>` : solo && c !== solo.seat && thinking ? '<small class="here">thinking</small>' : ''}</div><div class="clock"></div><div class="took">${match.captured(c).map((t) => `<img src="${art[other(c)][t]}" alt="${RANKS[t]}">`).join('')}${lead > 0 ? `<b>+${lead}</b>` : ''}</div>`;
  }
  clocks();
}
function clocks(): void { if (match.time) for (const el of hud.querySelectorAll<HTMLElement>('.plate')) { const c = el.dataset.c as Color, k = el.querySelector('.clock')!; k.textContent = clockText(match.clock[c]); k.classList.toggle('low', match.clock[c] < 20_000); } }
function log(): void {
  const h = (review?.whole ?? match).chess.history(), box = hud.querySelector('#log')!, now = review ? review.ply : h.length - 1, odd = (review?.whole ?? match).moves[0]?.color === 'b' ? 1 : 0; let o = '';
  const cell = (i: number) => (h[i] ? `<b data-ply="${i}" class="${i === now ? 'now' : ''} ${review?.report?.verdicts.find((v) => v.ply === i && ['mistake', 'blunder'].includes(v.grade)) ? 'bad' : ''}">${h[i]}</b>` : `<b>${i < 0 ? '...' : ''}</b>`);
  for (let i = -odd; i < h.length; i += 2) o += `<li><i>${(i + odd) / 2 + 1}</i>${cell(i)}${cell(i + 1)}</li>`;
  box.innerHTML = o ? `<ol>${o}</ol>` : `<p>${esc(match.names[match.turn])} ${match.from ? 'to move' : 'moves first'}. ${touch ? 'Tap' : 'Click'} a piece, or drag it.</p>`; if (review) box.querySelector('.now')?.scrollIntoView({ block: 'nearest' }); else box.scrollTop = box.scrollHeight;
}
const marks = (): Marks => ({ selected, legal: selected ? match.legal(selected) : [], last: match.last, check: match.chess.inCheck() ? match.kingSquare(match.turn) : null, cursor, hover: selected && hover && match.legal(selected).some((m) => m.to === hover) ? hover : null, hint, blame });
function show(all = true): void {
  const m = marks(); table.mark(m); if (settings.flat) flat.draw(match, m, side);
  if (!all) return; plates(); log();
  const b = (k: string) => hud.querySelector<HTMLButtonElement>(`[data-act=${k}]`)!; b('undo').disabled = !match.moves.length || (!!match.result && (!!net || ['resign', 'time', 'agreed', 'bare'].includes(match.result.reason))) || (!!net && (!net.side || !!net.pending || !match.moves.some((m) => m.color === net!.side))); b('draw').disabled = b('resign').disabled = !!match.result || (!!net && (!net.side || !!net.pending)); b('new').hidden = !!net; b('say').hidden = !net; if (solo) { b('new').hidden = true; b('undo').disabled = busy > 0 || !match.moves.some((m) => m.color === solo!.seat) || (!!match.result && ['resign', 'time', 'agreed', 'bare'].includes(match.result.reason)); b('draw').disabled = !!match.result || match.turn !== solo.seat; }
  b('hint').hidden = !(solo || drill); b('hint').disabled = !!match.result || !mine(); const alone = !!(drill || review); for (const k of ['undo', 'draw', 'resign']) b(k).hidden = alone; if (alone) b('new').hidden = true; hud.querySelector('#acts')!.classList.toggle('five', !!drill); b('say').disabled = !net?.side;
  b('view').querySelector('span')!.textContent = settings.flat ? '3D' : '2D';
}
function layout(): void {
  const narrow = matchMedia('(max-width: 820px), (max-aspect-ratio: 1/1)').matches; stage.pad = !playing ? { l: 0, r: 0, t: 0, b: 0 } : narrow ? { l: 0, r: 0, t: 84, b: 150 + (coachEl.hidden ? 0 : coachEl.offsetHeight + 10) } : { l: 0, r: 322, t: 0, b: 0 };
  stage.resize(); flat.size(stage.pad);
}
const save = () => { if (drill || review) return; if (net) { net.save(); return; } if (match.result && match.moves.length > 5) store.set('last', { ...match.save(), solo }); if (match.result || !match.moves.length) store.del('match'); else store.set('match', { ...match.save(), solo }); };

// ---- cards
let closeCard: (() => void) | null = null;
function card<T>(inner: string, wire: (el: HTMLElement, close: (v: T) => void) => void, escape?: T): Promise<T> {
  closeCard?.(); const back = document.activeElement as HTMLElement | null;
  return new Promise((done) => { const v = html(`<div id="veil"><div class="card" role="dialog" aria-modal="true">${inner}</div></div>`), close = (r: T) => { v.remove(); closeCard = null; back?.focus?.(); done(r); }; closeCard = escape === undefined ? () => {} : () => close(escape); ui.append(v); wire(v, close); (v.querySelector<HTMLInputElement>('[data-me][value=""]') ?? v.querySelector<HTMLElement>('.main, .btn'))?.focus({ preventScroll: true }); });
}
const ask = (title: string, text: string, yes: string, no: string) => card<boolean>(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn" data-n>${no}</button><button class="btn main" data-y>${yes}</button></div>`, (el, close) => { el.querySelector<HTMLElement>('[data-y]')!.onclick = () => close(true); el.querySelector<HTMLElement>('[data-n]')!.onclick = () => close(false); }, false);
const promote = (c: Color) => card<PieceSymbol | null>(`<h2>Promotion</h2><p>Your gunner made it. What will they become?</p><div class="picks">${(['q', 'r', 'b', 'n'] as const).map((t) => `<button class="btn" data-t="${t}"><img src="${art[c][t]}" alt="">${RANKS[t]}</button>`).join('')}</div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => close(b.dataset.t as PieceSymbol); }, null);

// ---- playing
const mine = () => (net ? net.myTurn : review ? false : solo ? match.turn === solo.seat : drill ? !drill.done && match.turn === side : true);
const myPiece = (sq: Square | null) => !!sq && !match.result && mine() && match.chess.get(sq)?.color === match.turn;
function select(sq: Square | null): void { selected = sq; quiet(); table.raise(sq); show(false); }

/** Show a move that has just been made, by either side, and what follows from it. */
async function moved(m: Move, quick: boolean): Promise<void> {
  const here = match, ply = match.moves.length; busy++; show(); await table.move(m, quick); if (here !== match) return; busy = Math.max(0, busy - 1); if (match.moves.length !== ply) return;
  if (match.result) { void finish(); return; }
  if (match.chess.inCheck()) { sound.check(); announce('Check'); }
  if (solo || drill) { void next(m); return; }
  if (settings.turn && !net) setTimeout(() => { if (here === match && playing && !match.result && match.turn !== side && settings.turn) { side = match.turn; stage.sit(side); show(); } }, 420);
}
async function tryMove(from: Square, to: Square, dragged = false): Promise<boolean> {
  if (busy || !mine() || !match.legal(from).some((m) => m.to === to)) return false;
  let promo: PieceSymbol | undefined;
  if (match.needsPromotion(from, to)) { const c = match, p = await promote(match.turn); if (!p || c !== match) { select(null); return false; } promo = p; }
  if (drill && !fits(from + to + (promo ?? ''))) { select(null); return false; }
  const m = match.play(from, to, promo); if (!m) return false;
  selected = hover = null; hint = []; quiet(); if (net) net.publish(); else save(); await moved(m, dragged);
  return true;
}
const WHY = { checkmate: 'by checkmate', resign: 'by resignation', time: 'on time', stalemate: 'Stalemate. No legal move left.', repetition: 'The same position came up three times.', fifty: 'Fifty moves without a capture or a pawn move.', material: 'Neither side has enough left to win.', agreed: 'Agreed between the players.', bare: 'Time ran out, but the other side had only a king left and could not win.' };
let ending: Match | null = null;
async function finish(): Promise<void> {
  const r = match.result!, here = match; if (ending === here) return; ending = here; if (drill) { solved(); return; } const me = net?.side ?? solo?.seat, foe = solo && botOf(solo.bot), lost = !!me && r.winner === other(me);
  if (solo) { thinking = false; coach(''); if (r.winner === solo.seat) store.set('beaten', { ...store.get('beaten', {}), [solo.bot]: true }); }
  const quote = foe ? remark(r.winner === solo!.seat ? 'beaten' : r.winner ? 'won' : 'drew') : '';
  save(); select(null); show(); cursor = null;
  if (r.winner) { if (r.reason === 'checkmate') announce('Checkmate'); if (lost) sound.drawn(); else sound.victory(); if (!settings.flat && !document.hidden) await table.topple(match.kingSquare(other(r.winner))); } else sound.drawn();
  await new Promise((d) => setTimeout(d, r.winner ? 900 : 500)); if (here !== match || !playing || !match.result) return;
  const a = await card<string>(`${crest()}<h2>${r.winner ? me === r.winner ? 'You win' : `${esc(match.names[r.winner])} wins` : 'Drawn'}</h2><p>${r.winner ? `${WHY[r.reason][0].toUpperCase()}${WHY[r.reason].slice(1)}, in ${Math.ceil(match.moves.length / 2)} moves.` : WHY[r.reason]}</p>${quote ? `<p class="quote">"${quote}"<br><small>${foe!.name}</small></p>` : ''}<button class="btn main" data-a="again" style="width:100%" ${net && !net.side ? 'hidden' : ''}>Rematch, swap sides</button>${match.moves.length > 5 ? '<button class="btn wide" data-a="review">Go over it with the coach</button>' : ''}<div class="row"><button class="btn" data-a="look">Look at the board</button><button class="btn" data-a="menu">Main menu</button></div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!); }, 'look');
  if (a === 'review') { const seat = me ?? null; if (net) { net.leave(); net = null; } void goOver(here, seat); return; }
  if (a === 'again' && net) net.request('rematch'); else if (a === 'again' && solo) start(new Match(match.time, { w: match.names.b, b: match.names.w }), other(solo.seat), { ...solo, seat: other(solo.seat) }); else if (a === 'again') start(new Match(match.time, { w: match.names.b, b: match.names.w })); else if (a === 'menu') title();
}
function start(m: Match, seat?: Color, s: Solo | null = null): void {
  closeCard?.(); rest(); quiet(); easing = 0; solo = s; match = m; ending = m.result ? m : null; playing = true; busy = 0; selected = cursor = hover = null; side = seat ?? (settings.turn ? match.turn : 'w'); titleEl.hidden = true; hud.hidden = false; flat.el.hidden = !settings.flat; table.sync(match); stage.sit(side); layout(); show(); sound.muster(); save();
  if (solo) { if (!m.moves.length) say1('hello'); void next(); }
}
function undo(): void { if (net) { net.request('undo'); return; } if (solo) { takeBack(); return; } if (busy || !match.undo()) return; ending = null; selected = null; table.sync(match); if (settings.turn) { side = match.turn; stage.sit(side); } save(); show(); sound.place(0.6); }
async function act(k: string): Promise<void> {
  const b = hud.querySelector<HTMLButtonElement>(`[data-act=${k}]`); if (b?.hidden || b?.disabled) return; sound.tap();
  if (k === 'undo') undo();
  else if (k === 'flip') { side = other(side); stage.recentre(side); show(); }
  else if (k === 'view') { settings.flat = !settings.flat; store.set('settings', settings); flat.el.hidden = !settings.flat; show(); }
  else if (k === 'rules') void rules();
  else if (k === 'say') void say();
  else if (k === 'hint') void giveHint();
  else if (k === 'draw' && solo) void offerDraw();
  else if (k === 'draw' && net) net.request('draw');
  else if (k === 'draw') { const c = match, me = match.turn; if (await ask('Offer a draw', `${esc(match.names[me])} offers a draw. Does ${esc(match.names[other(me)])} accept?`, 'Accept', 'Play on') && c === match && !match.result) { match.agreeDraw(); void finish(); } }
  else if (k === 'resign') { const c = match, me = net?.side ?? solo?.seat ?? match.turn; if (await ask('Resign?', `${esc(match.names[me])} lays down arms and ${esc(match.names[other(me)])} wins.`, 'Resign', 'Fight on') && c === match && !match.result) { match.resign(me); net?.publish(); void finish(); } }
  else if (k === 'new' && !net) { if (!match.moves.length || match.result || await ask('Start again?', 'This match will be lost.', 'New match', 'Keep playing')) start(new Match(match.time, match.names)); }
  else if (k === 'menu') void menu();
}
async function menu(): Promise<void> {
  const label = () => ({ sound: sound.muted ? 'Off' : 'On', turn: settings.turn ? 'On' : 'Off', quality: settings.quality === 'high' ? 'High' : 'Light', full: document.fullscreenElement ? 'On' : 'Off' });
  const clock = playing && match.running && (!net || !!net.side); if (!net) easing++;
  const a = await card<string>(`<h2>${playing ? 'At ease' : 'Settings'}</h2>${clock ? '<button class="btn wide" data-a="pause" style="margin:4px 0 10px">Pause the match</button>' : playing ? '' : '<button class="btn wide" data-a="book" style="margin:4px 0 10px">Rule book</button>'}<div class="set"><span>Sound</span><button class="btn" data-s="sound"></button></div><div class="set"><span>Turn the table after each move</span><button class="btn" data-s="turn"></button></div><div class="set"><span>Graphics</span><button class="btn" data-s="quality"></button></div><div class="set"><span>Full screen</span><button class="btn" data-s="full"></button></div>
    <p class="keys">${touch ? 'Drag an empty spot to look round the table. Pinch to zoom.' : 'Arrow keys and Enter move pieces. Drag an empty spot to look round, scroll to zoom. U undo, H hint, F turn, V flat board, M sound, R rule book, P pause.'}</p><button class="btn main" data-a="back" style="width:100%">${playing ? 'Back to the game' : 'Done'}</button>${playing ? '<div class="row"><button class="btn" data-a="menu">Leave to main menu</button></div>' : ''}`, (el, close) => {
    const paint = () => { const l = label(); for (const b of el.querySelectorAll<HTMLElement>('[data-s]')) b.textContent = l[b.dataset.s as 'turn']; }; paint();
    el.querySelector<HTMLElement>('[data-s=sound]')!.onclick = () => { sound.toggle(); paint(); };
    el.querySelector<HTMLElement>('[data-s=turn]')!.onclick = () => { settings.turn = !settings.turn; store.set('settings', settings); paint(); };
    el.querySelector<HTMLElement>('[data-s=quality]')!.onclick = () => { settings.quality = settings.quality === 'high' ? 'low' : 'high'; store.set('settings', settings); location.search = ''; if (!location.search) location.reload(); };
    el.querySelector<HTMLElement>('[data-s=full]')!.onclick = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).then(paint).catch(() => {}); };
    for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!);
  }, 'back');
  if (!net) easing = Math.max(0, easing - 1); if (a === 'menu') title(); else if (a === 'pause') void pause(); else if (a === 'book') void rules();
}
// ---- a move that is not allowed, the rule book, and pausing
let hush: (() => void) | null = null;
/** Stop explaining. */
function quiet(): void { blame = []; hush?.(); hush = null; }
function tell(r: Refusal): void {
  quiet(); sound.no(); blame = r.squares; const e = html(`<div class="toast why"><span>${esc(r.text)}</span><button class="btn">Rules</button></div>`); said.append(e); while (said.children.length > 3) said.firstChild!.remove();
  const t = setTimeout(() => { if (hush === end) { quiet(); show(false); } }, 9000), end = () => { clearTimeout(t); e.remove(); }; hush = end; e.querySelector('button')!.onclick = () => { quiet(); show(false); void rules(r.page); };
}
/** Say why this piece may not go there, or anywhere. It stays in hand, so you can try another square. */
function explain(from: Square, to: Square | null = null): void { const r = whyNot(match.chess, from, to); if (r) { tell(r); show(false); } }
/** Pressed a square that is neither one of your pieces nor a legal move. */
function missed(sq: Square): void {
  if (review || drill?.done || match.result) return; const p = match.chess.get(sq);
  if (selected) { explain(selected, sq); return; } if (!p) return;
  if (net && !net.side) return; const foe = net?.side ? other(net.side) : solo ? other(solo.seat) : other(match.turn);
  if (p.color === foe) tell({ text: `That piece belongs to ${match.names[foe]}.${mine() ? ` You have ${foe === 'w' ? 'steel' : 'brass'}.` : ''}`, squares: [], page: 'moves' }); else tell({ text: `Not yet. It is ${match.names[match.turn]}'s move.`, squares: [], page: 'moves' });
}
/** Above nought while a card has stopped the clocks here. Online, both sides stop together instead: see `Online.pause`. */
let easing = 0, reading = false, held: Color | null = null, unpause: (() => void) | null = null;
async function rules(first: Chapter = 'moves'): Promise<void> {
  if (reading) return; const n = net, here = match, stop = !!n?.side && match.running && !n.heldBy; if (stop) n.pause(true); if (!net) easing++; reading = true;
  await card<boolean>(rulesCard(match.running && (!n || !!n.heldBy)), (el, close) => { wireRules(el, first, art, RANKS); el.querySelector<HTMLElement>('[data-n]')!.onclick = () => close(true); }, true);
  reading = false; if (!n) { if (here === match) easing = Math.max(0, easing - 1); } else if (n === net) { if (stop) n.pause(false); else if (n.heldBy) void pauseCard(); }
}
async function pause(): Promise<void> { if (!playing || !match.running || (net && !net.side)) return; if (net) net.pause(true); await pauseCard(); }
async function pauseCard(): Promise<void> {
  const n = net, here = match; if (unpause || (n && !n.heldBy)) return; const by = n?.heldBy, theirs = !!n && by !== n.side; if (n) held = by!; else easing++;
  const a = await card<string>(`<h2>Paused</h2><p>${theirs ? `${esc(match.names[by!])} has stopped the clocks. They will start again when ${esc(match.names[by!])} is ready.` : n ? 'Both clocks have stopped. Your friend can see that you have paused.' : 'Both clocks have stopped.'}</p><div class="stopped">${(['w', 'b'] as const).map((c) => `<span><i class="pip ${c}"></i>${clockText(match.clock[c])}</span>`).join('')}</div>${theirs ? '<button class="btn wide" data-a="go" hidden>They have gone. Carry on</button>' : '<button class="btn main" data-a="go" style="width:100%">Carry on</button>'}<div class="row"><button class="btn" data-a="book">Rule book</button><button class="btn" data-a="menu">Main menu</button></div>`, (el, close) => {
    unpause = () => close('over'); for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!);
    // Nobody should be stuck because the other player paused and left
    if (theirs) { const t = setInterval(() => { if (!el.isConnected) clearInterval(t); else el.querySelector<HTMLElement>('[data-a=go]')!.hidden = n.isHere(by!) || !n.side; }, 1000); }
  }, theirs ? 'stay' : 'go');
  unpause = null; if (here !== match && !n) return; if (!n) easing = Math.max(0, easing - 1); else if (n !== net) return;
  if (a === 'menu') title(); else if (a === 'book') { await rules(); if (!n && here === match && playing) void pauseCard(); } else if (a === 'go') n?.pause(false); else if (a === 'stay' && n?.heldBy) setTimeout(() => { if (n === net && n.heldBy && !closeCard && !reading) void pauseCard(); }, 0);
}
const say = async () => { const l = await card<number>(`<h2>Say something</h2><div class="lines">${LINES.map((t, i) => `<button class="btn" data-l="${i}">${t}</button>`).join('')}</div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-l]')) b.onclick = () => close(Number(b.dataset.l)); }, -1); if (l >= 0) net?.say(l); };

// ---- a friend, somewhere else
const desk: Desk = {
  match: () => match, begin: (m, seat) => start(m, seat), refresh: () => { if (playing) show(); }, toast, ask, held(by) { show(); const c = by ?? held; held = by; if (c && c !== net?.side && (!by || reading)) toast(by ? 'I have paused the match.' : 'Ready. Play on.', c); if (by) { if (!reading) void pauseCard(); } else unpause?.(); }, sound: (k) => (k === 'join' ? sound.check() : sound.tap()), ended: () => { show(); void finish(); },
  theirMove(next) {
    const l = next.last!; if (!reading) closeCard?.(); if (busy) { table.finish(); busy = 0; } select(null);
    const m = match.play(l.from, l.to, l.promotion); if (!m) { desk.replace(next); return; } match.clock = next.clock; match.result = next.result; lowTick = 0;
    if (document.hidden) { table.sync(match); show(); if (match.result) void finish(); } else void moved(m, false);
  },
  replace(m) { match = m; busy = 0; ending = null; selected = hover = null; table.sync(m); show(); },
  waiting(url) {
    void card<string>(`${crest()}<h2>Invite your friend</h2><p>Send them this link. The match starts as soon as they sit down.</p><input class="link" readonly value="${esc(url)}" aria-label="Match link"><div class="row"><button class="btn main" data-copy>Copy link</button>${'share' in navigator ? '<button class="btn" data-share>Share</button>' : ''}</div><p class="wait"><i></i>Waiting for them. Keep this page open.</p><button class="btn" data-a="x" style="width:100%">Cancel</button>`, (el, close) => {
      const box = el.querySelector<HTMLInputElement>('.link')!; box.onfocus = () => box.select(); el.querySelector<HTMLElement>('[data-a]')!.onclick = () => close('x');
      el.querySelector<HTMLElement>('[data-copy]')!.onclick = async (e) => { try { await navigator.clipboard.writeText(url); } catch { box.select(); document.execCommand('copy'); } (e.target as HTMLElement).textContent = 'Copied'; };
      const sh = el.querySelector<HTMLElement>('[data-share]'); if (sh) sh.onclick = () => void navigator.share({ title: "Gunners' Gambit", text: 'Fancy a game of chess?', url }).catch(() => {});
    }, 'closed').then((a) => { if (a === 'x' || (net && !net.seated && !playing)) { net?.forget(); leave(); } });
  },
  invited(r, sit, take) {
    const host = r.seats.w ?? r.seats.b, clock = r.time ? `${r.time.minutes} minutes each, plus ${r.time.increment} seconds a move` : 'No clock';
    if (!sit) { void card<string>(`${crest()}<h2>This table is full</h2><p>${esc(r.seats.w?.name ?? '')} and ${esc(r.seats.b?.name ?? '')} are playing. You can watch.</p><button class="btn main" data-a="watch" style="width:100%">Watch the match</button><div class="row"><button class="btn" data-a="x">Main menu</button></div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!); }, 'x').then((a) => { if (a === 'watch') take(); else if (a === 'x' && !playing) leave(); }); return; }
    if (document.querySelector('[data-sit]')) return;
    void card<string>(`${crest()}<h2>${esc(host!.name)} wants a game</h2><p>You have ${sit === 'w' ? 'brass, and move first' : 'steel'}. ${clock}.</p><button class="btn main" data-sit style="width:100%">Take your seat</button><div class="row"><button class="btn" data-a="x">Not now</button></div>`, (el, close) => {
      const b = el.querySelector<HTMLButtonElement>('[data-sit]')!; b.onclick = () => { b.disabled = true; b.textContent = 'Sitting down...'; take(); setTimeout(() => { b.disabled = false; b.textContent = 'Try again'; }, 6000); }; el.querySelector<HTMLElement>('[data-a]')!.onclick = () => close('x');
    }, 'closed').then((a) => { if (a === 'x' || (net && !net.seated && !playing)) leave(); });
  },
  closed: () => title(),
};

// ---- playing the battery, with or without a coach
const brain = new Brain(), coachEl = hud.querySelector<HTMLElement>('#coach')!; let watch = 0, answer: ((v: boolean) => void) | null = null, spoke = 0, moods = new Set<string>(); const looks = new Map<string, Promise<View | null>>();
/** Stop whatever is being thought about: the board has changed under it. */
function rest(): void { watch++; brain.stop(); looks.clear(); answer?.(false); answer = null; thinking = false; solo = drill = review = null; hint = []; moods = new Set(); spoke = 0; coach(''); }
let heading = '';
function coach(text: string, buttons: [string, () => void, boolean?][] = [], head = drill ? heading : 'The coach'): void {
  heading = head;
  const was = coachEl.hidden ? 0 : coachEl.offsetHeight; coachEl.hidden = !text; coachEl.innerHTML = text ? `<h3><img src="${art.w.b}" alt="">${head}</h3><div>${text}</div>` : ''; if (buttons.length) { const row = html('<div class="row"></div>'); for (const [t, go, main] of buttons) { const b = html(`<button class="btn${main ? ' main' : ''}">${t}</button>`); b.onclick = () => { sound.tap(); go(); }; row.append(b); } coachEl.append(row); }
  if (playing && Math.abs(was - (coachEl.hidden ? 0 : coachEl.offsetHeight)) > 4) layout();
}
function look(ply = match.moves.length, ms = 550): Promise<View | null> {
  const key = `${match.from ?? ''}|${match.moves.slice(0, ply).map(uci).join()}`; let p = looks.get(key); if (!p) { p = brain.look(match, ply, ms); looks.set(key, p); void p.then((v) => { if (!v) looks.delete(key); }); } return p;
}
const before = () => match.last?.before ?? match.chess.fen();
const remark = (k: Moment): string => { const l = botOf(solo!.bot).lines[k]; return l[Math.floor(Math.random() * l.length)]; };
const say1 = (k: Moment) => { spoke = match.moves.length; toast(remark(k), other(solo!.seat)); };
function chatter(m: Move, score?: number): void {
  const now = match.moves.length, bots = m.color !== solo!.seat, big = !!m.captured && m.captured !== 'p'; if (now - spoke < 5) return;
  if (match.chess.inCheck() && bots && Math.random() < 0.6) say1('check'); else if (big && Math.random() < 0.55) say1(bots ? 'took' : 'lost');
  else if (score !== undefined && now > 16) { const mood = score > 320 ? 'ahead' : score < -320 ? 'behind' : ''; if (mood && !moods.has(mood)) { moods.add(mood); say1(mood); } }
}
/** Somebody has moved: whose turn is it, and what happens now? */
async function next(m?: Move): Promise<void> {
  if (drill) { void nextStep(); return; } if (!solo || match.result) return; const w = ++watch;
  if (match.turn === solo.seat) { if (solo.coach) { if (!m) coach('Your move. I will speak up if something looks wrong. Press Hint if you are stuck.'); void look(); } show(); return; }
  if (m) chatter(m);
  if (m && solo.coach && !(await approve(w))) return; if (w !== watch) return; await botMove(w);
}
/** The coach looks at your move before the other side answers. False: you took it back, or the match has moved on. */
async function approve(w: number): Promise<boolean> {
  const n = match.moves.length, last = match.last!, was = await look(n - 1), now = await look(n, 400); if (w !== watch) return false; if (!was || !now) return true;
  const mine = -now.score, g = grade(was.score, mine, was.move === uci(last)), threw = (mateIn(now.score) && now.score > 0) || chance(mine) < 85;
  if ((g === 'mistake' || g === 'blunder') && threw) {
    hint = [now.move.slice(0, 2) as Square, now.move.slice(2, 4) as Square]; show(false); sound.no();
    const on = await new Promise<boolean>((done) => { answer = done; coach(`${g === 'blunder' ? '<b class="bad">Careful!</b>' : '<b class="bad">Are you sure?</b>'} ${esc(trouble(match.chess.fen(), now))}`, [['Take it back', () => { answer = null; done(false); takeBack(); coach('Have another look. What are they threatening?'); }, true], ['Play on', () => { answer = null; done(true); }]]); });
    if (w !== watch) return false; hint = []; coach(''); show(false); return on;
  }
  coach(g === 'best' ? `<b>Good move.</b> ${esc(why(before(), { ...was, move: uci(last), score: mine, line: [uci(last), ...now.line] }))}` : g === 'good' ? 'That is fine.' : `Not bad, but there was better: ${esc(spoken(before(), was.move))}.`); return true;
}
async function botMove(w: number): Promise<void> {
  const s = solo!, bot = botOf(s.bot), here = match, t0 = performance.now(), left = match.time ? match.clock[match.turn] : Infinity, ms = left === Infinity ? 60_000 : Math.max(120, Math.min(2500, left / 25)); thinking = true; show();
  let c = await brain.bot(match, s.bot, ms); if (w !== watch || here !== match) return; c ??= choose(setUp(match.from, match.moves.map(uci)), bot, 250); if (!c) return;
  const pause = Math.min(left / 40, 550 + Math.random() * 650) - (performance.now() - t0); if (pause > 0) await new Promise((d) => setTimeout(d, pause)); while (easing && w === watch && here === match) await new Promise((d) => setTimeout(d, 150)); if (w !== watch || here !== match || match.result) return;
  thinking = false; const m = match.play(c.move.slice(0, 2) as Square, c.move.slice(2, 4) as Square, c.move[4] as PieceSymbol | undefined); if (!m) return; hint = []; chatter(m, c.score); save();
  if (document.hidden) { table.sync(match); show(); if (match.result) void finish(); else void next(m); } else void moved(m, false);
}
function takeBack(): void {
  if (busy || !solo || !match.moves.some((m) => m.color === solo!.seat)) return; if (match.result && ['resign', 'time', 'agreed', 'bare'].includes(match.result.reason)) return;
  watch++; thinking = false; answer?.(false); answer = null; brain.stop(); do { if (!match.undo()) break; } while (match.turn !== solo.seat); ending = null; selected = null; hint = []; table.sync(match); save(); coach(''); show(); sound.place(0.6); void next(match.last);
}
async function giveHint(): Promise<void> {
  if (!mine() || match.result || busy) return; const n = match.moves.length, here = match, deep = hint.length === 1; if (hint.length === 2) return; if (!deep) coach('Let me see...');
  const v: View | null = drill ? { move: DRILLS[drill.n].line[drill.step] ?? '', score: 0, line: [], depth: 0 } : await look(); if (here !== match || match.moves.length !== n || !v?.move) return;
  const f = v.move.slice(0, 2) as Square, t = v.move.slice(2, 4) as Square, fen = match.chess.fen(), said = spoken(fen, v.move);
  if (!deep) { hint = [f]; coach(`Look at your ${NAME[match.chess.get(f)!.type]} on ${f}. Press Hint again and I will show you where.`); } else { hint = [f, t]; coach(`<b>${esc(said[0].toUpperCase() + said.slice(1))}.</b> ${drill ? '' : esc(why(fen, v))}`); } if (drill) drill.slips++; show(false);
}
async function offerDraw(): Promise<void> {
  const here = match, n = match.moves.length, foe = other(solo!.seat); if (match.turn === foe) return; const v = await look(); if (here !== match || match.moves.length !== n || match.result || !v) return;
  if (n >= 20 && v.score > (n >= 60 ? -40 : 60)) { match.agreeDraw(); void finish(); } else toast('No. We play on.', foe);
}
async function pickBot(coached: boolean): Promise<void> {
  const last = store.get<{ bot: string; side: string; coach: boolean }>('solo', { bot: 'wick', side: 'w', coach: true }), beaten = store.get<Record<string, boolean>>('beaten', {});
  const a = await card<{ bot: BotId; side: string; time: number; coach: boolean } | null>(`<h2>Who will you play?</h2><div class="bots" role="group" aria-label="Opponent">${BOTS.map((b, i) => `<button class="btn" data-bot="${b.id}"><img src="${art.b[b.piece]}" alt=""><span><b>${b.name}${beaten[b.id] ? '<em>beaten</em>' : ''}</b><small>${b.about}</small></span><i title="${b.level}" aria-label="${b.level}">${'<u></u>'.repeat(i + 1)}${'<s></s>'.repeat(5 - i)}</i></button>`).join('')}</div>
    <div class="sides small" role="group" aria-label="Your side"><button class="btn" data-side="w">Brass</button><button class="btn" data-side="?">Either</button><button class="btn" data-side="b">Steel</button></div>
    <div class="set"><span>Coach at your shoulder<small>Warns you before a blunder. No clock.</small></span><button class="btn" data-coach></button></div><div class="times" role="group" aria-label="Clock">${TIMES.map(([x, y], i) => `<button class="btn" data-t="${i}">${x}<small>${y}</small></button>`).join('')}</div>
    <div class="row"><button class="btn" data-n>Back</button><button class="btn main" data-y>Start</button></div>`, (el, close) => {
    const s = { bot: botOf(last.bot).id, side: last.side, time: soloTime, coach: coached || last.coach }, on = (q: string, k: 'bot' | 'side' | 'time') => { for (const b of el.querySelectorAll<HTMLElement>(`[${q}]`)) { const v = b.getAttribute(q) === String(s[k]); b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); } };
    const paint = () => { on('data-bot', 'bot'); on('data-side', 'side'); on('data-t', 'time'); el.querySelector('[data-coach]')!.textContent = s.coach ? 'On' : 'Off'; el.querySelector<HTMLElement>('.times')!.hidden = s.coach; }; paint();
    for (const b of el.querySelectorAll<HTMLElement>('[data-bot]')) b.onclick = () => { s.bot = b.dataset.bot as BotId; paint(); }; for (const b of el.querySelectorAll<HTMLElement>('[data-side]')) b.onclick = () => { s.side = b.dataset.side!; paint(); }; for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => { s.time = Number(b.dataset.t); paint(); };
    el.querySelector<HTMLElement>('[data-coach]')!.onclick = () => { s.coach = !s.coach; paint(); }; el.querySelector<HTMLElement>('[data-y]')!.onclick = () => close(s); el.querySelector<HTMLElement>('[data-n]')!.onclick = () => close(null);
  }, null);
  if (!a || !(await replacing())) return; soloTime = a.time; store.set('soloTime', soloTime); store.set('solo', { bot: a.bot, side: a.side, coach: a.coach });
  const seat: Color = a.side === '?' ? (Math.random() < 0.5 ? 'w' : 'b') : (a.side as Color), you = myName() || names.w || 'You', foe = botOf(a.bot).name; start(new Match(a.coach ? null : TIMES[a.time][2], seat === 'w' ? { w: you, b: foe } : { w: foe, b: you }), seat, { bot: a.bot, seat, coach: a.coach });
}
let soloTime = store.get('soloTime', 0);
const replacing = async () => !store.get('match', null) || ask('Start a new match?', 'You have one in progress. Starting again will replace it.', 'New match', 'Go back');

// ---- drills
const KIND: Record<string, [string, string, string]> = { mate1: ['Checkmate in one', 'One move ends it. Find it.', 'That is not mate. Look at every check you can give.'], mate2: ['Checkmate in two', 'Two good moves and it is over, whatever they do.', 'They can wriggle out of that. Which move leaves them no choice?'], win: ['Win something', 'One move here is much better than the rest.', 'There is something better. What is unguarded, or can be hit twice?'] };
const done = () => new Set(store.get<string[]>('drills', []));
const firstUndone = (kind?: string, from = 0) => { const d = done(), ok = (x: (typeof DRILLS)[number]) => !d.has(x.fen) && (!kind || x.kind === kind), i = DRILLS.findIndex((x, k) => k >= from && ok(x)); return i >= 0 ? i : DRILLS.findIndex(ok); };
function startDrill(n: number): void {
  const d = DRILLS[n], m = Match.at(d.fen, { w: 'Brass', b: 'Steel' }); start(m, m.turn); drill = { n, step: 0, slips: 0, done: false }; const same = DRILLS.filter((x) => x.kind === d.kind); show();
  coach(`<b>${KIND[d.kind][0]}.</b> You have ${m.turn === 'w' ? 'brass' : 'steel'}. ${KIND[d.kind][1]}`, [], `Drill ${same.indexOf(d) + 1} of ${same.length}`);
}
/** Is this the move the drill is after? Any checkmate will do when checkmate is the point. */
function fits(u: string): boolean {
  const d = DRILLS[drill!.n], c = Match.at(match.chess.fen()); c.play(u.slice(0, 2) as Square, u.slice(2, 4) as Square, u[4] as PieceSymbol); const ok = (d.kind !== 'win' && c.result?.reason === 'checkmate') || (u === d.line[drill!.step] && !(d.kind === 'mate2' && drill!.step === 2));
  if (!ok) { drill!.slips++; sound.no(); hint = []; coach(`<b class="bad">Not that one.</b> ${KIND[d.kind][2]}`); } return ok;
}
async function nextStep(): Promise<void> {
  const d = DRILLS[drill!.n], here = match; if (d.kind !== 'mate2') { solved(); return; } if (match.turn === side) { drill!.step = 2; coach('<b>That is the one.</b> Now finish it.'); show(); return; }
  await new Promise((r) => setTimeout(r, 450)); if (here !== match || !drill) return; const u = d.line[1], m = match.play(u.slice(0, 2) as Square, u.slice(2, 4) as Square, u[4] as PieceSymbol); if (m) void moved(m, false);
}
function solved(): void {
  const s = drill!, d = DRILLS[s.n]; s.done = true; hint = []; const all = done(); all.add(d.fen); store.set('drills', [...all]); show(); if (d.kind === 'win') sound.check(); else { announce('Checkmate'); sound.victory(); }
  const n = firstUndone(d.kind, s.n + 1), text = d.kind === 'win' ? why(d.fen, { move: d.line[0], line: d.line, score: d.score ?? 0, depth: 0 }) : s.slips ? 'You got there. Checkmate.' : 'First time. Checkmate.';
  coach(`<b>${s.slips ? 'That is it.' : 'Spot on!'}</b> ${esc(text)}`, n >= 0 ? [['Next drill', () => startDrill(n), true]] : [['All done. Main menu', () => title(), true]]);
}
async function training(): Promise<void> {
  const d = done(), last = store.get<(ReturnType<Match['save']> & { solo?: Solo }) | null>('last', null), row = (k: string) => { const all = DRILLS.filter((x) => x.kind === k), n = all.filter((x) => d.has(x.fen)).length; return `<button class="btn" data-k="${k}"><span><b>${KIND[k][0]}</b><small>${n} of ${all.length} solved</small></span><i class="bar"><u style="width:${(n / all.length) * 100}%"></u></i></button>`; };
  const a = await card<string>(`<h2>Training</h2><p>Learn it here, then try it on the battery.</p><div class="train"><button class="btn" data-k="coached"><span><b>Play with the coach</b><small>Hints, and a warning before you blunder</small></span></button>${row('mate1')}${row('win')}${row('mate2')}<button class="btn" data-k="review" ${last ? '' : 'disabled'}><span><b>Go over your last match</b><small>${last ? `${esc(last.names.w)} against ${esc(last.names.b)}` : 'Finish a match first'}</small></span></button></div><div class="row"><button class="btn" data-k="">Back</button></div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-k]')) b.onclick = () => close(b.dataset.k!); }, '');
  if (a === 'coached') void pickBot(true); else if (a === 'review' && last) void goOver(Match.load(last), last.solo?.seat ?? null); else if (a) { const n = firstUndone(a); if (n >= 0) startDrill(n); else if (await ask('All solved', 'You have done every one of these. Start them again?', 'Start again', 'Leave them')) { const keep = done(); for (const x of DRILLS) if (x.kind === a) keep.delete(x.fen); store.set('drills', [...keep]); startDrill(firstUndone(a)); } }
}

// ---- going over a match
async function goOver(whole: Match, seat: Color | null): Promise<void> {
  const moves = whole.moves, blank = new Match(null, whole.names); start(blank, seat ?? 'w'); const r: Review = (review = { whole, seat, ply: -1, report: null, at: -1 }); show(); const views: (View | null)[] = [], ms = Math.max(90, Math.min(260, 14_000 / moves.length));
  for (let i = 0; i <= moves.length; i++) { if (i % 2 === 0) coach(`Reading through your match. ${Math.round((i / moves.length) * 100)}%<i class="bar"><u style="width:${(i / moves.length) * 100}%"></u></i>`, [], 'Going over it'); views.push(i === moves.length && whole.result && ['checkmate', 'stalemate', 'repetition', 'fifty', 'material'].includes(whole.result.reason) ? null : await brain.look(whole, i, ms)); if (review !== r) return; }
  r.report = report(moves, views, whole.result?.reason === 'checkmate', seat); summary();
}
function goTo(ply: number, tip: Square[] = []): void { const r = review; if (!r) return; r.ply = Math.max(-1, Math.min(r.whole.moves.length - 1, ply)); const m = new Match(null, r.whole.names); for (const x of r.whole.moves.slice(0, r.ply + 1)) m.play(x.from, x.to, x.promotion); match = m; ending = m; hint = tip; table.sync(m); show(); }
function summary(): void {
  const r = review!, p = r.report!, n = p.key.length, who = (c: Color) => `<span><b>${p.score[c]}</b><small>${esc(r.whole.names[c])}</small></span>`; r.at = -1; goTo(r.whole.moves.length - 1);
  coach(`<div class="score">${who('w')}${who('b')}</div><p>Accuracy out of 100. ${n ? `${n === 1 ? 'There is one moment' : `There are ${n} moments`} worth a look.` : 'I found nothing serious to pick at. Well played.'}</p>`, n ? [['Show me', () => moment(0), true], ['Done', () => title()]] : [['Done', () => title(), true]], 'How it went');
}
function moment(i: number): void {
  const r = review!, v = r.report!.key[i]; r.at = i; const m = v.move, best = v.before.move; goTo(v.ply - 1, [best.slice(0, 2) as Square, best.slice(2, 4) as Square]); r.ply = v.ply; log();
  const mover = r.seat ? 'You' : esc(r.whole.names[m.color]), bad = v.after ? trouble(m.after, v.after) : '';
  coach(`<p><b class="bad">Move ${Math.floor(v.ply / 2) + 1}.</b> ${mover} played ${esc(spoken(m.before, uci(m)))}. ${esc(bad)}</p><p><b>Better: ${esc(spoken(m.before, best))}.</b> ${esc(why(m.before, v.before))}</p>`, [['Back', () => (i ? moment(i - 1) : summary())], [i + 1 < r.report!.key.length ? 'Next' : 'Finish', () => (i + 1 < r.report!.key.length ? moment(i + 1) : summary()), true]], `Moment ${i + 1} of ${r.report!.key.length}`);
}
hud.querySelector('#log')!.addEventListener('click', (e) => { const p = (e.target as HTMLElement).dataset?.ply; if (review?.report && p) goTo(Number(p)); });

function leave(): void { net?.leave(); net = null; if (closeCard) closeCard(); title(); }
const myName = () => store.get('me', '');
const nameField = (v: string) => `<label class="field"><span>Your name</span><input data-me maxlength="18" value="${esc(v)}" placeholder="Name" autocomplete="nickname" spellcheck="false"></label>`;
async function hostMatch(): Promise<void> {
  const a = await card<{ name: string; side: Color; time: number } | null>(`<h2>Play a friend online</h2><p>Make a match, send the link, play from anywhere.</p>${nameField(myName() || names.w)}<div class="sides" role="group" aria-label="Your side"><button class="btn" data-side="w"><img src="${art.w.k}" alt="">Brass</button><button class="btn on" data-side="?"><b class="either"><img src="${art.w.p}" alt=""><img src="${art.b.p}" alt=""></b>Either</button><button class="btn" data-side="b"><img src="${art.b.k}" alt="">Steel</button></div>
    <div class="times" role="group" aria-label="Clock">${TIMES.map(([x, y], i) => `<button class="btn" data-t="${i}">${x}<small>${y}</small></button>`).join('')}</div><button class="btn main" data-y style="width:100%">Make the match</button><div class="row"><button class="btn" data-n>Back</button></div>`, (el, close) => {
    let s = '?', t = time; const paint = () => { for (const b of el.querySelectorAll<HTMLElement>('[data-side]')) b.classList.toggle('on', b.dataset.side === s); for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.classList.toggle('on', Number(b.dataset.t) === t); }; paint();
    for (const b of el.querySelectorAll<HTMLElement>('[data-side]')) b.onclick = () => { s = b.dataset.side!; paint(); }; for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => { t = Number(b.dataset.t); paint(); };
    const go = () => close({ name: el.querySelector<HTMLInputElement>('[data-me]')!.value.trim() || 'Friend', side: s === '?' ? (Math.random() < 0.5 ? 'w' : 'b') : (s as Color), time: t }); el.querySelector<HTMLElement>('[data-y]')!.onclick = go; el.querySelector<HTMLElement>('[data-n]')!.onclick = () => close(null);
  }, null);
  if (!a) return; time = a.time; store.set('time', time); store.set('me', a.name); if (net) leave(); net = await Online.host(a.name, a.side, TIMES[a.time][2], desk);
}
let entering = 0;
async function enterMatch(code: string): Promise<void> {
  if (net?.code === code) return; if (net) leave(); if (playing) title(); const turn = ++entering, known = localStorage.getItem(`gg.room.${code}`);
  const name = known && myName() ? myName() : await card<string | null>(`${crest()}<h2>You have been invited</h2><p>A friend wants a game of chess.</p>${nameField(myName())}<button class="btn main" data-y style="width:100%">Go in</button>`, (el, close) => { const i = el.querySelector<HTMLInputElement>('[data-me]')!, go = () => close(i.value.trim() || 'Friend'); el.querySelector<HTMLElement>('[data-y]')!.onclick = go; i.onkeydown = (e) => { if (e.key === 'Enter') { e.stopPropagation(); go(); } }; }, null);
  if (turn !== entering) return; if (name === null) { history.replaceState(null, '', location.pathname + location.search); return; }
  store.set('me', name); const o = await Online.enter(code, name, desk); if (turn !== entering) { o.leave(); return; } net = o; if (playing) { show(); if (o.heldBy) void pauseCard(); }
  if (!o.room) { void card<string>(`${crest()}<h2>Finding the table</h2><p class="wait"><i></i>Looking for your friend. If they have closed the game, ask them to open it again.</p><button class="btn" data-a style="width:100%">Main menu</button>`, (el, close) => { el.querySelector<HTMLElement>('[data-a]')!.onclick = () => close('x'); }, 'closed').then((a) => { if (a === 'x') leave(); }); }
}
export type { Room };

// ---- title
let time = store.get('time', 3);
const names = store.get('names', { w: '', b: '' });
const titleEl = html(`<div id="title"><div class="in">${crest()}<h1>Gunners' Gambit</h1><p class="sub">Brass against steel, over a quiet table.</p>
  <div class="go"><button class="btn main" data-resume>Carry on with your last match</button><button class="btn main" data-solo>Play the battery<small>Six opponents, from raw recruit to colonel</small></button><button class="btn" data-train>Training<small>A coach, drills, and a look back at your matches</small></button><button class="btn" data-online>Play a friend online</button><button class="btn" data-back hidden>Back to your online match</button><button class="btn" data-go>Two players, one laptop</button><button class="btn" data-set>Settings</button></div>
  <footer>Version ${__APP_VERSION__}. An invented battery, not any real regiment.</footer></div></div>`);
ui.append(titleEl);
async function twoPlayers(): Promise<void> {
  const ok = await card<boolean>(`<h2>Two players, one laptop</h2><p>The table turns to face whoever is to move.</p><div class="names"><label class="field"><span><i class="pip w"></i>Brass, moves first</span><input data-n="w" maxlength="18" placeholder="Player one" autocomplete="off" spellcheck="false"></label><label class="field"><span><i class="pip b"></i>Steel</span><input data-n="b" maxlength="18" placeholder="Player two" autocomplete="off" spellcheck="false"></label></div>
    <div class="times" role="group" aria-label="Clock">${TIMES.map(([a, b], i) => `<button class="btn" data-t="${i}">${a}<small>${b}</small></button>`).join('')}</div><button class="btn main" data-y style="width:100%">Start</button><div class="row"><button class="btn" data-x>Back</button></div>`, (el, close) => {
    const paint = () => { for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) { const on = Number(b.dataset.t) === time; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }; paint();
    for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => { time = Number(b.dataset.t); store.set('time', time); paint(); sound.tap(); };
    for (const i of el.querySelectorAll<HTMLInputElement>('input')) { i.value = names[i.dataset.n as Color]; i.oninput = () => { names[i.dataset.n as Color] = i.value.trim(); store.set('names', names); }; }
    el.querySelector<HTMLElement>('[data-y]')!.onclick = () => close(true); el.querySelector<HTMLElement>('[data-x]')!.onclick = () => close(false);
  }, false);
  if (ok && await replacing()) start(new Match(TIMES[time][2], { w: names.w || 'Brass', b: names.b || 'Steel' }));
}
titleEl.querySelector<HTMLElement>('[data-go]')!.onclick = () => void twoPlayers(); titleEl.querySelector<HTMLElement>('[data-solo]')!.onclick = () => void pickBot(false); titleEl.querySelector<HTMLElement>('[data-train]')!.onclick = () => void training();
titleEl.querySelector<HTMLElement>('[data-resume]')!.onclick = () => { try { const s = store.get<(ReturnType<Match['save']> & { solo?: Solo }) | null>('match', null)!; start(Match.load(s), s.solo?.seat, s.solo ?? null); } catch { store.del('match'); title(); } };
titleEl.querySelector<HTMLElement>('[data-online]')!.onclick = () => void hostMatch();
titleEl.querySelector<HTMLElement>('[data-back]')!.onclick = () => { const c = Online.last(); if (c) void enterMatch(c); };
titleEl.querySelector<HTMLElement>('[data-set]')!.onclick = () => void menu();
function title(): void {
  if (playing) save(); if (net) { net.leave(); net = null; } playing = false; rest(); quiet(); easing = 0; busy = 0; selected = cursor = hover = null; titleEl.hidden = false; hud.hidden = true; flat.el.hidden = true; titleEl.querySelector<HTMLElement>('[data-resume]')!.hidden = !store.get('match', null); titleEl.querySelector<HTMLElement>('[data-back]')!.hidden = !Online.last(); titleEl.querySelector('[data-solo]')!.classList.toggle('main', !store.get('match', null));
  match = new Match(); for (const [a, b] of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['f8', 'c5']] as [Square, Square][]) match.play(a, b);
  table.sync(match); table.mark({ selected: null, legal: [], last: undefined, check: null, cursor: null, hover: null }); layout();
}

// ---- hands
const ready = () => playing && !busy && !closeCard && !match.result;
const at = (x: number, y: number) => (settings.flat ? flat.pick(x, y) : table.pick(x, y, selected ? match.legal(selected).map((m) => m.to) : [], match.turn, selected));
let down: { x: number; y: number; from: Square | null; drag: boolean; was: boolean; miss?: Square } | null = null; const fingers = new Map<number, { x: number; y: number }>(); let pinch = 0;
for (const el of [canvas, flat.el] as HTMLElement[]) {
  el.addEventListener('pointerdown', (e) => {
    sound.wake(); if (!playing) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size > 1) { if (down?.drag && down.from) { table.release(true); flat.release(); select(null); } down = null; return; }
    try { el.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ } cursor = null; const sq = ready() && e.button === 0 ? at(e.clientX, e.clientY) : null;
    down = { x: e.clientX, y: e.clientY, from: null, drag: false, was: false }; if (!sq) return;
    if (selected && selected !== sq && match.legal(selected).some((m) => m.to === sq)) { const f = selected; down = null; void tryMove(f, sq); return; }
    if (myPiece(sq)) { down.from = sq; down.was = selected === sq; if (!down.was) { select(sq); explain(sq); } } else down.miss = sq;
  });
  el.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId), dx = f ? e.clientX - f.x : 0, dy = f ? e.clientY - f.y : 0; if (f) { f.x = e.clientX; f.y = e.clientY; }
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) stage.zoom(pinch / d); pinch = d; stage.orbit(-dx * 0.002, -dy * 0.002); return; }
    if (!down) { if (ready() && e.pointerType === 'mouse') { const sq = at(e.clientX, e.clientY); el.style.cursor = sq && (myPiece(sq) || (selected && match.legal(selected).some((m) => m.to === sq))) ? 'pointer' : 'default'; if (sq !== hover) { hover = sq; show(false); } } return; }
    if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.drag = true;
    if (!down.drag) return;
    if (down.from && ready()) { el.style.cursor = 'grabbing'; if (settings.flat) flat.drag(down.from, e.clientX, e.clientY); else { table.drag(down.from, e.clientX, e.clientY); const sq = table.floor(e.clientX, e.clientY); if (sq !== hover) { hover = sq; show(false); } } } else if (!down.from && !settings.flat) stage.orbit(-dx * 0.006, -dy * 0.005);
  });
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId); if (fingers.size < 2) pinch = 0; const d = down; down = null; if (d?.miss && !d.drag && e.type === 'pointerup' && ready()) missed(d.miss); if (!d?.from) return;
    if (!d.drag) { if (d.was) { const b = settings.flat || e.type !== 'pointerup' ? null : table.behind(e.clientX, e.clientY, match.turn, d.from); select(b); if (b) explain(b); } return; }
    const to = settings.flat ? flat.pick(e.clientX, e.clientY) : table.floor(e.clientX, e.clientY), good = e.type === 'pointerup' && !!to && ready() && match.legal(d.from).some((m) => m.to === to);
    table.release(!good); flat.release(); hover = null; if (good) { const f = d.from, c = match; void tryMove(f, to!, true).then((ok) => { if (!ok && c === match) table.sync(match); }); } else if (e.type === 'pointerup' && to && to !== d.from && ready()) { select(null); explain(d.from, to); } else select(null);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { if (playing && !settings.flat) { e.preventDefault(); stage.zoom(Math.exp(e.deltaY * 0.001)); } }, { passive: false }); el.addEventListener('contextmenu', (e) => e.preventDefault());
}
hud.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (b) void act(b.dataset.act!); });
addEventListener('pointerdown', () => sound.wake(), true);
addEventListener('keydown', (e) => {
  sound.wake(); if (e.target instanceof HTMLInputElement) { if (e.key === 'Enter') e.target.blur(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (closeCard) closeCard(); else if (selected) select(null); else if (playing) void menu(); return; }
  if (!playing || closeCard) return; if (review?.report && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); goTo(review.ply + (e.key === 'ArrowLeft' ? -1 : 1)); return; } const k = e.key.toLowerCase(), dir = ({ arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] } as Record<string, number[]>)[k];
  if (dir) { e.preventDefault(); const s = side === 'w' ? 1 : -1, c = cursor ?? selected ?? (side === 'w' ? 'e2' : 'e7'); const f = Math.min(7, Math.max(0, c.charCodeAt(0) - 97 + (cursor ? dir[0] * s : 0))), r = Math.min(8, Math.max(1, Number(c[1]) + (cursor ? dir[1] * s : 0))); cursor = `${'abcdefgh'[f]}${r}` as Square; show(false); }
  else if ((k === 'enter' || k === ' ') && cursor && ready() && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); if (selected && match.legal(selected).some((m) => m.to === cursor)) void tryMove(selected, cursor); else if (myPiece(cursor)) { const on = selected !== cursor ? cursor : null; select(on); if (on) explain(on); } else missed(cursor); }
  else if (k === 'u') void act('undo'); else if (k === 'f') void act('flip'); else if (k === 'v') void act('view'); else if (k === 'm') { sound.toggle(); toast(sound.muted ? 'Sound off' : 'Sound on'); } else if (k === 'r') void act('rules'); else if (k === 'p') void pause(); else if (k === 'h') void act('hint');
});
addEventListener('resize', layout); addEventListener('hashchange', () => { const c = Online.codeIn(location.hash); if (c) void enterMatch(c); }); addEventListener('pagehide', () => playing && save()); document.addEventListener('visibilitychange', () => { if (document.hidden && playing) save(); });

// ---- the clock on the wall
let last = performance.now(), saved = 0; title(); stage.drift = 1;
function frameClock(now: number): number {
  const real = Math.max(0, now - last); last = now;
  if (playing && match.running && !easing) {
    if (net ? net.tick(match, real) : match.tick(real)) { closeCard?.(); clocks(); void finish(); } else { clocks(); const s = Math.ceil(match.clock[match.turn] / 1000); if (s <= 10 && s !== lowTick && mine()) { lowTick = s; sound.tick(); } if (now - saved > 4000) { saved = now; save(); } }
  }
  return real;
}
function frame(now: number): void {
  requestAnimationFrame(frame); const real = frameClock(now), dt = Math.min(real / 1000, 0.05);
  stage.drift += ((playing ? 0 : 1) - stage.drift) * (1 - Math.exp(-2.6 * dt)); const stir = table.moving || fx.moving; table.update(dt); fx.update(dt); if (stir) stage.astir = true; if (!settings.flat || !playing) { stage.pace(real / 1000); stage.render(dt, now / 1000); stage.astir = false; }
}
// While you are looking at another tab the clocks still run, and the tab says when it is your move
setInterval(() => { document.title = playing && net?.side && !match.result && net.myTurn ? "Your move! | Gunners' Gambit" : "Gunners' Gambit"; if (document.hidden && playing && match.running) frameClock(performance.now()); }, 1000);
requestAnimationFrame(frame); load.style.opacity = '0'; setTimeout(() => load.remove(), 900);
if (Online.codeIn(location.hash)) void enterMatch(Online.codeIn(location.hash)!); else if (location.hash.startsWith('#m=')) toast('That match link is not complete. Ask for it again.');
// Handles for the checks in tools/
Object.assign(window, { gg: { get match() { return match; }, stage, table, start, Match, play: (a: Square, b: Square) => tryMove(a, b), select, get busy() { return busy > 0; }, get net() { return net; }, get solo() { return solo; }, get drill() { return drill; }, get review() { return review; }, drills: DRILLS, coached: () => coachEl.textContent, get blame() { return blame; }, get selected() { return selected; }, get easing() { return easing; }, project: (sq: Square, y = 0) => { const v = stage.camera.position.clone().set(sq.charCodeAt(0) - 100.5, y, 4.5 - Number(sq[1])).project(stage.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; } } });
export type { Move };
