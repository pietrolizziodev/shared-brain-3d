// Measures the CPU used by the whole browser, all processes together, on Linux:
//   node tools/measure-cpu.mjs [scene]
// 100% is one core. Not part of the test suite: the numbers depend on the machine.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createApp } from '../lib/server.mjs';

const scenes = process.argv.slice(2), SECONDS = 8;
const executablePath = [process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const server = createApp({ web: fileURLToPath(new URL('../web', import.meta.url)) });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath });

/** CPU ticks of this process's descendants. */
function ticks() {
  const all = new Map();
  for (const pid of readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
    try { const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); all.set(pid, { parent: f[1], t: Number(f[11]) + Number(f[12]) }); } catch { /* gone */ }
  }
  const mine = (pid) => { for (let p = all.get(pid); p; p = all.get(p.parent)) if (p.parent === String(process.pid)) return true; return false; };
  return [...all].filter(([pid]) => mine(pid)).reduce((sum, [, p]) => sum + p.t, 0);
}
async function measure(page) {
  const frames = () => page.evaluate(() => window.sharedBrain ? window.sharedBrain.view.frames : 0);
  const f = await frames(), t = ticks(), at = Date.now();
  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  const s = (Date.now() - at) / 1000, cpu = ticks() - t;
  return `${(cpu / s).toFixed(1).padStart(6)}% of a core, ${((await frames() - f) / s).toFixed(1).padStart(5)} frames/s`;
}

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('about:blank');
console.log(`${cpus()[0].model}, ${cpus().length} threads, Chromium ${browser.version()}`);
console.log('empty page          ', await measure(page));
for (const scene of scenes.length ? scenes : ['milky-way']) {
  await page.goto('about:blank');
  await page.goto(`http://127.0.0.1:${server.address().port}/#${scene}`);
  await page.waitForFunction(() => window.sharedBrain && window.sharedBrain.view.frames > 5);
  console.log(scene.padEnd(12), 'moving ', await measure(page));
  await page.waitForFunction(() => !window.sharedBrain.view.running, null, { timeout: 60000 });
  console.log(scene.padEnd(12), 'at rest', await measure(page));
}
console.log('GPU:', await page.evaluate(() => { const gl = window.sharedBrain.view.renderer.gl, x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; }));
await browser.close();
server.close();
