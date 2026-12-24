// Plays the game with real input. node tools/play.mjs [mouse|flat|keys|touch|speed ...]  Dev server must be running.
import { chromium } from 'playwright-core';
const intel = { VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/intel_icd.json' }, want = process.argv.slice(2); let bad = 0;
const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? '  pass' : '  FAIL', n, x); };
async function open(o = {}, qs = '', nvidia = false) {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', env: { ...process.env, ...(nvidia ? {} : intel) }, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] }), c = await b.newContext({ viewport: { width: 1000, height: 680 }, ...o }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); await p.goto(`http://localhost:5180/${qs}`); await p.waitForFunction(() => window.gg, null, { timeout: 40000 }); return { b, p, errs };
}
const idle = (p) => p.waitForFunction(() => !gg.busy, null, { timeout: 8000 }).then(() => p.waitForTimeout(120));
const at = (p, s, y = 0) => p.evaluate(([q, y]) => { const c = document.querySelector(`#flat:not([hidden]) [data-sq=${q}]`); if (c) { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; } return gg.project(q, y); }, [s, y]);
// People grab a piece by its head: its foot may be hidden behind the piece in front
const head = (p, s) => at(p, s, 0.78);
const fen = (p) => p.evaluate(() => gg.match.chess.fen().split(' ')[0]);
const load = (p, f, time = null) => p.evaluate(([f, t]) => { const m = new gg.Match(t, { w: 'A', b: 'B' }); m.chess.load(f); gg.start(m); }, [f, time]);
const click = async (p, a, b) => { await p.mouse.click(...(await head(p, a))); await p.waitForTimeout(60); await p.mouse.click(...(await at(p, b))); await idle(p); };
const drag = async (p, a, b) => { await p.mouse.move(...(await head(p, a))); await p.mouse.down(); const t = await at(p, b); await p.mouse.move(...t, { steps: 6 }); await p.mouse.up(); await idle(p); };
const settle = (p) => p.waitForFunction(() => Math.abs(gg.stage.view.a - gg.stage.aim.a) < 0.002 && gg.stage.drift < 0.002, null, { timeout: 9000 });

