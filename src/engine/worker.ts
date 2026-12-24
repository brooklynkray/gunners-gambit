// The thinking happens here, off to one side, so the candles never flicker while the computer is working.
import { botOf, choose } from './bots';
import { setUp, Thinker } from './search';

export type Job = { id: number; fen?: string; moves: string[] } & ({ kind: 'bot'; bot: string; ms: number } | { kind: 'look'; ms: number; nodes?: number });
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try { const b = setUp(data.fen, data.moves); postMessage({ id: data.id, ok: data.kind === 'bot' ? choose(b, botOf(data.bot), data.ms) : new Thinker(b).think({ ms: data.ms, nodes: data.nodes }) }); }
  catch (e) { postMessage({ id: data.id, error: String(e) }); }
};
