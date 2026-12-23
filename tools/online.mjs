// Two people, two browsers, one real online match. node tools/online.mjs [match|trouble]   BASE=<url> to test the published game.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE ?? 'http://localhost:5180/', want = process.argv[2]; let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '  pass' : '  FAIL', n, x); };
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', env: { ...process.env, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/intel_icd.json' }, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] }), errs = [];
const person = async (url = BASE) => { const c = await b.newContext({ viewport: { width: 760, height: 560 } }), p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', (e) => errs.push(e.message)); const u = new URL(url); u.searchParams.set('q', 'low'); await p.goto(u.href); await p.waitForFunction(() => window.gg, null, { timeout: 40000 }); return p; };
const n = (p) => p.evaluate(() => gg.match.moves.length), until = (p, f, a) => p.waitForFunction(f, a, { timeout: 12000 }).then(() => true, () => false), move = (p, x, y) => p.evaluate(([x, y]) => gg.play(x, y), [x, y]), sees = (p, k) => until(p, (k) => gg.match.moves.length === k && !gg.busy, k), act = (p, k) => p.click(`[data-act=${k}]`);
async function meet(clock = 0) {
  const a = await person(); await a.click('[data-online]'); await a.fill('[data-me]', 'Alpha'); await a.click('.card [data-side=w]'); await a.click(`.card [data-t="${clock}"]`); await a.click('.card [data-y]'); const link = await a.inputValue('.link');
  const g = await person(link); await g.fill('[data-me]', 'Bravo'); await g.click('.card [data-y]'); await g.click('[data-sit]'); await Promise.all([a, g].map((p) => p.waitForSelector('#hud:not([hidden])'))); return { a, g, link };
}
const jobs = {
  async match() {
    const { a, g, link } = await meet(1); ok('friend joins by link', await g.evaluate(() => gg.net.side === 'b' && gg.match.names.w === 'Alpha' && gg.match.names.b === 'Bravo')); ok('each sits on their own side', await until(g, () => Math.abs(Math.cos(gg.stage.aim.a) + 1) < 0.01));
    ok('cannot move out of turn', !(await move(g, 'e7', 'e5')) && (await n(g)) === 0); const t = Date.now(); await move(a, 'e2', 'e4').then(() => {}); ok('move arrives', await sees(g, 1), `${Date.now() - t} ms with both animations`); await move(g, 'd7', 'd5'); await sees(a, 2); await move(a, 'e4', 'd5'); ok('capture arrives', await sees(g, 3) && await g.evaluate(() => gg.match.captured('w').length === 1));
    const [c1, c2] = await Promise.all([a, g].map((p) => p.evaluate(() => gg.match.clock.b))); ok('clocks agree', Math.abs(c1 - c2) < 900, `${Math.round(Math.abs(c1 - c2))} ms apart`);
    const w = await person(link); await w.fill('[data-me]', 'Watcher'); await w.click('.card [data-y]'); await w.click('[data-a=watch]'); ok('a third person can only watch', (await sees(w, 3)) && !(await move(w, 'd8', 'd5')));
    await act(g, 'say'); await g.click('[data-l="2"]'); ok('quick chat arrives', await a.waitForSelector('.toast:has-text("Have that!")').then(() => true, () => false));
    await act(a, 'undo'); await g.click('.card [data-y]'); ok('take-back, when allowed', await sees(a, 2) && await sees(g, 2)); await act(a, 'undo'); await a.waitForTimeout(100); await g.click('.card [data-n]'); await a.waitForTimeout(700); ok('and not when refused', (await n(a)) === 2);
    await act(a, 'draw'); await g.click('.card [data-y]'); await Promise.all([a, g].map((p) => p.waitForSelector('[data-a=again]'))); ok('draw agreed on both', await a.evaluate(() => gg.match.result.reason) === 'agreed' && await g.evaluate(() => gg.match.result.reason) === 'agreed');
    await a.click('[data-a=again]'); await g.waitForSelector('.toast:has-text("rematch")'); await g.click('[data-a=again]'); ok('rematch swaps sides', await until(a, () => gg.net.side === 'b' && !gg.match.moves.length && !gg.match.result) && await until(g, () => gg.net.side === 'w' && !gg.match.moves.length)); ok('watcher follows the rematch', await until(w, () => gg.net.room.game === 2));
  },
  async trouble() {
    const { a, g } = await meet(0); await move(a, 'f2', 'f3'); await sees(g, 1); await a.reload(); await a.waitForSelector('#hud:not([hidden])'); ok('reload comes straight back', (await n(a)) === 1 && await a.evaluate(() => gg.net.side === 'w'));
    await g.close(); ok('says when a friend drops off', await until(a, () => !gg.net.foeHere)); const c = g.context(), g2 = await c.newPage(); g2.setDefaultTimeout(12000); await g2.goto(BASE + '?q=low'); await g2.waitForFunction(() => window.gg); await g2.click('[data-back]'); ok('friend returns from the menu', await sees(g2, 1) && await until(a, () => gg.net.foeHere));
    await until(g2, () => gg.net.up); await c.setOffline(true); await g2.waitForTimeout(300); await g2.evaluate(() => { void gg.play('e7', 'e5'); }); await g2.waitForTimeout(900); await c.setOffline(false); ok('a move made with no signal gets through', await until(a, () => gg.match.moves.length === 2) || (await a.waitForTimeout(12000), (await n(a)) === 2));
    await until(a, () => !gg.busy); await move(a, 'g2', 'g4'); await sees(g2, 3); await move(g2, 'd8', 'h4'); await Promise.all([a, g2].map((p) => p.waitForSelector('[data-a=again]'))); ok('checkmate, told from each side', (await g2.textContent('.card h2')) === 'You win' && (await a.textContent('.card h2')) === 'Bravo wins');
  },
};
for (const k of want ? [want] : Object.keys(jobs)) { console.log(k); await jobs[k]().catch((e) => ok(`${k} ran to the end`, false, e.message.split('\n').slice(0, 3).join(' '))); } ok('no errors', !errs.length, errs[0]); await b.close(); process.exit(bad ? 1 : 0);
