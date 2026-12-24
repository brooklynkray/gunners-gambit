// Makes the drills. The battery plays itself, and any position with exactly one right answer is kept.
//   node tools/drills.mjs <seed> <seconds> <out.json>     then: node tools/drills.mjs join <out.json> <in.json...>
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const [a, b, c, ...rest] = process.argv.slice(2);
if (a === 'join') {
  const all = [c, ...rest].flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))), seen = new Set(), out = [];
  for (const kind of ['mate1', 'win', 'mate2']) { const by = {}; let n = 0; for (const d of all.filter((d) => d.kind === kind)) { const key = d.fen.split(' ')[0]; by[d.theme] ??= 0; if (seen.has(key) || by[d.theme] >= (kind === 'win' ? 12 : 9) || n >= 24) continue; seen.add(key); by[d.theme]++; n++; out.push(d); } console.log(kind, n, JSON.stringify(by)); }
  writeFileSync(b, `[\n${out.map(({ theme, ...d }) => JSON.stringify(d)).join(',\n')}\n]\n`); process.exit();
}
const s = await createServer({ server: { middlewareMode: true }, logLevel: 'error' }), { BOTS, choose } = await s.ssrLoadModule('/src/engine/bots.ts'), { MATE, setUp, Thinker } = await s.ssrLoadModule('/src/engine/search.ts'), { uci, taken } = await s.ssrLoadModule('/src/engine/board.ts'), { Chess } = await s.ssrLoadModule('/node_modules/chess.js/dist/esm/chess.js');
let x = Number(a) * 7919 + 1; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647, end = Date.now() + Number(b) * 1000, out = [];
/** Can the side to move force mate in n? By trying everything, so there is no doubt. */
const forced = (q, n) => q.legal().filter((m) => { q.play(m); let all = true; const replies = q.legal(); if (!replies.length) all = q.check; else if (n === 1) all = false; else for (const r of replies) { q.play(r); const ok = forced(q, n - 1).length > 0; q.undo(); if (!ok) { all = false; break; } } q.undo(); return all; });
while (Date.now() < end) {
  const g = new Chess(), ms = [], pair = [BOTS[1 + Math.floor(rnd() * 2)], BOTS[2]]; let last = -9;
  while (!g.isGameOver() && ms.length < 110 && Date.now() < end) {
    const q = setUp(undefined, ms), fen = g.fen(), pieces = g.board().flat().filter(Boolean).length;
    if (ms.length > 12 && pieces > 9 && ms.length - last > 7 && !q.check) {
      const t = new Thinker(q), r = t.rank(3), keep = (d) => { out.push(d); last = ms.length; }, piece = (u) => g.get(u.slice(0, 2)).type;
      if (r[0].score === MATE - 1) { const one = forced(q, 1); if (one.length === 1) keep({ kind: 'mate1', fen, line: [uci(one[0])], theme: piece(uci(one[0])) }); }
      else if (r[0].score === MATE - 3) { const two = forced(q, 2); if (two.length === 1) { const u = uci(two[0]); q.play(two[0]); const f = new Thinker(q).think({ depth: 4 }); q.undo(); const m = q.find(u); keep({ kind: 'mate2', fen, line: [u, f.move, f.line[1]], theme: piece(u) + (taken(m) ? 'x' : '') }); } }
      else if (r[0].score > 230 && r[1] && r[1].score < 90 && r[1].score > -250 && r[0].score < MATE - 300) {
        const f = new Thinker(q).think({ nodes: 150_000 }); let next = -Infinity;
        if (f.move === r[0].move && f.score > 230 && f.score < MATE - 300) { for (const m of q.legal()) { if (uci(m) === f.move) continue; q.play(m); const v = -(new Thinker(q).think({ depth: 5 })?.score ?? 0); q.undo(); if (v > next) next = v; if (next > 110) break; } if (next <= 110) keep({ kind: 'win', fen, line: f.line.slice(0, 5), score: f.score, theme: piece(f.move) + (g.get(f.move.slice(2, 4)) ? 'x' : '') }); }
      }
    }
    const m = choose(q, pair[ms.length % 2], 200, rnd); g.move({ from: m.move.slice(0, 2), to: m.move.slice(2, 4), promotion: m.move[4] }); ms.push(m.move);
  }
}
writeFileSync(c, JSON.stringify(out)); console.log(c, out.length); await s.close(); process.exit();
