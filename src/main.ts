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

const icon = (d: string) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const hud = html(`<div id="hud" hidden><div class="plate" data-top></div><div id="log"></div><div id="acts">
  ${[['undo', 'Undo', '<path d="M9 7H15a5 5 0 0 1 0 10H8M9 7l3-3M9 7l3 3"/>'], ['flip', 'Turn', '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"/>'], ['view', '2D', '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.500"/>'], ['sound', 'Sound', '<path d="M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>'], ['draw', 'Draw', '<path d="M4 9h16M4 15h16"/>'], ['resign', 'Resign', '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'], ['menu', 'Menu', '<path d="M4 7h16M4 12h16M4 17h16"/>'], ['new', 'New', '<path d="M12 5v14M5 12h14"/>'], ['say', 'Say', '<path d="M4 5h16v11H10l-5 4v-4H4z"/>']].map(([k, t, d]) => `<button class="btn" data-act="${k}" aria-label="${t}">${icon(d)}<span>${t}</span></button>`).join('')}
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
    el.innerHTML = `<div class="who"><i class="pip ${c}"></i><span>${esc(match.names[c])}</span>${net ? `<small class="${net.isHere(c) ? 'here' : ''}">${c === net.side ? (net.up ? 'you' : 'offline') : net.isHere(c) ? 'here' : 'away'}</small>` : ''}</div><div class="clock"></div><div class="took">${match.captured(c).map((t) => `<img src="${art[other(c)][t]}" alt="${RANKS[t]}">`).join('')}${lead > 0 ? `<b>+${lead}</b>` : ''}</div>`;
  }
  clocks();
}
function clocks(): void { if (match.time) for (const el of hud.querySelectorAll<HTMLElement>('.plate')) { const c = el.dataset.c as Color, k = el.querySelector('.clock')!; k.textContent = clockText(match.clock[c]); k.classList.toggle('low', match.clock[c] < 20_000); } }
function log(): void {
  const h = match.chess.history(), box = hud.querySelector('#log')!; let o = '';
  for (let i = 0; i < h.length; i += 2) o += `<li><i>${i / 2 + 1}</i><b class="${i === h.length - 1 ? 'now' : ''}">${h[i]}</b><b class="${i + 1 === h.length - 1 ? 'now' : ''}">${h[i + 1] ?? ''}</b></li>`;
  box.innerHTML = o ? `<ol>${o}</ol>` : `<p>${esc(match.names.w)} moves first. ${touch ? 'Tap' : 'Click'} a piece, or drag it.</p>`; box.scrollTop = box.scrollHeight;
}
const marks = (): Marks => ({ selected, legal: selected ? match.legal(selected) : [], last: match.last, check: match.chess.inCheck() ? match.kingSquare(match.turn) : null, cursor, hover: selected && hover && match.legal(selected).some((m) => m.to === hover) ? hover : null });
function show(all = true): void {
  const m = marks(); table.mark(m); if (settings.flat) flat.draw(match, m, side);
  if (!all) return; plates(); log();
  const b = (k: string) => hud.querySelector<HTMLButtonElement>(`[data-act=${k}]`)!; b('undo').disabled = !match.moves.length || (!!match.result && (!!net || ['resign', 'time', 'agreed', 'bare'].includes(match.result.reason))) || (!!net && (!net.side || !!net.pending || !match.moves.some((m) => m.color === net!.side))); b('draw').disabled = b('resign').disabled = !!match.result || (!!net && (!net.side || !!net.pending)); b('new').hidden = !!net; b('say').hidden = !net; b('say').disabled = !net?.side;
  b('view').querySelector('span')!.textContent = settings.flat ? '3D' : '2D'; b('sound').style.opacity = sound.muted ? '.45' : '1'; b('sound').setAttribute('aria-pressed', String(!sound.muted));
}
function layout(): void {
  const narrow = matchMedia('(max-width: 820px), (max-aspect-ratio: 1/1)').matches; stage.pad = !playing ? { l: 0, r: 0, t: 0, b: 0 } : narrow ? { l: 0, r: 0, t: 84, b: 150 } : { l: 0, r: 322, t: 0, b: 0 };
  stage.resize(); flat.size(stage.pad);
}
const save = () => (net ? net.save() : match.result || !match.moves.length ? store.del('match') : store.set('match', match.save()));

// ---- cards
let closeCard: (() => void) | null = null;
function card<T>(inner: string, wire: (el: HTMLElement, close: (v: T) => void) => void, escape?: T): Promise<T> {
  closeCard?.(); const back = document.activeElement as HTMLElement | null;
  return new Promise((done) => { const v = html(`<div id="veil"><div class="card" role="dialog" aria-modal="true">${inner}</div></div>`), close = (r: T) => { v.remove(); closeCard = null; back?.focus?.(); done(r); }; closeCard = escape === undefined ? () => {} : () => close(escape); ui.append(v); wire(v, close); (v.querySelector<HTMLInputElement>('[data-me][value=""]') ?? v.querySelector<HTMLElement>('.main, .btn'))?.focus({ preventScroll: true }); });
}
const ask = (title: string, text: string, yes: string, no: string) => card<boolean>(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn" data-n>${no}</button><button class="btn main" data-y>${yes}</button></div>`, (el, close) => { el.querySelector<HTMLElement>('[data-y]')!.onclick = () => close(true); el.querySelector<HTMLElement>('[data-n]')!.onclick = () => close(false); }, false);
const promote = (c: Color) => card<PieceSymbol | null>(`<h2>Promotion</h2><p>Your gunner made it. What will they become?</p><div class="picks">${(['q', 'r', 'b', 'n'] as const).map((t) => `<button class="btn" data-t="${t}"><img src="${art[c][t]}" alt="">${RANKS[t]}</button>`).join('')}</div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => close(b.dataset.t as PieceSymbol); }, null);

// ---- playing
const mine = () => !net || net.myTurn;
const myPiece = (sq: Square | null) => !!sq && !match.result && mine() && match.chess.get(sq)?.color === match.turn;
function select(sq: Square | null): void { selected = sq; table.raise(sq); show(false); }

/** Show a move that has just been made, by either side, and what follows from it. */
async function moved(m: Move, quick: boolean): Promise<void> {
  const here = match, ply = match.moves.length; busy++; show(); await table.move(m, quick); if (here !== match) return; busy = Math.max(0, busy - 1); if (match.moves.length !== ply) return;
  if (match.result) { void finish(); return; }
  if (match.chess.inCheck()) { sound.check(); announce('Check'); }
  if (settings.turn && !net) setTimeout(() => { if (here === match && playing && !match.result && match.turn !== side && settings.turn) { side = match.turn; stage.sit(side); show(); } }, 420);
}
async function tryMove(from: Square, to: Square, dragged = false): Promise<boolean> {
  if (busy || !mine() || !match.legal(from).some((m) => m.to === to)) return false;
  let promo: PieceSymbol | undefined;
  if (match.needsPromotion(from, to)) { const c = match, p = await promote(match.turn); if (!p || c !== match) { select(null); return false; } promo = p; }
  const m = match.play(from, to, promo); if (!m) return false;
  selected = hover = null; if (net) net.publish(); else save(); await moved(m, dragged);
  return true;
}
const WHY = { checkmate: 'by checkmate', resign: 'by resignation', time: 'on time', stalemate: 'Stalemate. No legal move left.', repetition: 'The same position came up three times.', fifty: 'Fifty moves without a capture or a pawn move.', material: 'Neither side has enough left to win.', agreed: 'Agreed between the players.', bare: 'Time ran out, but the other side had only a king left and could not win.' };
let ending: Match | null = null;
async function finish(): Promise<void> {
  const r = match.result!, here = match; if (ending === here) return; ending = here; const lost = !!net?.side && r.winner === other(net.side); save(); select(null); show(); cursor = null;
  if (r.winner) { if (r.reason === 'checkmate') announce('Checkmate'); if (lost) sound.drawn(); else sound.victory(); if (!settings.flat && !document.hidden) await table.topple(match.kingSquare(other(r.winner))); } else sound.drawn();
  await new Promise((d) => setTimeout(d, r.winner ? 900 : 500)); if (here !== match || !playing || !match.result) return;
  const a = await card<string>(`${crest()}<h2>${r.winner ? net?.side === r.winner ? 'You win' : `${esc(match.names[r.winner])} wins` : 'Drawn'}</h2><p>${r.winner ? `${WHY[r.reason][0].toUpperCase()}${WHY[r.reason].slice(1)}, in ${Math.ceil(match.moves.length / 2)} moves.` : WHY[r.reason]}</p><button class="btn main" data-a="again" style="width:100%" ${net && !net.side ? 'hidden' : ''}>Rematch, swap sides</button><div class="row"><button class="btn" data-a="look">Look at the board</button><button class="btn" data-a="menu">Main menu</button></div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!); }, 'look');
  if (a === 'again' && net) net.request('rematch'); else if (a === 'again') start(new Match(match.time, { w: match.names.b, b: match.names.w })); else if (a === 'menu') title();
}
function start(m: Match, seat?: Color): void {
  closeCard?.(); match = m; ending = m.result ? m : null; playing = true; busy = 0; selected = cursor = hover = null; side = seat ?? (settings.turn ? match.turn : 'w'); titleEl.hidden = true; hud.hidden = false; flat.el.hidden = !settings.flat; table.sync(match); stage.sit(side); layout(); show(); sound.muster(); save();
}
function undo(): void { if (net) { net.request('undo'); return; } if (busy || !match.undo()) return; ending = null; selected = null; table.sync(match); if (settings.turn) { side = match.turn; stage.sit(side); } save(); show(); sound.place(0.6); }
async function act(k: string): Promise<void> {
  sound.tap();
  if (k === 'undo') undo();
  else if (k === 'flip') { side = other(side); stage.recentre(side); show(); }
  else if (k === 'view') { settings.flat = !settings.flat; store.set('settings', settings); flat.el.hidden = !settings.flat; show(); }
  else if (k === 'sound') { sound.toggle(); show(); }
  else if (k === 'say') void say();
  else if (k === 'draw' && net) net.request('draw');
  else if (k === 'draw') { const c = match, me = match.turn; if (await ask('Offer a draw', `${esc(match.names[me])} offers a draw. Does ${esc(match.names[other(me)])} accept?`, 'Accept', 'Play on') && c === match && !match.result) { match.agreeDraw(); void finish(); } }
  else if (k === 'resign') { const c = match, me = net?.side ?? match.turn; if (await ask('Resign?', `${esc(match.names[me])} lays down arms and ${esc(match.names[other(me)])} wins.`, 'Resign', 'Fight on') && c === match && !match.result) { match.resign(me); net?.publish(); void finish(); } }
  else if (k === 'new' && !net) { if (!match.moves.length || match.result || await ask('Start again?', 'This match will be lost.', 'New match', 'Keep playing')) start(new Match(match.time, match.names)); }
  else if (k === 'menu') void menu();
}
async function menu(): Promise<void> {
  const label = () => ({ turn: settings.turn ? 'On' : 'Off', quality: settings.quality === 'high' ? 'High' : 'Light', full: document.fullscreenElement ? 'On' : 'Off' });
  const a = await card<string>(`<h2>${playing ? 'At ease' : 'Settings'}</h2><div class="set"><span>Turn the table after each move</span><button class="btn" data-s="turn"></button></div><div class="set"><span>Graphics</span><button class="btn" data-s="quality"></button></div><div class="set"><span>Full screen</span><button class="btn" data-s="full"></button></div>
    <p class="keys">${touch ? 'Drag an empty spot to look round the table. Pinch to zoom.' : 'Arrow keys and Enter move pieces. Drag an empty spot to look round, scroll to zoom. U undo, F turn, V flat board, M sound.'}</p><button class="btn main" data-a="back" style="width:100%">${playing ? 'Back to the game' : 'Done'}</button>${playing ? '<div class="row"><button class="btn" data-a="menu">Leave to main menu</button></div>' : ''}`, (el, close) => {
    const paint = () => { const l = label(); for (const b of el.querySelectorAll<HTMLElement>('[data-s]')) b.textContent = l[b.dataset.s as 'turn']; }; paint();
    el.querySelector<HTMLElement>('[data-s=turn]')!.onclick = () => { settings.turn = !settings.turn; store.set('settings', settings); paint(); };
    el.querySelector<HTMLElement>('[data-s=quality]')!.onclick = () => { settings.quality = settings.quality === 'high' ? 'low' : 'high'; store.set('settings', settings); location.search = ''; if (!location.search) location.reload(); };
    el.querySelector<HTMLElement>('[data-s=full]')!.onclick = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).then(paint).catch(() => {}); };
    for (const b of el.querySelectorAll<HTMLElement>('[data-a]')) b.onclick = () => close(b.dataset.a!);
  }, 'back');
  if (a === 'menu') title();
}
const say = async () => { const l = await card<number>(`<h2>Say something</h2><div class="lines">${LINES.map((t, i) => `<button class="btn" data-l="${i}">${t}</button>`).join('')}</div>`, (el, close) => { for (const b of el.querySelectorAll<HTMLElement>('[data-l]')) b.onclick = () => close(Number(b.dataset.l)); }, -1); if (l >= 0) net?.say(l); };