const tests = {
  async mouse() {
    const { b, p, errs } = await open(); await p.click('[data-go]'); await p.fill('[data-n=w]', 'Brooklyn'); await p.click('[data-t="1"]'); await p.click('.card [data-y]'); await settle(p); console.log('  e2 foot, head pick:', await p.evaluate(() => [gg.table.pick(...gg.project('e2')), gg.table.pick(...gg.project('e2', 0.78))]));
    await click(p, 'e2', 'e4'); ok('click move', (await fen(p)).includes('4P3')); await p.waitForTimeout(600); await settle(p); ok('table turns to the other player', await p.evaluate(() => Math.abs(Math.cos(gg.stage.view.a) + 1) < 0.01));
    await drag(p, 'd7', 'd5'); ok('drag move from the far side', (await fen(p)).includes('3p4')); await p.waitForTimeout(500); await settle(p); const f = await fen(p); await drag(p, 'e4', 'e6'); ok('illegal drag refused', (await fen(p)) === f);
    await click(p, 'e4', 'd5'); await p.waitForTimeout(1300); ok('capture shown on the plate', await p.locator('.took img').count() === 1); ok('clock runs', await p.evaluate(() => gg.match.clock.b < 180000));
    await p.reload(); await p.waitForFunction(() => window.gg); await p.click('[data-resume]'); ok('carries on after a reload', await p.evaluate(() => gg.match.moves.length === 3 && gg.match.names.w === 'Brooklyn')); await settle(p);
    await p.click('[data-act=undo]'); ok('undo', await p.evaluate(() => gg.match.moves.length === 2)); await p.click('[data-act=draw]'); await p.click('.card [data-n]'); ok('draw can be declined', await p.evaluate(() => !gg.match.result));
    await p.click('[data-act=resign]'); await p.click('.card [data-y]'); await p.waitForSelector('[data-a=again]', { timeout: 9000 }); await p.click('[data-a=again]'); ok('resign, then rematch with sides swapped', await p.evaluate(() => gg.match.names.b === 'Brooklyn' && !gg.match.moves.length)); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async flat() {
    const { b, p, errs } = await open({}, '?q=low'); await load(p, 'k7/4P3/8/8/8/8/8/K6R w - - 0 1'); await p.click('[data-act=view]'); await p.waitForTimeout(100);
    await p.mouse.click(...(await at(p, 'e7'))); await p.mouse.click(...(await at(p, 'e8'))); await p.click('[data-t=n]'); await idle(p); ok('promote to a horse on the flat board', (await fen(p)).startsWith('k3N3')); await p.waitForTimeout(500);
    await drag(p, 'a8', 'a7'); ok('flat drag', (await fen(p)).includes('/k7/')); await load(p, '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'); await click(p, 'e1', 'c1'); ok('castle long', (await fen(p)).endsWith('2KR3R'));
    await load(p, '7k/5Q2/8/6K1/8/8/8/8 w - - 0 1'); await click(p, 'g5', 'g6'); await p.waitForSelector('.card h2'); ok('stalemate is a draw', (await p.textContent('.card h2')) === 'Drawn'); await p.click('[data-a=look]');
    await load(p, '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', { minutes: 0.02, increment: 0 }); for (const [x, y] of [['a1', 'a2'], ['e8', 'e7']]) { await click(p, x, y); await p.waitForTimeout(500); } await p.waitForSelector('.card h2', { timeout: 6000 }); ok('flag falls', await p.evaluate(() => gg.match.result?.reason) !== undefined, await p.textContent('.card p')); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async keys() {
    const { b, p, errs } = await open({}, '?q=low'); await p.click('[data-go]'); await p.click('.card [data-y]'); await p.waitForTimeout(300); await p.evaluate(() => document.activeElement.blur()); const k = async (...a) => { for (const x of a) { await p.keyboard.press(x); await p.waitForTimeout(50); } };
    await k('ArrowUp', 'Enter', 'ArrowUp', 'ArrowUp', 'Enter'); await idle(p); ok('move with arrows and Enter', (await fen(p)).includes('4P3')); await k('u'); ok('U takes it back', await p.evaluate(() => !gg.match.moves.length)); await k('Escape'); ok('Escape opens the menu', await p.locator('.card').count() === 1); await k('Escape'); ok('and closes it', await p.locator('.card').count() === 0); ok('no errors', !errs.length, errs[0]); await b.close();
  },
  async touch() {
    const { b, p, errs } = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.tap('[data-go]'); await p.tap('.card [data-y]'); await p.waitForTimeout(1200); await settle(p);
    await p.touchscreen.tap(...(await at(p, 'g1'))); await p.waitForTimeout(80); await p.touchscreen.tap(...(await at(p, 'f3'))); await idle(p); ok('tap move on a phone', (await fen(p)).includes('5N2')); ok('nothing spills sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); ok('no errors', !errs.length, errs[0]); await b.close();
  },
};
const speed = async (nvidia) => { const { b, p } = await open({ viewport: { width: 1440, height: 900 } }, '?q=high', nvidia); await p.evaluate(() => { gg.start(new gg.Match()); gg.stage.pace = () => {}; }); await p.waitForTimeout(1500); const r = await p.evaluate(async () => { const t = []; let l = performance.now(); await new Promise((d) => { const f = (n) => { t.push(n - l); l = n; t.length < 150 ? requestAnimationFrame(f) : d(); }; requestAnimationFrame(f); }); t.sort((a, b) => a - b); return { fps: Math.round(1000 / t[75]), slowest: Math.round(t[142]), draws: gg.stage.renderer.info.render.calls, tris: gg.stage.renderer.info.memory.geometries }; }); console.log('  speed', nvidia ? 'NVIDIA' : 'Intel', JSON.stringify(r)); await b.close(); };
for (const n of want.length ? want : Object.keys(tests)) { console.log(n); if (n.startsWith('speed')) await speed(n === 'speed-nvidia'); else await tests[n]().catch((e) => ok(`${n} ran to the end`, false, e.message.split('\n')[0])); }
process.exit(bad ? 1 : 0);
