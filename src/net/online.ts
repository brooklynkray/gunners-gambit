// Playing a friend over the internet: opening a room, sitting down, and keeping both tables the same.
import { Match, other, type Color, type TimeControl } from '../chess/match';
import { Link, type Ask } from './link';
import { believe, CODE, emptySeat, join, laterHold, namesOf, newCode, openRoom, readRoom, rematch, seatOf, withMatch, type Consent, type Room, type Seat } from './room';

export const LINES = ['Good move.', 'Ooh, nice.', 'Have that!', 'Oops...', 'Your move, mate.', 'Well played.'];
/** What the online side needs from the table in front of the player. */
export interface Desk {
  match(): Match; begin(m: Match, side: Color): void; theirMove(next: Match): void; replace(m: Match): void; ended(): void; refresh(): void;
  toast(text: string, who?: Color): void; ask(title: string, text: string, yes: string, no: string): Promise<boolean>; sound(k: 'say' | 'join'): void; held(by: Color | null): void;
  waiting(url: string): void; invited(r: Room, sit: Color | null, take: () => void): void; closed(): void;
}

/** One identity per browser, kept across visits. A second tab gets its own, so you can try both sides on one machine. */
async function identity(): Promise<string> {
  const grab = (id: string) => new Promise<boolean>((done) => { if (!navigator.locks) { done(true); return; } void navigator.locks.request(`gg-${id}`, { ifAvailable: true }, (l) => { done(!!l); return l ? new Promise(() => {}) : undefined; }); });
  const make = () => { const b = crypto.getRandomValues(new Uint8Array(12)); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
  const tab = sessionStorage.getItem('gg.id'), home = localStorage.getItem('gg.id') ?? make(); localStorage.setItem('gg.id', home);
  for (const id of tab ? [tab, tab, tab, home] : [home]) { if (await grab(id)) { sessionStorage.setItem('gg.id', id); return id; } await new Promise((r) => setTimeout(r, 200)); }
  const id = make(); await grab(id); sessionStorage.setItem('gg.id', id); return id;
}
let me: Promise<string> | null = null;

export class Online {
  room: Room | null = null; side: Color | null = null; here = new Set<string>(); up = false; pending: Ask | null = null; foeWants: Ask | null = null; seated = false;
  private link!: Link; private consent: Consent = { undo: false, draw: false, rematch: false }; private grace = 0; private stopped = false;
  private constructor(readonly code: string, private self: Seat, private desk: Desk) {}

  static linkFor(code: string): string { return `${location.origin}${location.pathname}#m=${code}`; }
  static codeIn(hash: string): string | null { const c = /^#m=(.+)$/.exec(hash)?.[1] ?? ''; return CODE.test(c) ? c : null; }
  static last(): string | null { const c = localStorage.getItem('gg.online'); return c && CODE.test(c) && localStorage.getItem(`gg.room.${c}`) ? c : null; }

  static async host(name: string, side: Color, time: TimeControl | null, desk: Desk): Promise<Online> {
    const o = new Online(newCode(), { id: await (me ??= identity()), name }, desk); o.room = openRoom(o.self, side, time); o.connect(); desk.waiting(Online.linkFor(o.code)); return o;
  }
  static async enter(code: string, name: string, desk: Desk): Promise<Online> {
    const o = new Online(code, { id: await (me ??= identity()), name }, desk); let at = 0;
    try { const s = JSON.parse(localStorage.getItem(`gg.room.${code}`)!) as { room: unknown; at: number } | null; const r = s && readRoom(s.room); if (r && seatOf(r, o.self.id)) { o.room = r; at = s!.at; } } catch { /* start fresh */ }
    // Time does not stop because a page was closed
    if (o.room?.match && at) { const m = Match.load(o.room.match); if (m.running && !o.room.hold?.by) { m.clock[m.turn] = Math.max(1, m.clock[m.turn] - Math.max(0, Date.now() - at)); o.room = { ...o.room, match: m.save() }; } }
    o.connect(); if (o.room?.match) o.open(); else if (o.room) desk.waiting(Online.linkFor(code)); return o;
  }

  private connect(): void {
    history.replaceState(null, '', `#m=${this.code}`); this.keep();
    this.link = new Link(this.code, this.self, {
      current: () => (this.room?.match && this.seated ? { ...this.room, match: { ...this.room.match, clock: { ...this.desk.match().clock } } } : this.room),
      room: (r) => this.receive(r), people: (p) => { const was = this.foeHere; this.here = p; if (this.seated && was !== this.foeHere && this.foe) this.desk.toast(this.foeHere ? `${this.foeName} is here` : `${this.foeName} has dropped off. The match will wait for them.`); this.desk.refresh(); },
      status: (up) => { if (this.up && !up) this.desk.toast('Connection lost. Trying again...'); else if (!this.up && up && this.seated) this.desk.toast('Connected'); this.up = up; this.desk.refresh(); },
      sit: (id, name) => { if (!this.room || !seatOf(this.room, this.self.id)) return; const r = join(this.room, { id, name: name === this.self.name ? `${name.slice(0, 14)} (2)` : name }); if (!r) { this.link.room(this.room); return; } this.room = r; this.keep(); this.link.room(r); this.desk.sound('join'); this.open(); },
      ask: (f, w) => void this.asked(f, w), answer: (f, w, y) => { if (f !== this.foe?.id || this.pending !== w || y) return; this.clear(); this.desk.toast(`${this.foeName} said no`); this.desk.refresh(); },
      say: (f, l) => { const c = this.room && seatOf(this.room, f); if (c && LINES[l]) { this.desk.toast(LINES[l], c); this.desk.sound('say'); } },
    });
  }
  get foe(): Seat | null { return this.room && this.side ? this.room.seats[other(this.side)] : null; }
  get foeName(): string { return this.foe?.name ?? 'Your friend'; }
  get foeHere(): boolean { return !!this.foe && this.here.has(this.foe.id); }
  isHere(c: Color): boolean { const s = this.room?.seats[c]; return !!s && (s.id === this.self.id ? this.up : this.here.has(s.id)); }
  get heldBy(): Color | null { return this.room?.hold?.by ?? null; }
  /** Stop both clocks, or start them again. */
  pause(on: boolean): void { if (!this.room || !this.side || on === !!this.heldBy) return; this.room = { ...this.room, hold: { n: (this.room.hold?.n ?? 0) + 1, by: on ? this.side : null } }; this.keep(); this.link.room({ ...this.room, match: this.room.match && { ...this.room.match, clock: { ...this.desk.match().clock } } }); this.desk.refresh(); }
  get myTurn(): boolean { return !!this.side && !this.heldBy && this.desk.match().turn === this.side && this.pending !== 'undo'; }

  private keep(): void { if (!this.room || !seatOf(this.room, this.self.id)) return; const live = this.seated && this.room.match ? { ...this.room, match: { ...this.room.match, clock: { ...this.desk.match().clock } } } : this.room; localStorage.setItem(`gg.room.${this.code}`, JSON.stringify({ room: live, at: Date.now() })); localStorage.setItem('gg.online', this.code); for (const k of Object.keys(localStorage)) if (k.startsWith('gg.room.') && k !== `gg.room.${this.code}`) localStorage.removeItem(k); }
  save(): void { this.keep(); }
  private clear(): void { this.pending = null; this.consent = { undo: false, draw: false, rematch: false }; }
  private open(): void { this.seated = true; this.foeWants = null; this.clear(); this.side = seatOf(this.room!, this.self.id); this.desk.begin(Match.load(this.room!.match!), this.side ?? 'w'); }

  private receive(r: Room): void {
    if (this.stopped) return; const same = !!this.room && this.room.game === r.game && this.room.seats.w?.id === r.seats.w?.id && this.room.seats.b?.id === r.seats.b?.id;
    if (same) { const was = this.heldBy, hold = laterHold(this.room!.hold, r.hold); r = { ...r, hold }; if (hold !== this.room!.hold && this.room!.hold?.n !== hold?.n || was !== (hold?.by ?? null)) { this.room = { ...this.room!, hold }; this.keep(); if (this.seated && was !== this.heldBy) this.desk.held(this.heldBy); } }
    if (!believe(this.room, r, this.self.id, this.consent)) return;
    const old = this.room; this.room = r; this.keep();
    if (!r.match) { if (!this.seated) this.desk.invited(r, seatOf(r, this.self.id) ? null : emptySeat(r), () => this.link.sit()); return; }
    if (!this.seated) { if (seatOf(r, this.self.id)) { this.desk.sound('join'); this.open(); } else if (!old || !old.match) this.desk.invited(r, null, () => this.open()); return; }
    if (old && r.game !== old.game) { this.open(); this.desk.toast('New match. Sides swapped.'); return; }
    const next = Match.load(r.match), now = this.desk.match(), a = now.chess.history(), b = next.chess.history(); this.grace = 0;
    if (this.pending === 'undo' || b.length !== a.length) this.clear();
    if (b.length === a.length + 1 && a.every((m, i) => m === b[i])) this.desk.theirMove(next);
    else if (b.length === a.length && next.result && !now.result) { now.result = next.result; now.clock = next.clock; this.desk.ended(); }
    else { this.desk.replace(next); if (b.length < a.length && !next.result) this.desk.toast('Move taken back'); if (next.result) this.desk.ended(); }
  }
  /** Tell the other side what has just changed here. */
  publish(): void { if (!this.room || !this.side) return; this.clear(); this.foeWants = null; this.room = withMatch(this.room, this.desk.match()); this.keep(); this.link.room(this.room); }

  request(w: Ask): void {
    if (w === 'rematch' && this.foeWants === 'rematch') { this.newGame(); return; }
    if (!this.foeHere) { this.desk.toast(`${this.foeName} is not here to answer`); return; }
    this.pending = w; this.consent = { undo: w === 'undo', draw: w === 'draw', rematch: w === 'rematch' }; this.link.ask(w); this.desk.toast(`Asked ${this.foeName}...`); this.desk.refresh();
    const mark = this.room?.rev; if (w === 'undo') setTimeout(() => { if (this.pending === 'undo' && this.room?.rev === mark) { this.clear(); this.desk.toast('No answer. Play on.'); this.desk.refresh(); } }, 25_000);
  }
  private newGame(): void { this.room = rematch(this.room!); this.keep(); this.link.room(this.room); this.open(); }
  private async asked(from: string, w: Ask): Promise<void> {
    if (!this.seated || from !== this.foe?.id) return; const m = this.desk.match(), ply = m.moves.length, name = this.foeName;
    if (w === 'rematch') { if (!m.result) return; if (this.pending === 'rematch') { if (this.side === 'w') this.newGame(); return; } this.foeWants = 'rematch'; this.desk.toast(`${name} wants a rematch`); this.desk.refresh(); return; }
    if (m.result) return; const yes = await (w === 'draw' ? this.desk.ask('Draw?', `${name} offers a draw.`, 'Accept', 'Play on') : this.desk.ask('Take it back?', `${name} asks to take a move back.`, 'Allow it', 'No chance'));
    if (this.stopped || this.desk.match() !== m || m.result || m.moves.length !== ply) return;
    if (!yes) { this.link.answer(w, false); return; }
    if (w === 'draw') { m.agreeDraw(); this.publish(); this.desk.ended(); }
    else { const foe = other(this.side!); if (!m.moves.some((x) => x.color === foe)) return; do m.undo(); while (m.turn !== foe && m.moves.length); this.publish(); this.desk.replace(m); }
  }
  say(l: number): void { this.link.say(l); this.desk.toast(LINES[l], this.side ?? undefined); }

  /** Run the clocks. True when a flag has fallen. The other player gets a moment's grace in case their move is still on its way. */
  tick(m: Match, ms: number): boolean {
    if (this.heldBy) return false;
    if (!m.running || !this.side) { if (m.running) m.clock[m.turn] = Math.max(0, m.clock[m.turn] - ms); return false; }
    if (m.turn !== this.side && m.clock[m.turn] <= ms) { m.clock[m.turn] = 0; this.grace += ms; if (this.grace < 3000) return false; }
    else this.grace = 0;
    if (!m.tick(ms)) return false; this.publish(); return true;
  }
  /** Leave the table. The match is kept, so either side can come back to it. */
  leave(): void { if (this.stopped) return; this.keep(); this.stopped = true; this.link.close(); history.replaceState(null, '', location.pathname + location.search); }
  forget(): void { localStorage.removeItem(`gg.room.${this.code}`); localStorage.removeItem('gg.online'); }
  get names(): Record<Color, string> { return namesOf(this.room!); }
}
