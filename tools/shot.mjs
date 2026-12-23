// Look at the game: node tools/shot.mjs <name> [js to run first] [wait ms] [WxH]. Dev server must be running.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const [name, js = '', wait = '1500', size = '1440x900'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
const env = { ...process.env, ...(process.env.GPU === 'nvidia' ? {} : { VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/intel_icd.json', VK_LOADER_DRIVERS_DISABLE: '*nvidia*' }) };
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', env, args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width, height }, hasTouch: width < 900 }), log = [];
p.on('console', (m) => { if (m.type() !== 'debug' && !/vite/.test(m.text())) log.push(`${m.type()}: ${m.text()}`.slice(0, 700)); }); p.on('pageerror', (e) => log.push(`ERROR ${e.message}`));
await p.goto(`http://localhost:5180/${process.env.QS ?? ''}`); await p.waitForFunction(() => window.gg, null, { timeout: 45000 }).catch(() => log.push('never became ready'));
if (js) await p.evaluate(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms));${js}})()`).catch((e) => log.push(`JS ${e.message}`));
await p.waitForTimeout(Number(wait)); mkdirSync('shots', { recursive: true }); await p.screenshot({ path: `shots/${name}.png` });
console.log(name, await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), d = g?.getExtension('WEBGL_debug_renderer_info'); return d && g.getParameter(d.UNMASKED_RENDERER_WEBGL); })); if (log.length) console.log([...new Set(log)].join('\n')); await b.close();
