// The desk between the game and the worker that thinks.
import type { Choice } from './bots';
import type { Found } from './search';
import type { Job } from './worker';
import type { Match } from '../chess/match';

const uci = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');
type Ask<T> = { job: Job; done: (v: T | null) => void };

export class Brain {
  private worker: Worker | null = null; private queue: Ask<never>[] = []; private now: Ask<never> | null = null; private n = 0;
  private start(): Worker { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { if (data.id !== this.now?.job.id) return; if (data.error) console.warn('The engine could not answer:', data.error); const a = this.now!; this.now = null; a.done((data.ok ?? null) as never); this.next(); }; w.onerror = () => this.stop(); return w; }
  private next(): void { if (this.now || !this.queue.length) return; this.now = this.queue.shift()!; (this.worker ??= this.start()).postMessage(this.now.job); }
  private ask<T>(job: Job): Promise<T | null> { return new Promise((done) => { this.queue.push({ job, done } as unknown as Ask<never>); this.next(); }); }
  private at(m: Match, ply: number) { return { id: ++this.n, fen: m.from, moves: m.moves.slice(0, ply).map(uci) }; }
  bot(m: Match, bot: string, ms: number): Promise<Choice | null> { return this.ask({ ...this.at(m, m.moves.length), kind: 'bot', bot, ms }); }
  look(m: Match, ply = m.moves.length, ms = 500): Promise<Found | null> { return this.ask({ ...this.at(m, ply), kind: 'look', ms }); }
  /** Drop everything. Anybody still waiting is told there is no answer. */
  stop(): void { const all = [this.now, ...this.queue]; this.now = null; this.queue = []; if (all[0]) { this.worker?.terminate(); this.worker = null; } for (const a of all) a?.done(null); }
}
