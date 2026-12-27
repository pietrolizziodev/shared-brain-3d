// Records the pictures and videos in docs/ from the demo notes (videos need ffmpeg):
//   node tools/capture.mjs stills | bridges | readme | social | preview
// Everything runs on a simulated clock, so films are smooth even on a machine
// without a graphics card. The same clock lets several browsers share a film:
// each plays it from the start and records only its own part.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { createApp } from '../lib/server.mjs';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const executablePath = [process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const FPS = 30, BROWSERS = Math.min(4, cpus().length);
const server = createApp({ web: at('web') });
await new Promise((r) => server.listen(0, '127.0.0.1', r));

/** Runs `work` in a browser of its own, on a page where time only moves with `tick`. */
async function browse(options, hash, work, css = '') {
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await (await browser.newContext({ ...options, bypassCSP: true })).newPage();
    await page.addInitScript(() => {
      let now = 0, queue = [];
      performance.now = () => now;
      window.requestAnimationFrame = (f) => queue.push(f);
      window.tick = (ms, count = 1) => { while (count--) { now += ms; const q = queue; queue = []; q.forEach((f) => f(now)); } };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/?capture#${hash}`);
    await page.waitForFunction(() => window.sharedBrain, null, { polling: 50 });
    if (css) { await page.addStyleTag({ content: css }); await page.evaluate(() => window.sharedBrain.view.resize()); }
    return await work(page);
  } finally { await browser.close(); }
}
/** Lets the scene run, a second at a time: without a graphics card the drawing falls behind. */
async function settle(page, seconds) {
  for (let i = 0; i < seconds; i++) await page.evaluate((fps) => { window.tick(1000 / fps, fps); window.sharedBrain.view.renderer.gl.finish(); }, FPS);
}
async function ffmpeg(...args) {
  const [code] = await once(spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args.map(String)], { stdio: 'inherit' }), 'close');
  if (code) throw new Error('ffmpeg failed');
}

/* pictures */
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, { defaultBrowserType: _, ...PHONE } = devices['Pixel 7'];
async function stills() {
  await Promise.all([
    ['black-hole', DESKTOP, 'black-hole', 5], ['only', DESKTOP, 'helix/only-b', 5], ['bubbles', DESKTOP, 'bubbles', 3], ['phone', PHONE, 'milky-way', 6],
  ].map(([name, options, hash, seconds]) => browse(options, hash, async (page) => {
    await settle(page, seconds);
    await page.screenshot({ path: at(`docs/${name}.jpg`), type: 'jpeg', quality: 82 });
  })).concat(bridges()));
}
/** One bridge of each kind, side by side, with the reason each gives. */
async function bridges() {
  const dir = await mkdtemp(join(tmpdir(), 'bridges-')), titles = ['Harbour Bakery', 'Brake noise complaints'];
  await Promise.all(titles.map((title, i) => browse({ viewport: { width: 700, height: 350 }, deviceScaleFactor: 2 }, 'milky-way', async (page) => {
    await page.evaluate((title) => {
      const { view, pair } = window.sharedBrain, c = view.camera;
      view.selectBridge(pair.bridges.find((b) => b.a.label === title));
      window.tick(1); // the camera measures the window
      c.distance = c.goalDistance = c.focal / ((c.width - 90) / 2 / c.all[0]) + c.depth;
      c.pan = [0, 0, 0]; c.goalPan = [0, 0, 0];
    }, title);
    await settle(page, 2);
    await page.screenshot({ path: join(dir, i + '.png') });
  }, BARE)));
  await ffmpeg('-i', join(dir, '0.png'), '-i', join(dir, '1.png'), '-filter_complex', '[0]pad=iw+4:ih:0:0:0x3a3a3d[a];[a][1]hstack', '-q:v', 3, at('docs/bridges.jpg'));
  await rm(dir, { recursive: true });
}

