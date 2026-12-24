// Plays the battery and the trainer with real input. node tools/solo.mjs [match|coach|drills|review|phone ...]  Dev server must be running.
import { chromium } from 'playwright-core';
const want = process.argv.slice(2), SHOTS = process.env.SHOTS, URL0 = process.env.BASE ?? 'http://localhost:5180/'; let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '  pass' : '  FAIL', n, x); };
async function open(o = {}, qs = '?q=low') {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', env: { ...process.env, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/intel_icd.json' }, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] }), c = await b.newContext({ viewport: { width: 1280, height: 760 }, ...o }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU|WebGL|GL Driver/.test(m.text()) && errs.push(m.text())); await p.goto(URL0 + qs); await p.waitForFunction(() => window.gg, null, { timeout: 40000 }); return { b, p, errs };
}
const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` });
const until = (p, f, a, timeout = 15000) => p.waitForFunction(f, a, { timeout }).then(() => true, () => false);
const move = async (p, u) => { await until(p, () => !gg.busy); return p.evaluate((u) => gg.play(u.slice(0, 2), u.slice(2, 4)), u); };
const mine = (p) => until(p, () => !gg.busy && (gg.match.result || gg.match.turn === gg.solo?.seat));
const pick = async (p, bot, side, coach, time = 0) => { await p.click('[data-solo]'); await p.click(`[data-bot=${bot}]`); await p.click(`.card [data-side="${side}"]`); if ((await p.textContent('[data-coach]')) !== (coach ? 'On' : 'Off')) await p.click('[data-coach]'); if (!coach) await p.click(`.card [data-t="${time}"]`); };
const clear = (p) => p.evaluate(() => gg.solo && document.querySelector('#coach .row .btn:last-child')?.click());
const tests = {
  async match() {
    const { b, p, errs } = await open(); await p.waitForTimeout(700); await shot(p, 'solo-title'); await pick(p, 'finch', 'b', false, 2); await shot(p, 'solo-pick'); await p.click('.card [data-y]');
    ok('they open when you have steel', await until(p, () => gg.match.moves.length === 1) && await p.evaluate(() => gg.match.names.w === 'Rider Finch')); await mine(p); ok('your clock and theirs', await p.evaluate(() => gg.match.time.minutes === 5));
    ok('cannot move their pieces', !(await move(p, 'd2d4'))); await move(p, 'e7e5'); ok('they answer', await until(p, () => gg.match.moves.length === 3)); await mine(p); await p.waitForTimeout(500); await shot(p, 'solo-match');
    await p.click('[data-act=undo]'); ok('taking back undoes both moves', await until(p, () => gg.match.moves.length === 1 && gg.match.turn === 'b')); await move(p, 'd7d5'); await p.click('[data-act=undo]').catch(() => {}); await p.waitForTimeout(1500); await mine(p); ok('taking back while they think is safe', await p.evaluate(() => gg.match.turn === 'b'));
    await move(p, 'c7c5'); await mine(p); await p.click('[data-act=hint]'); ok('a hint points at a piece', await until(p, () => /Look at your/.test(gg.coached()))); await p.click('[data-act=hint]'); ok('then says why', await until(p, () => /to|takes|castle/.test(document.querySelector('#coach b')?.textContent ?? ''))); await p.waitForTimeout(300); await shot(p, 'solo-hint'); console.log('   ', await p.evaluate(() => gg.coached()));
    await p.click('[data-act=draw]'); ok('they refuse an early draw', await until(p, () => /play on/.test(document.querySelector('#said').textContent)));
    const n = await p.evaluate(() => gg.match.moves.length); await p.reload(); await until(p, () => window.gg); await p.waitForTimeout(300); await p.click('[data-resume]'); ok('carries on after a reload', await p.evaluate((n) => gg.match.moves.length === n && gg.solo.bot === 'finch' && gg.solo.seat === 'b', n));
    await p.click('[data-act=resign]'); await p.click('.card [data-y]'); await p.waitForSelector('.quote'); await p.waitForTimeout(400); await shot(p, 'solo-end'); await p.click('[data-a=again]'); ok('rematch swaps sides', await p.evaluate(() => gg.solo.seat === 'w' && gg.match.names.b === 'Rider Finch')); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async coach() {
    const { b, p, errs } = await open(); await pick(p, 'wick', 'w', true); await p.click('.card [data-y]'); await p.waitForTimeout(400); await move(p, 'e2e4'); await mine(p); ok('praise or a remark', await until(p, () => gg.coached().length > 12), await p.evaluate(() => gg.coached()));
    // a position where the queen can be thrown away
    await p.evaluate(() => { const m = new gg.Match(null, { w: 'Me', b: 'Padre Marlow' }); for (const u of 'e2e4 e7e5 d1h5 b8c6'.split(' ')) m.play(u.slice(0, 2), u.slice(2, 4)); gg.start(m, 'w', { bot: 'marlow', seat: 'w', coach: true }); }); await p.waitForTimeout(900); await move(p, 'h5f7');
    ok('warns before the queen is lost', await until(p, () => /Careful|sure/.test(gg.coached())), await p.evaluate(() => gg.coached())); await p.waitForTimeout(900); ok('and waits for you', await p.evaluate(() => gg.match.moves.length === 5)); await shot(p, 'coach-warn');
    await p.click('#coach .main'); ok('take it back', await until(p, () => gg.match.moves.length === 4 && gg.match.turn === 'w')); await move(p, 'h5f7'); await until(p, () => /Careful|sure/.test(gg.coached())); await p.click('#coach .row .btn:last-child'); ok('or play on, and pay for it', await until(p, () => gg.match.moves.length === 6 && gg.match.last.captured === 'q')); await shot(p, 'coach-paid'); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async drills() {
    const { b, p, errs } = await open(); await p.click('[data-train]'); await p.waitForTimeout(400); await shot(p, 'train'); let n = 0;
    for (const k of ['mate1', 'mate2', 'win']) {
      if (n++) { await p.keyboard.press('Escape'); await p.click('[data-a=menu]'); await p.click('[data-train]'); } await p.click(`[data-k=${k}]`); await p.waitForTimeout(300); const d = await p.evaluate(() => gg.drills[gg.drill.n]); ok(`${k}: says whose move it is`, (await p.textContent('#log')).startsWith(d.fen.split(' ')[1] === 'w' ? 'Brass to move' : 'Steel to move'));
      const wrong = await p.evaluate((d) => { const m = gg.match.chess.moves({ verbose: true }).find((m) => m.from + m.to !== d.line[0].slice(0, 4) && !m.san.includes('#')); return m.from + m.to; }, d); await move(p, wrong); ok(`${k}: a wrong move is refused`, /Not that one/.test(await p.evaluate(() => gg.coached())) && await p.evaluate(() => !gg.match.moves.length)); if (k === 'mate2') { await p.click('[data-act=hint]'); await p.click('[data-act=hint]'); await p.waitForTimeout(200); await shot(p, 'drill'); }
      const go = (u) => p.evaluate((u) => { const g = gg.play(u.slice(0, 2), u.slice(2, 4)); setTimeout(() => document.querySelector(`.picks [data-t="${u[4] ?? 'q'}"]`)?.click(), 80); return g; }, u); await go(d.line[0]); if (k === 'mate2') { ok('mate2: they answer', await until(p, () => gg.match.moves.length === 2 && !gg.busy)); await go(d.line[2]); }
      ok(`${k}: solved`, await until(p, () => gg.drill?.done), await p.evaluate(() => gg.coached())); await p.waitForTimeout(500); if (k !== 'mate2') await shot(p, `drill-${k}`); await p.click('#coach .main'); ok(`${k}: on to the next`, await p.evaluate((f) => gg.drill && gg.drills[gg.drill.n].fen !== f, d.fen));
    }
    ok('progress is kept', await p.evaluate(() => JSON.parse(localStorage['gg.drills']).length === 3)); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async review() {
    const { b, p, errs } = await open(); await p.evaluate(() => { const m = new gg.Match(null, { w: 'Me', b: 'Gunner Oakes' }); for (const u of 'e2e4 e7e5 f1c4 b8c6 g1f3 h7h6 f3g5 h6g5 d1h5 g7g6 h5g6 f7g6'.split(' ')) m.play(u.slice(0, 2), u.slice(2, 4)); gg.start(m, 'w', { bot: 'oakes', seat: 'w', coach: false }); }); await p.click('[data-act=resign]'); await p.click('.card [data-y]'); await p.click('[data-a=review]');
    ok('reads the match', await until(p, () => gg.review?.report, null, 25000)); await p.waitForTimeout(500); await shot(p, 'review'); const r = await p.evaluate(() => ({ s: gg.review.report.score, k: gg.review.report.key.map((v) => v.move.san) })); ok('finds the moves that cost it', r.k.includes('Ng5') && r.k.includes('Qxg6'), JSON.stringify(r));
    await p.click('#coach .main'); await p.waitForTimeout(300); await shot(p, 'review-moment'); console.log('   ', await p.evaluate(() => gg.coached())); await p.click('#log [data-ply="2"]'); ok('click a move to see it', await p.evaluate(() => gg.match.moves.length === 3)); await p.keyboard.press('ArrowRight'); ok('arrow keys step through', await p.evaluate(() => gg.match.moves.length === 4)); ok('and nothing can be moved', !(await move(p, 'e1e2')));
    await p.keyboard.press('Escape'); await p.click('[data-a=menu]'); await p.click('[data-train]'); ok('and it can be found again later', await p.locator('[data-k=review]:not(:disabled)').count() === 1); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async phone() {
    const { b, p, errs } = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.waitForTimeout(500); await shot(p, 'phone-title'); await p.tap('[data-solo]'); await p.waitForTimeout(400); await shot(p, 'phone-pick'); await p.tap('[data-bot=wick]'); await p.tap('.card [data-side=w]'); await p.tap('.card [data-y]'); await p.waitForTimeout(1500); await p.tap('[data-act=hint]'); await until(p, () => /Look at/.test(gg.coached())); await p.waitForTimeout(1200); await shot(p, 'phone-hint');
    ok('nothing spills sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); const box = await p.evaluate(() => { const a = document.querySelector('#coach').getBoundingClientRect(), q = gg.project('e1'); return [a.top, q[1], q[0]]; }); ok('the coach does not cover your king', box[1] < box[0], JSON.stringify(box.map(Math.round))); ok('no errors', !errs.length, errs[0]); await b.close();
  },
};
for (const n of want.length ? want : Object.keys(tests)) { console.log(n); await tests[n]().catch((e) => ok(`${n} ran to the end`, false, e.message.split('\n').slice(0, 3).join(' '))); }
process.exit(bad ? 1 : 0);
