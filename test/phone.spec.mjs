import { test, expect } from '@playwright/test';
import { ALL } from '../web/js/scenes/index.js';
import { lit, open, pointOf } from './helpers.mjs';

test('phone: nothing overflows and controls are big enough to tap', async ({ page }) => {
  const problems = await open(page);
  // Compared with the size of the phone, not with innerWidth: a page that is too wide makes innerWidth grow with it.
  const { width } = page.viewportSize();
  const check = async (where) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const b of await page.locator(where).locator('button:visible, input:not([type=checkbox]):visible').all()) {
      const box = await b.boundingBox(), name = await b.evaluate((e) => e.textContent.trim() || e.ariaLabel || e.id);
      expect(box.height, name).toBeGreaterThanOrEqual(40);
      if (await b.evaluate((e) => !!e.closest('nav'))) continue; // the scene bar scrolls sideways on purpose
      expect(box.x, name).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, name).toBeLessThanOrEqual(width);
    }
  };
  await check('body');
  await page.getByRole('button', { name: 'Use your notes' }).tap();
  await check('#compare');
  expect(problems).toEqual([]);
});

test('phone: in all 16 views one person is above the other, with bridges and both names on screen', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  for (const scene of ALL) {
    await page.getByRole('button', { name: scene.name, exact: true }).tap();
    await expect(page.locator('#scene-name')).toHaveText(scene.name);
    await page.waitForFunction(() => { const { camera } = window.sharedBrain.view; return Math.abs(camera.distance / camera.goalDistance - 1) < 0.02; });
    expect((await lit(page)).share, scene.id).toBeGreaterThan(0.0015); // the columns have thin lines and no dust
    const seen = await page.evaluate(() => {
      const { view, pair } = window.sharedBrain, { width, height } = view.camera, on = (p) => p.x > 0 && p.x < width && p.y > 0 && p.y < height;
      return {
        middle: pair.graphs.map((g) => g.nodes.reduce((s, n) => s + n.screen.y, 0) / g.nodes.length / height), off: pair.nodes.filter((n) => n.kind !== 'missing' && !on(n.screen)).length,
        drawn: pair.bridges.filter((b) => b.curve).length, roots: [...view.overlay.labelled.keys()].filter((n) => n.kind === 'root').length,
      };
    });
    expect(seen.middle[0], scene.id).toBeLessThan(0.45);
    expect(seen.middle[1], scene.id).toBeGreaterThan(0.5);
    expect(seen, scene.id).toMatchObject({ off: 0, drawn: 38, roots: 2 });
  }
  expect(problems).toEqual([]);
});

test('phone: open a list, tap a note, read the sheet, close', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  await page.getByRole('button', { name: 'In common' }).tap();
  await expect(page.locator('#panel-title')).toHaveText('In common');
  const box = await page.locator('#panel').boundingBox(), { width, height } = page.viewportSize();
  expect(box.width).toBe(width);
  expect(box.y).toBeGreaterThan(height * 0.45); // the map stays visible above
  await page.locator('#panel li button').first().tap();
  await expect(page.locator('#panel-body')).toContainText("Also in Elias's notes");
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#panel')).toBeHidden();
  const p = await pointOf(page, 'b:folder:Delivery');
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator('#panel-title')).toHaveText('Delivery');
  expect(problems).toEqual([]);
});

test('phone: the legend switches similar bridges off', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Legend' }).tap();
  await page.locator('[data-bridge=similar]').tap();
  await expect(page.locator('#lists button').first()).toHaveText('28In common');
});

test('phone: search', async ({ page }) => {
  const problems = await open(page);
  await page.locator('#search').tap();
  await page.keyboard.type('bakery');
  await page.getByRole('option').first().tap();
  await expect(page.locator('#panel-title')).toHaveText('Harbour Bakery');
  expect(problems).toEqual([]);
});

test('phone: dragging turns the scene, pinching zooms', async ({ page }) => {
  await open(page, 'saturn');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const camera = () => page.evaluate(() => { const c = window.sharedBrain.view.camera; return { yaw: c.yaw, goal: c.goalDistance }; });
  const a = await camera();
  await touch('touchStart', [120, 400]); await touch('touchMove', [220, 400]); await touch('touchEnd');
  const b = await camera();
  expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.3);
  await touch('touchStart', [180, 400], [220, 400]); await touch('touchMove', [100, 400], [300, 400]); await touch('touchEnd');
  expect((await camera()).goal).toBeLessThan(b.goal * 0.5);
});

test('phone: where only single files can be chosen, a message says so', async ({ page }) => {
  // Older phones: the property exists, setting it does nothing.
  await page.addInitScript(() => {
    delete window.showDirectoryPicker;
    Object.defineProperty(HTMLInputElement.prototype, 'webkitdirectory', { get: () => false, set() {} });
  });
  await open(page);
  await page.getByRole('button', { name: 'Use your notes' }).tap();
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose a folder' }).first().tap()]);
  await dialog.setFiles({ name: 'one.md', mimeType: 'text/markdown', buffer: Buffer.from('# One') });
  await expect(page.locator('#compare .problem')).toContainText('This browser cannot open a folder.');
});