/* films */
const BARE = 'header, footer, nav { display: none !important; }';
const TITLES = `${BARE}
  body::before { content: ""; position: fixed; z-index: 1; left: 0; right: 0; top: 0; height: 150px; background: linear-gradient(rgba(3, 3, 4, .9) 40%, rgba(3, 3, 4, 0)); pointer-events: none; }
  #panel { z-index: 2; }
  .film { position: fixed; z-index: 1; left: 40px; top: 34px; max-width: 560px; text-wrap: balance; font-weight: 600; font-size: 30px; line-height: 1.2; letter-spacing: -.01em; text-shadow: 0 0 4px #030304, 0 0 12px #030304, 0 0 24px #030304; }
  .film + .film { top: auto; bottom: 26px; font-size: 15px; font-weight: 400; letter-spacing: 0; color: var(--soft); }
  @media (max-width: 760px) { .film { left: 28px; right: 28px; top: 28px; font-size: 28px; } .film + .film { display: none; } #panel { max-height: 262px; } }`;

/**
 * A film is a list of shots `[seconds, setup, move]`: `setup` runs once in the page,
 * `move(camera, t)` before every frame with t from 0 to 1.
 */
async function film({ size: [width, height], scale, css, shots }, encode) {
  const dir = await mkdtemp(join(tmpdir(), 'film-'));
  const frames = shots.flatMap(([seconds, setup, move], shot) => Array.from({ length: Math.round(seconds * FPS) }, (_, i, { length } = { length: Math.round(seconds * FPS) }) => ({ shot, first: i === 0, t: i / (length - 1) })));
  const record = (from, to) => browse({ viewport: { width, height }, deviceScaleFactor: scale }, 'milky-way', async (page) => {
    await page.evaluate((shots) => {
      window.shots = shots.map(([setup, move]) => [setup, move].map((f) => f && (0, eval)(`(${f})`)));
      window.caption = (text) => { document.querySelectorAll('.film').forEach((e) => e.remove()); for (const t of [text, 'Shared Brain 3D · demo with invented people']) document.body.append(Object.assign(document.createElement('p'), { className: 'film', textContent: t })); };
      window.titles = (titles) => { const { view } = window.sharedBrain; view.paint = () => Object.getPrototypeOf(view).paint.call(view, { titles }); };
      window.step = ({ shot, first, t }, ms) => {
        const { view, pair } = window.sharedBrain, [setup, move] = window.shots[shot];
        if (first && setup) setup(view, pair);
        if (move) move(view.camera, t);
        window.tick(ms);
      };
    }, shots.map(([, setup, move]) => [setup && String(setup), move && String(move)]));
    // The part before `from` belongs to another browser: play it without drawing.
    await page.evaluate(([before, ms]) => {
      const { renderer } = window.sharedBrain.view;
      renderer.draw = () => {};
      before.forEach((f) => window.step(f, ms));
      delete renderer.draw;
    }, [frames.slice(0, from), 1000 / FPS]);
    for (let i = from; i < to; i++) {
      await page.evaluate(([f, ms]) => window.step(f, ms), [frames[i], 1000 / FPS]);
      await page.screenshot({ path: join(dir, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 96 });
    }
  }, css);
  const part = Math.ceil(frames.length / BROWSERS);
  await Promise.all(Array.from({ length: BROWSERS }, (_, i) => record(i * part, Math.min(frames.length, (i + 1) * part))));
  await encode(['-framerate', FPS, '-i', join(dir, '%05d.jpg')]);
  await rm(dir, { recursive: true });
}

const scene = (id, titles = true) => `document.querySelector('[data-scene=${id}]').click(); window.titles(${titles});`;
const list = (id) => `document.querySelector('[data-list=${id}]').click();`;
const pick = (key) => `view.dispatchEvent(new CustomEvent('pick', { detail: { node: pair.byKey.get('${key}'), fly: true } }));`;
const closer = (from, to) => `(c, t) => { c.distance = c.goalDistance = c.home * (${from} + ${to - from} * (1 - (1 - t) ** 3)); }`;
// On the tall film the caption is at the top and a sheet at the bottom: keep the map between them.
const between = 'if (innerWidth < 760) { view.camera.goalShift = [0, -96]; view.camera.goalDistance = view.camera.home * 0.8; view.setInsets = () => {}; }';

async function social() {
  await mkdir(at('docs/social'), { recursive: true });
  const shots = [
    [3.4, `() => { ${scene('milky-way')} caption('The notes of two colleagues in one map'); }`, closer(1.2, 0.86)],
    [4, `(view) => { ${list('common')} caption('A bridge wherever both write about the same thing'); ${between} }`],
    [4.4, `(view, pair) => { ${pick('a:note:Riders/Harbour Bakery')} caption('Every bridge says why it is there'); ${between} }`],
    [4.4, `(view) => { ${list('only-b')} caption('And what only one of them knows, so you know who to ask'); ${between} }`],
    ...['black-hole', 'helix', 'bubbles'].map((id) => [1.3, `(view) => { document.querySelector('#panel-close').click(); delete view.setInsets; view.setInsets({}); ${scene(id)} caption('16 ways to look at it'); }`, id === 'bubbles' ? null : closer(1.1, 0.88)]),
  ];
  const h264 = (name) => (input) => ffmpeg(...input, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', 25, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', at(`docs/social/${name}.mp4`));
  await film({ size: [1200, 675], scale: 1.6, css: TITLES, shots }, h264('wide-1920x1080'));
  await film({ size: [540, 675], scale: 2, css: TITLES, shots }, h264('tall-1080x1350'));
  await preview();
}

/** The picture GitHub shows when the repository is shared. */
const preview = () => browse({ viewport: { width: 1280, height: 640 } }, 'milky-way', async (page) => {
  await page.evaluate(() => {
    const { view } = window.sharedBrain, { camera } = view;
    view.paint = () => Object.getPrototypeOf(view).paint.call(view, { titles: false });
    camera.distance = camera.goalDistance = camera.home * 0.86;
    camera.shift = [0, 70]; camera.goalShift = [0, 70];
    document.body.insertAdjacentHTML('beforeend', '<div class="card"><h1>Shared Brain 3D</h1><p>The notes of two colleagues in one 3D map,<br>with bridges where they know the same things.</p></div>');
  });
  await settle(page, 3);
  await page.screenshot({ path: at('docs/social/preview-1280x640.png') });
}, `${BARE} .card { position: fixed; inset: 0; padding: 44px 60px; background: linear-gradient(180deg, rgba(3, 3, 4, .9) 12%, rgba(3, 3, 4, 0) 46%); text-shadow: 0 0 10px #030304, 0 0 30px #030304; } .card h1 { max-width: none; font-size: 56px; } .card p { margin-top: 12px; font-size: 26px; line-height: 1.3; color: #d8d6d1; }`);

async function readme() {
  const css = TITLES.replace('font-size: 30px', 'font-size: 24px');
  await film({ size: [960, 540], scale: 1, css, shots: [
    [2.4, `() => { ${scene('milky-way')} caption('The notes of two colleagues in one map'); }`, closer(1.15, 0.84)],
    [2.4, `() => { ${list('common')} caption('Bridges: what both know'); }`],
    [2.8, `(view, pair) => { ${pick('a:note:Riders/Harbour Bakery')} caption('Every bridge says why'); }`],
    [2.8, `() => { ${list('only-b')} caption('Only Elias: who to ask'); }`],
  ] }, (input) => ffmpeg(...input, '-vf', 'fps=12', '-c:v', 'libwebp_anim', '-q:v', 58, '-compression_level', 6, '-loop', 0, at('docs/demo.webp')));
}

const job = { stills, bridges, social, preview, readme }[process.argv[2]];
if (job) await job(); else console.error('Usage: node tools/capture.mjs stills | bridges | readme | social | preview');
server.close();