// ---- a friend, somewhere else
const desk: Desk = {
  match: () => match, begin: (m, seat) => start(m, seat), refresh: () => { if (playing) show(); }, toast, ask, sound: (k) => (k === 'join' ? sound.check() : sound.tap()), ended: () => { show(); void finish(); },
  theirMove(next) {
    const l = next.last!; closeCard?.(); if (busy) { table.finish(); busy = 0; } select(null);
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
  store.set('me', name); const o = await Online.enter(code, name, desk); if (turn !== entering) { o.leave(); return; } net = o; if (playing) show();
  if (!o.room) { void card<string>(`${crest()}<h2>Finding the table</h2><p class="wait"><i></i>Looking for your friend. If they have closed the game, ask them to open it again.</p><button class="btn" data-a style="width:100%">Main menu</button>`, (el, close) => { el.querySelector<HTMLElement>('[data-a]')!.onclick = () => close('x'); }, 'closed').then((a) => { if (a === 'x') leave(); }); }
}
export type { Room };

// ---- title
let time = store.get('time', 3);
const names = store.get('names', { w: '', b: '' });
const titleEl = html(`<div id="title"><div class="in">${crest()}<h1>Gunners' Gambit</h1><p class="sub">Brass against steel, over a quiet table.</p>
  <div class="names"><label class="field"><span><i class="pip w"></i>Brass, moves first</span><input data-n="w" maxlength="18" placeholder="Player one" autocomplete="off" spellcheck="false"></label><label class="field"><span><i class="pip b"></i>Steel</span><input data-n="b" maxlength="18" placeholder="Player two" autocomplete="off" spellcheck="false"></label></div>
  <div class="times" role="group" aria-label="Clock">${TIMES.map(([a, b], i) => `<button class="btn" data-t="${i}">${a}<small>${b}</small></button>`).join('')}</div>
  <div class="go"><button class="btn main" data-online>Play a friend online</button><button class="btn" data-back hidden>Back to your online match</button><button class="btn" data-go>Two players, one laptop</button><button class="btn" data-resume>Carry on with your last match</button><button class="btn" data-set>Settings</button></div>
  <footer>Version ${__APP_VERSION__}. An invented battery, not any real regiment.</footer></div></div>`);
ui.append(titleEl);
const paintTimes = () => { for (const b of titleEl.querySelectorAll<HTMLElement>('[data-t]')) { const on = Number(b.dataset.t) === time; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } };
for (const b of titleEl.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => { time = Number(b.dataset.t); store.set('time', time); paintTimes(); sound.tap(); };
for (const i of titleEl.querySelectorAll<HTMLInputElement>('input')) { i.value = names[i.dataset.n as Color]; i.oninput = () => { names[i.dataset.n as Color] = i.value.trim(); store.set('names', names); }; }
titleEl.querySelector<HTMLElement>('[data-go]')!.onclick = async () => { if (store.get('match', null) && !await ask('Start a new match?', 'You have one in progress. Starting again will replace it.', 'New match', 'Go back')) return; start(new Match(TIMES[time][2], { w: names.w || 'Brass', b: names.b || 'Steel' })); };
titleEl.querySelector<HTMLElement>('[data-resume]')!.onclick = () => { try { start(Match.load(store.get('match', null)!)); } catch { store.del('match'); title(); } };
titleEl.querySelector<HTMLElement>('[data-online]')!.onclick = () => void hostMatch();
titleEl.querySelector<HTMLElement>('[data-back]')!.onclick = () => { const c = Online.last(); if (c) void enterMatch(c); };
titleEl.querySelector<HTMLElement>('[data-set]')!.onclick = () => void menu();
function title(): void {
  if (playing) save(); if (net) { net.leave(); net = null; } playing = false; busy = 0; selected = cursor = hover = null; titleEl.hidden = false; hud.hidden = true; flat.el.hidden = true; titleEl.querySelector<HTMLElement>('[data-resume]')!.hidden = !store.get('match', null); titleEl.querySelector<HTMLElement>('[data-back]')!.hidden = !Online.last(); paintTimes();
  match = new Match(); for (const [a, b] of [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['f8', 'c5']] as [Square, Square][]) match.play(a, b);
  table.sync(match); table.mark({ selected: null, legal: [], last: undefined, check: null, cursor: null, hover: null }); layout();
}

// ---- hands
const ready = () => playing && !busy && !closeCard && !match.result;
const at = (x: number, y: number) => (settings.flat ? flat.pick(x, y) : table.pick(x, y, selected ? match.legal(selected).map((m) => m.to) : []));
let down: { x: number; y: number; from: Square | null; drag: boolean; was: boolean } | null = null; const fingers = new Map<number, { x: number; y: number }>(); let pinch = 0;
for (const el of [canvas, flat.el] as HTMLElement[]) {
  el.addEventListener('pointerdown', (e) => {
    sound.wake(); if (!playing) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size > 1) { if (down?.drag && down.from) { table.release(true); flat.release(); select(null); } down = null; return; }
    try { el.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ } cursor = null; const sq = ready() && e.button === 0 ? at(e.clientX, e.clientY) : null;
    down = { x: e.clientX, y: e.clientY, from: null, drag: false, was: false }; if (!sq) return;
    if (selected && selected !== sq && match.legal(selected).some((m) => m.to === sq)) { const f = selected; down = null; void tryMove(f, sq); return; }
    if (myPiece(sq)) { down.from = sq; down.was = selected === sq; if (!down.was) select(sq); } else if (selected) { select(null); if (match.chess.get(sq)) sound.no(); }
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
    fingers.delete(e.pointerId); if (fingers.size < 2) pinch = 0; const d = down; down = null; if (!d?.from) return;
    if (!d.drag) { if (d.was) select(null); return; }
    const to = settings.flat ? flat.pick(e.clientX, e.clientY) : table.floor(e.clientX, e.clientY), good = e.type === 'pointerup' && !!to && ready() && match.legal(d.from).some((m) => m.to === to);
    table.release(!good); flat.release(); hover = null; if (good) { const f = d.from, c = match; void tryMove(f, to!, true).then((ok) => { if (!ok && c === match) table.sync(match); }); } else { select(null); if (to && to !== d.from) sound.no(); }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { if (playing && !settings.flat) { e.preventDefault(); stage.zoom(Math.exp(e.deltaY * 0.001)); } }, { passive: false }); el.addEventListener('contextmenu', (e) => e.preventDefault());
}
hud.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]'); if (b) void act(b.dataset.act!); });
addEventListener('pointerdown', () => sound.wake(), true);
addEventListener('keydown', (e) => {
  sound.wake(); if (e.target instanceof HTMLInputElement) { if (e.key === 'Enter') e.target.blur(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (closeCard) closeCard(); else if (selected) select(null); else if (playing) void menu(); return; }
  if (!playing || closeCard) return; const k = e.key.toLowerCase(), dir = ({ arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] } as Record<string, number[]>)[k];
  if (dir) { e.preventDefault(); const s = side === 'w' ? 1 : -1, c = cursor ?? selected ?? (side === 'w' ? 'e2' : 'e7'); const f = Math.min(7, Math.max(0, c.charCodeAt(0) - 97 + (cursor ? dir[0] * s : 0))), r = Math.min(8, Math.max(1, Number(c[1]) + (cursor ? dir[1] * s : 0))); cursor = `${'abcdefgh'[f]}${r}` as Square; show(false); }
  else if ((k === 'enter' || k === ' ') && cursor && ready() && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); if (selected && match.legal(selected).some((m) => m.to === cursor)) void tryMove(selected, cursor); else select(myPiece(cursor) && selected !== cursor ? cursor : null); }
  else if (k === 'u') void act('undo'); else if (k === 'f') void act('flip'); else if (k === 'v') void act('view'); else if (k === 'm') void act('sound');
});
addEventListener('resize', layout); addEventListener('hashchange', () => { const c = Online.codeIn(location.hash); if (c) void enterMatch(c); }); addEventListener('pagehide', () => playing && save()); document.addEventListener('visibilitychange', () => { if (document.hidden && playing) save(); });

// ---- the clock on the wall
let last = performance.now(), saved = 0; title(); stage.drift = 1;
function frameClock(now: number): number {
  const real = Math.max(0, now - last); last = now;
  if (playing && match.running) {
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
Object.assign(window, { gg: { get match() { return match; }, stage, table, start, Match, play: (a: Square, b: Square) => tryMove(a, b), select, get busy() { return busy > 0; }, get net() { return net; }, project: (sq: Square, y = 0) => { const v = stage.camera.position.clone().set(sq.charCodeAt(0) - 100.5, y, 4.5 - Number(sq[1])).project(stage.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; } } });
export type { Move };
