// The live connection for one room. Messages are small and may be lost, so a steady heartbeat puts any gap right by itself.
import { RealtimeClient, type RealtimeChannel } from '@supabase/realtime-js';
import { REALTIME } from './config';
import { cleanName, readRoom, type Room, type Seat } from './room';

export type Ask = 'undo' | 'draw' | 'rematch';
export interface Hooks { room(r: Room): void; ask(from: string, what: Ask): void; answer(from: string, what: Ask, yes: boolean): void; say(from: string, line: number): void; sit(from: string, name: string): void; people(ids: Set<string>): void; status(up: boolean): void; current(): Room | null }
const ASKS = ['undo', 'draw', 'rematch'];

export class Link {
  private client: RealtimeClient; private ch!: RealtimeChannel; private beat = 0; private retry = 0; private closed = false; up = false;
  constructor(private code: string, private me: Seat, private on: Hooks) {
    this.client = new RealtimeClient(REALTIME.url, { params: { apikey: REALTIME.key }, worker: false }); this.open();
    this.beat = window.setInterval(() => this.hello(), 4000);
    addEventListener('online', this.wake); document.addEventListener('visibilitychange', this.wake);
  }
  private wake = () => { if (this.closed || document.hidden) return; if (!this.up) this.reopen(0); else this.hello(); };
  private reopen(ms: number): void { clearTimeout(this.retry); this.retry = window.setTimeout(() => { if (this.closed || this.up) return; void this.client.removeChannel(this.ch).finally(() => { if (!this.closed) this.open(); }); }, ms); }
  private open(): void {
    const ch = (this.ch = this.client.channel(`gunners-gambit:${this.code}`, { config: { broadcast: { self: false }, presence: { key: this.me.id } } })), on = (e: string, f: (p: Record<string, unknown>, from: string) => void) => ch.on('broadcast', { event: e }, ({ payload: p }) => { if (p && typeof p.from === 'string' && p.from !== this.me.id) f(p, p.from); });
    // A greeting says which version its sender has. Whoever is ahead answers with the whole room.
    on('hello', (p) => { const mine = this.on.current(); if (mine && mine.rev > Number(p.rev || 0)) this.room(mine); else if (Number(p.rev) > (mine?.rev ?? 0)) this.send('want', {}); else if (mine && p.sum !== this.sum(mine)) this.room(mine); });
    on('want', () => { const mine = this.on.current(); if (mine) this.room(mine); });
    on('room', (p) => { const r = readRoom(p.room); if (r) this.on.room(r); });
    on('ask', (p, f) => { if (ASKS.includes(p.what as string)) this.on.ask(f, p.what as Ask); }); on('answer', (p, f) => { if (ASKS.includes(p.what as string)) this.on.answer(f, p.what as Ask, p.yes === true); });
    on('say', (p, f) => { if (Number.isInteger(p.line)) this.on.say(f, p.line as number); });
    on('sit', (p, f) => this.on.sit(f, cleanName(p.name)));
    ch.on('presence', { event: 'sync' }, () => this.on.people(new Set(Object.keys(ch.presenceState()))));
    ch.subscribe((s) => { if (ch !== this.ch || this.closed) return; const up = s === 'SUBSCRIBED'; if (up !== this.up) { this.up = up; this.on.status(up); } if (up) { void ch.track({ name: cleanName(this.me.name) }); this.hello(); this.send('want', {}); } else this.reopen(2000 + Math.random() * 1500); });
  }
  private sum(r: Room): string { return `${r.game}/${r.match?.pgn.length ?? -1}/${r.match?.result?.reason ?? ''}/${r.seats.w?.id}/${r.seats.b?.id}/${r.hold?.n ?? 0}${r.hold?.by ?? ''}`; }
  private send(event: string, body: object): void { if (this.up) void this.ch.send({ type: 'broadcast', event, payload: { ...body, from: this.me.id } }); }
  hello(): void { const r = this.on.current(); this.send('hello', { rev: r?.rev ?? 0, sum: r ? this.sum(r) : '' }); }
  room(r: Room): void { this.send('room', { room: r }); }
  ask(what: Ask): void { this.send('ask', { what }); }
  answer(what: Ask, yes: boolean): void { this.send('answer', { what, yes }); }
  say(line: number): void { this.send('say', { line }); }
  /** Ask whoever opened the room for the empty chair. They decide, so two guests can never both get it. */
  sit(): void { this.send('sit', { name: this.me.name }); }
  close(): void { this.closed = true; clearInterval(this.beat); clearTimeout(this.retry); removeEventListener('online', this.wake); document.removeEventListener('visibilitychange', this.wake); void this.client.removeChannel(this.ch).finally(() => this.client.disconnect()); }
}
