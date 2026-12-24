// The battery: six opponents, from somebody who has just learnt the moves to somebody who will punish every slip.
// Each is a character, not a dial: what they miss, what they like, and how they talk. All of them are invented.
import type { PieceSymbol } from 'chess.js';
import { MATE, Thinker, type Taste } from './search';
import type { Board } from './board';

export type BotId = 'wick' | 'oakes' | 'finch' | 'marlow' | 'thorne' | 'ashdown';
export type Moment = 'hello' | 'took' | 'lost' | 'check' | 'ahead' | 'behind' | 'won' | 'beaten' | 'drew';
export interface Bot {
  id: BotId; name: string; piece: PieceSymbol; level: string; about: string; taste: Taste;
  /** How far they look: whole moves deep, or a time and a limit for those who really think. */
  depth?: number; ms?: number; nodes?: number;
  /** How far their judgement wanders, in hundredths of a pawn. */
  wander: number;
  /** How often they simply do not look at what you might do next. */
  miss: number;
  lines: Record<Moment, string[]>;
}

export const BOTS: Bot[] = [
  { id: 'wick', name: 'Recruit Wick', piece: 'p', level: 'Just learnt the moves', about: 'Keen as anything. Leaves pieces lying about.', taste: {}, depth: 1, wander: 140, miss: 0.42, lines: {
    hello: ['Is it the horses that go in an L?', 'I read half a book about this!'], took: ['Ooh, was that free?', 'Got one!'], lost: ['Oh. I was using that.', 'I did wonder about that one.'], check: ['Check! That is check, right?'], ahead: ['Hang on. Am I winning?'], behind: ['This is going well. For you.'], won: ['I won? I WON!'], beaten: ['Good game! Again?', 'I nearly had you. Sort of.'], drew: ['Does that mean we both won?'] } },
  { id: 'oakes', name: 'Gunner Oakes', piece: 'p', level: 'Plays for fun', about: 'Takes anything you offer, traps included.', taste: { attack: 0.5 }, depth: 2, wander: 105, miss: 0.3, lines: {
    hello: ['Loser makes the tea.', 'Quick one before supper?'], took: ['Mine now, thanks.', 'Finders keepers.'], lost: ['Fair enough, I left it out.', 'Didn\'t need that anyway.'], check: ['Check. Mind your king.'], ahead: ['Kettle\'s over there, by the way.'], behind: ['I\'ll get the mugs, shall I?'], won: ['Milk, two sugars.'], beaten: ['Alright, I\'ll make it. How do you take it?'], drew: ['Make your own tea, then.'] } },
  { id: 'finch', name: 'Rider Finch', piece: 'n', level: 'Knows a trick or two', about: 'Attacks first, thinks later. Watch your king.', taste: { attack: 2.2 }, depth: 3, wander: 65, miss: 0.16, lines: {
    hello: ['I only ride forwards.', 'Keep up if you can.'], took: ['Too slow!', 'Straight through.'], lost: ['Worth it for the view.', 'Plenty more where that came from.'], check: ['Check! Run!', 'Check. I can smell the finish.'], ahead: ['You should have castled.'], behind: ['A charge is still a charge.'], won: ['Never saw me coming.'], beaten: ['What a way to go, though.'], drew: ['A draw? How dull.'] } },
  { id: 'marlow', name: 'Padre Marlow', piece: 'b', level: 'A proper club player', about: 'Patient and tidy. Gives you nothing for free.', taste: { solid: 1.2 }, depth: 4, wander: 32, miss: 0.04, lines: {
    hello: ['Take your time. I shall.', 'May the best mind win.'], took: ['I am afraid that was loose.', 'Forgive me.'], lost: ['Well spotted.', 'A fair exchange, I hope.'], check: ['Check, my friend.'], ahead: ['Patience is a virtue.'], behind: ['I must confess, I do not like this.'], won: ['You played bravely. Shall we go over it?'], beaten: ['Splendidly done. I mean it.'], drew: ['Peace. My favourite result.'] } },
  { id: 'thorne', name: 'Captain Thorne', piece: 'r', level: 'Hard to beat', about: 'Cold and accurate. One slip is enough.', taste: { attack: 0.4 }, ms: 500, nodes: 45_000, wander: 5, miss: 0, lines: {
    hello: ['Begin.', 'Do try to make it interesting.'], took: ['Careless.', 'Noted.'], lost: ['Accounted for.', 'As planned.'], check: ['Check.'], ahead: ['You may resign whenever you like.'], behind: ['Hm.'], won: ['As expected.'], beaten: ['Again. Now.'], drew: ['Unsatisfactory.'] } },
  { id: 'ashdown', name: 'Colonel Ashdown', piece: 'k', level: 'Everything the battery has', about: 'Thinks as long and as hard as the game allows.', taste: {}, ms: 1800, wander: 7, miss: 0, lines: {
    hello: ['The board, then. Let us see what you are.', 'I have been looking forward to this.'], took: ['Thank you.'], lost: ['Good. Now what?'], check: ['Check.', 'Mind the king.'], ahead: ['You are still thinking. I like that.'], behind: ['Now THIS is a game.'], won: ['I have seen generals do worse.'], beaten: ['Outstanding. The board is yours tonight.'], drew: ['Well held.'] } },
];
export const botOf = (id: string): Bot => BOTS.find((b) => b.id === id) ?? BOTS[0];

export interface Choice { move: string; /** how the bot feels about its position, in hundredths of a pawn */ score: number }
/** What this opponent plays here. `ms` is the most time the clock allows. */
export function choose(b: Board, bot: Bot, ms = Infinity, rnd: () => number = Math.random): Choice | null {
  const side = b.side, t = new Thinker(b, bot.taste, side), lean = () => (rnd() + rnd() + rnd() - 1.5) * 2 * bot.wander;
  if (!bot.depth) { const f = t.think({ ms: Math.min(ms, bot.ms ?? 1000), nodes: bot.nodes }); if (!f) return null; if (!bot.wander || Math.abs(f.score) > MATE - 300 || b.ply > 7) return { move: f.move, score: f.score }; }
  // The good players vary their openings, so no two matches start alike
  const depth = bot.depth ?? 4, all = t.rank(depth); if (!all.length) return null;
  if (all[0].score === MATE - 1 && (bot.depth !== 1 || rnd() < 0.6)) return all[0];
  const pool = rnd() < bot.miss ? t.glance() : all; let best = pool[0], top = -Infinity;
  for (const m of pool) { const v = m.score + lean(); if (v > top) { top = v; best = m; } }
  return { move: best.move, score: all.find((m) => m.move === best.move)?.score ?? best.score };
}
