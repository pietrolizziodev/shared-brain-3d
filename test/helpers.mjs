import { readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

export const at = (path) => fileURLToPath(new URL('../' + path, import.meta.url));

/** Opens the app and collects everything that goes wrong in the console. */
export async function open(page, hash = '', query = '', base = 'http://127.0.0.1:4199/') {
  const problems = [];
  page.on('console', (m) => {
    // The GPU driver complains about the test's own screenshots, not about the page.
    if (['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels|software WebGL/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('blob:' + new URL(base).origin)) problems.push('request to ' + r.url()); });
  await page.goto(base + query + (hash && '#' + hash));
  await page.waitForFunction(() => window.sharedBrain && window.sharedBrain.view.frames > 1);
  return problems;
}

/** Brightness of the particle canvas: share of sampled pixels that are not background. */
export const lit = (page) => page.evaluate(() => new Promise((resolve) => {
  const { view } = window.sharedBrain;
  view.wake();
  requestAnimationFrame(() => {
    const { gl, canvas } = view.renderer, px = new Uint8Array(canvas.width * canvas.height * 4);
    view.renderer.draw({ time: view.time, camera: view.camera, ratio: view.ratio, scene: view.scene, people: [], active: null });
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 40) n++;
    resolve({ share: n / (px.length / 4), error: gl.getError() });
  });
}));

/** A point on screen where clicking hits exactly this node, named like "a:note:Product/Heron". */
export async function pointOf(page, key) {
  const point = await page.evaluate(async (key) => {
    const { view, pair } = window.sharedBrain;
    view.setPaused(true);
    await new Promise((r) => { const t = setInterval(() => { if (!view.running) { clearInterval(t); r(); } }, 50); });
    const n = pair.byKey.get(key), box = view.stage.getBoundingClientRect();
    return { x: n.screen.x + box.left, y: n.screen.y + box.top, hit: view.overlay.pick(pair.nodes, n.screen.x, n.screen.y, 12) === n };
  }, key);
  expect(point.hit, `${key} is covered by another node`).toBe(true);
  return point;
}

/**
 * Hosts the web folder the way GitHub Pages does: under a sub-path, without any security
 * header. `extra` adds files of the site around it, by address.
 */
export async function hostStatic(extra = {}) {
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
  const missing = [], server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname, inside = path.startsWith('/shared-brain-3d/') && path.slice(17).replace(/^$/, 'index.html');
    const body = extra[path] ?? (inside && await readFile(at('web/' + inside)).catch(() => null));
    if (!body) missing.push(path);
    res.writeHead(body ? 200 : 404, { 'content-type': body ? types[(inside || path).split('.').pop()] : 'text/plain' }).end(body || 'Not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, url: origin + '/shared-brain-3d/', missing, close: () => server.close() };
}

/**
 * Makes the folder dialog answer with a copy of `dir`. Nobody can click a system
 * dialog in a test, so the copy sits in the browser's private storage: the page
 * gets a real folder handle and reads real files.
 */
export async function answerWith(page, dir) {
  const files = [];
  for (const name of (await readdir(dir, { recursive: true })).sort()) if ((await stat(join(dir, name))).isFile()) files.push([name.split(/[\\/]/), await readFile(join(dir, name), 'utf8')]);
  await page.evaluate(async ([name, files]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    await Promise.all(files.map(async ([path, text]) => {
      let folder = root;
      for (const part of path.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create: true });
      const out = await (await folder.getFileHandle(path.at(-1), { create: true })).createWritable();
      await out.write(text);
      await out.close();
    }));
    window.showDirectoryPicker = async () => root;
  }, [dir.split(/[\\/]/).filter(Boolean).pop(), files]);
}

/** A person with this many notes, called "Subject 1", "Subject 2"... in five folders. */
export const many = (name, count, title = 'Subject') => ({
  name, notes: Array.from({ length: count }, (_, i) => ({ id: String(i), title: `${title} ${i + 1}`, folder: 'F' + (i % 5), tags: [`${title} tag ${i % 40}`] })),
  links: Array.from({ length: count - 1 }, (_, i) => ({ from: String(i), to: String((i * 7 + 1) % count) })),
});
/** Makes the page start with these two people instead of the demo. */
export const startWith = (page, ...brains) => page.route('**/data/brains.json', (r) => r.fulfill({ json: { version: 1, brains } }));
