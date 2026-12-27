import { test, expect } from '@playwright/test';
import { ALL } from '../web/js/scenes/index.js';
import { lit, many, open, pointOf, startWith } from './helpers.mjs';

const N = 'a:note:', E = 'b:note:', address = (scene, key) => scene + '/' + encodeURIComponent(key);
const title = (page) => page.locator('#panel-title'), section = (page, name) => page.locator('#panel section').filter({ has: page.locator('h3', { hasText: name }) });
const list = (page, name) => page.locator('#lists button', { hasText: name });

for (const scene of ALL) {
  test(`${scene.id}: opens without errors, one person on each side, bridges between them, titles and names readable`, async ({ page }) => {
    const problems = await open(page, scene.id === 'galaxy' ? 'atom' : 'galaxy');
    await page.getByRole('button', { name: scene.name, exact: true }).click();
    await expect(page.locator('#scene-name')).toHaveText(scene.name);
    await expect(page).toHaveURL(new RegExp('#' + scene.id + '$'));
    const { share, error } = await lit(page);
    expect(share).toBeGreaterThan(0.004);
    expect(error).toBe(0);
    await expect.poll(() => page.evaluate(() => { const { view } = window.sharedBrain; return Math.abs(view.camera.distance / view.camera.goalDistance - 1); })).toBeLessThan(0.02);
    const seen = await page.evaluate(() => {
      const { view, pair } = window.sharedBrain, { width, height } = view.camera, on = (p) => p.x > 0 && p.x < width && p.y > 0 && p.y < height;
      const middle = pair.graphs.map((g) => g.nodes.reduce((s, n) => s + n.screen.x, 0) / g.nodes.length);
      const boxes = [...view.overlay.labelled].map(([n, box]) => ({ kind: n.kind, brain: n.brain, box }));
      const crossing = boxes.filter((a, i) => boxes.slice(i + 1).some((b) => a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3])).length;
      return { middle, width, off: pair.nodes.filter((n) => n.kind !== 'missing' && !on(n.screen)).length, drawn: pair.bridges.filter((b) => b.curve && [0, 1].every((t) => { const [x, y] = b.curve(t); return on({ x, y }); })).length, roots: boxes.filter((b) => b.kind === 'root').map((b) => b.brain).sort(), labels: boxes.length, crossing };
    });
    expect(seen.middle[0]).toBeLessThan(seen.width * 0.45);
    expect(seen.middle[1]).toBeGreaterThan(seen.width * 0.55);
    expect(seen.drawn).toBe(38);
    expect(seen.off).toBe(0);
    expect(seen.roots).toEqual([0, 1]);
    expect(seen.labels).toBeGreaterThan(12);
    if (scene.id !== 'bus') expect(seen.crossing, 'titles on top of each other').toBe(0); // slanted there: their boxes cross, the letters do not
    expect(problems).toEqual([]);
  });
}

test('opens on two galaxies with the names, the counts and the three lists', async ({ page }) => {
  await open(page);
  await expect(page.locator('#scene-name')).toHaveText('Milky Way');
  await expect(page.locator('#people')).toHaveText('Nora + Elias');
  await expect(page.locator('#lists button')).toHaveText(['38In common', '56Only Nora', '55Only Elias']);
  await expect(page).toHaveTitle('Nora and Elias · Shared Brain 3D');
});

test('discs drawn on the CPU sit on the halos drawn by the shader, for both people', async ({ page }) => {
  // Same motion, two implementations (view.js and the vertex shader): compare them on screen.
  await open(page, 'saturn');
  for (const [id, who] of [['black-hole', 0], ['saturn', 1], ['supernova', 0], ['helix', 1], ['columns', 1]]) {
    const off = await page.evaluate(async ([id, who]) => {
      const { view, pair } = window.sharedBrain;
      const { ALL } = await import('/js/scenes/index.js');
      const { STRIDE } = await import('/js/builder.js');
      view.setScene(ALL.find((s) => s.id === id));
      view.time = 37;
      view.setPaused(true);
      await new Promise((r) => { const t = setInterval(() => { if (!view.running) { clearInterval(t); r(); } }, 50); });
      const n = pair.graphs[who].byId.get(who ? 'note:Delivery/HB pilot' : 'note:Research/Fit study'), s = n.slot, r = view.renderer, { gl, canvas } = r;
      const one = new Float32Array(STRIDE), none = new Float32Array(STRIDE);
      one.set([...s.p, ...s.c, s.tx, s.tz, 1, 1, 1, 1, 30, s.w, s.ph, s.pu, s.pf].map((v) => v || 0));
      const sky = r.skyData, scenes = r.sceneData;
      r.setSky(none); r.setScenes(who ? [none, one] : [one, none]);
      r.draw({ time: view.time, camera: view.camera, ratio: view.ratio, scene: view.scene, people: [], active: null });
      const px = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0, x = 0, y = 0;
      for (let i = 0; i < px.length; i += 4) { const v = Math.max(0, px[i] - 20); sum += v; x += v * ((i / 4) % canvas.width); y += v * Math.floor(i / 4 / canvas.width); }
      r.setSky(sky); r.setScenes(scenes);
      return sum ? Math.hypot((x / sum + 0.5) / view.ratio - n.screen.x, (canvas.height - y / sum - 0.5) / view.ratio - n.screen.y) : Infinity;
    }, [id, who]);
    expect(off, id).toBeLessThan(1.5);
  }
});

test('the two stay side by side while the scene turns', async ({ page }) => {
  await open(page, 'milky-way');
  const apart = () => page.evaluate(() => { const [a, b] = window.sharedBrain.pair.graphs.map((g) => g.root.screen); return [b.x - a.x, Math.abs(b.y - a.y)]; });
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(500, 700); await page.mouse.down(); await page.mouse.move(820, 690, { steps: 5 }); await page.mouse.up();
    const [x, y] = await apart();
    expect(x).toBeGreaterThan(300);
    expect(y).toBeLessThan(40);
  }
});

/* lists and bridges */
test('In common: every bridge with its reason, and a click leads to the note', async ({ page }) => {
  const problems = await open(page);
  await list(page, 'In common').click();
  await expect(title(page)).toHaveText('In common');
  await expect(section(page, 'Same title or name').locator('li')).toHaveCount(15);
  await expect(section(page, 'Same tag').locator('li')).toHaveCount(13);
  await expect(section(page, 'Similar titles').locator('li')).toHaveCount(10);
  await expect(page).toHaveURL(/#milky-way\/common$/);
  await section(page, 'Same title or name').getByRole('button', { name: /Harbour Bakery/ }).click();
  await expect(title(page)).toHaveText('Harbour Bakery');
  const also = section(page, "Also in Elias's notes");
  await expect(also).toContainText('HB pilot');
  await expect(also).toContainText('Same name: “Harbour Bakery” is an alias.');
  await also.getByRole('button', { name: /HB pilot/ }).click();
  await expect(page.locator('#panel')).toContainText('Elias · Delivery/HB pilot.md');
  await page.getByRole('button', { name: '‹ In common' }).click();
  await expect(title(page)).toHaveText('In common');
  expect(problems).toEqual([]);
});

test('Only Nora, Only Elias: who to ask', async ({ page }) => {
  await open(page);
  for (const [name, peer, count, note, key] of [['Nora', 'Elias', 56, 'Fit study', N + 'Research/Fit study'], ['Elias', 'Nora', 55, 'Shift plan', E + 'Planning/Shift plan']]) {
    await list(page, 'Only ' + name).click();
    await expect(page.locator('#panel-path')).toHaveText(count + ' notes');
    await expect(page.locator('#panel-body')).toContainText(`${peer} has no note with these titles, or with similar ones. ${name} is the person to ask.`);
    await expect(page.locator('#panel li')).toHaveCount(count);
    await page.locator('#panel').getByRole('button', { name: note, exact: true }).click();
    await expect(page.locator('#panel-body')).toContainText(`Only ${name} has this. Ask ${name}.`);
    expect(await page.evaluate(() => window.sharedBrain.view.selected.key)).toBe(key);
  }
});

test('similar bridges say they are only similar, and one button switches them off', async ({ page }) => {
  await open(page, address('milky-way', N + 'Product/Small box'));
  await expect(section(page, "Also in Elias's notes")).toContainText('Similar titles: 2 of 3 important words are the same (small, box).');
  await page.keyboard.press('Escape');
  await page.locator('[data-bridge=similar]').click();
  await expect(page.locator('#lists button')).toHaveText(['28In common', '66Only Nora', '65Only Elias']);
  await list(page, 'In common').click();
  await expect(section(page, 'Similar titles')).toHaveCount(0);
  expect(await page.evaluate(() => window.sharedBrain.pair.bridges.filter((b) => b.visible).every((b) => b.kind === 'same'))).toBe(true);
  await list(page, 'Only Nora').click();
  await expect(page.locator('#panel-body')).toContainText('Elias has no note with these titles. Nora is the person to ask.');
  await page.locator('#panel').getByRole('button', { name: 'Small box', exact: true }).click();
  await expect(page.locator('#panel-body')).toContainText('Only Nora has this.');
  await list(page, 'In common').click();
  await page.getByRole('button', { name: 'Show 10 similar titles' }).click();
  await expect(page.locator('#lists button').first()).toHaveText('38In common');
});

test('pointing at a bridge shows why it exists, clicking opens it', async ({ page }) => {
  await open(page, 'layers');
  const p = await page.evaluate(async () => {
    const { view, pair } = window.sharedBrain;
    view.setPaused(true);
    await new Promise((r) => { const t = setInterval(() => { if (!view.running) { clearInterval(t); r(); } }, 50); });
    // A place where this bridge, and no note, is the closest thing to the pointer.
    for (const b of pair.bridges.filter((b) => b.kind === 'similar')) for (let t = 0.1; t < 0.9; t += 0.02) {
      const [x, y] = b.curve(t);
      if (!view.overlay.pick(pair.nodes, x, y, 12) && view.overlay.pickBridge(pair.bridges, x, y, 7) === b && document.elementFromPoint(x, y)?.tagName === 'CANVAS') return { x, y, because: b.because, ends: [b.a.label, b.b.label] };
    }
  });
  await page.mouse.move(p.x, p.y);
  await expect.poll(() => page.evaluate(() => window.sharedBrain.view.hoveredBridge?.because)).toBe(p.because);
  await page.mouse.click(p.x, p.y);
  await expect(title(page)).toHaveText(p.ends.join(' · '));
  await expect(page.locator('#panel-body')).toContainText(p.because);
  await expect(page.locator('#panel-body')).toContainText('The notes may be about different things.');
  // Both titles are written on the map, whatever else is around.
  for (const b of await page.evaluate(() => window.sharedBrain.pair.bridges.map((_, i) => i))) {
    const missing = await page.evaluate((i) => {
      const { view, pair } = window.sharedBrain, b = pair.bridges[i];
      view.selectBridge(b);
      view.camera.distance = view.camera.goalDistance;
      view.paint();
      return [b.a, b.b].filter((n) => !view.overlay.labelled.has(n)).map((n) => n.key);
    }, b);
    expect(missing).toEqual([]);
  }
});

test('a tag both use shows the notes of both', async ({ page }) => {
  await open(page, address('atom', 'a:tag:safety'));
  await expect(section(page, 'Notes of Nora').locator('li').first()).toBeVisible();
  await expect(section(page, 'Notes of Elias').locator('li').first()).toBeVisible();
});

/* keyboard, search, address */
test('keyboard only: search a note of either, open the lists, follow a bridge, close', async ({ page }) => {
  const problems = await open(page, 'galaxy');
  await page.keyboard.press('/');
  await page.keyboard.type('FÍT stu');
  await expect(page.getByRole('option')).toHaveText(['Fit studyNora · Research']);
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Fit study');
  await expect(page.locator('#search')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  await page.keyboard.press('/');
  await page.keyboard.type('heron');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Heron');
  expect(await page.evaluate(() => window.sharedBrain.view.selected.brain)).toBe(1);
  await list(page, 'In common').focus();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('In common');
  await page.locator('#panel li button').first().focus();
  await page.keyboard.press('Enter');
  await expect(section(page, "Also in Elias's notes")).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('In common');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  const yaw = () => page.evaluate(() => window.sharedBrain.view.camera.goalDistance), before = await yaw();
  await page.locator('#zoom-in').focus();
  await page.keyboard.press('Enter');
  expect(await yaw()).toBeLessThan(before);
  // Every control can be reached and shows where the focus is.
  const seen = new Set();
  await page.evaluate(() => document.activeElement.blur());
  for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); seen.add(await page.evaluate(() => { const e = document.activeElement; return e.matches(':focus-visible') && (e.id || e.dataset.scene || e.dataset.list || e.dataset.bridge || e.dataset.kind); })); }
  for (const id of ['search', 'use-notes', 'common', 'only-a', 'only-b', 'columns', 'same', 'similar', 'pause', 'center', 'save-image']) expect([...seen]).toContain(id);
  expect(problems).toEqual([]);
});

test('search says so when nothing matches', async ({ page }) => {
  await open(page);
  await page.fill('#search', 'zzzz');
  await expect(page.locator('#results')).toHaveText('Nothing with this name');
});

test('clicking a node shows its preview and linked notes, and those lead on', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  const p = await pointOf(page, 'a:folder:Product');
  await page.mouse.click(p.x, p.y);
  await expect(title(page)).toHaveText('Product');
  await page.locator('#panel').getByRole('button', { name: 'Heron', exact: true }).click();
  await expect(page.locator('#panel-path')).toHaveText('Nora · Product/Heron.md');
  await expect(section(page, 'Links to')).toContainText('Rain canopy');
  await expect(section(page, 'Linked from')).toContainText('City parking');
  await expect(section(page, 'not written yet')).toContainText('Heron Light');
  expect(problems).toEqual([]);
});

test('the address restores scene, note and list', async ({ page }) => {
  await open(page, address('atom', E + 'Workshop/Heron'));
  await expect(page.locator('#scene-name')).toHaveText('Atom');
  await expect(page.locator('#panel-path')).toHaveText('Elias · Workshop/Heron.md');
  await page.goto('/#bus/only-b');
  await expect(title(page)).toHaveText('Only Elias');
});

test('hiding a kind removes it from the map, from search, and its bridges with it', async ({ page }) => {
  await open(page);
  await page.locator('[data-kind=tag]').click();
  expect(await page.evaluate(() => window.sharedBrain.pair.nodes.filter((n) => n.kind === 'tag' && n.visible).length)).toBe(0);
  await page.fill('#search', '#battery');
  await expect(page.locator('#results')).toHaveText('Nothing with this name');
});

/* at rest */
test('comes to rest without input, then wakes up', async ({ page }) => {
  await open(page, 'milky-way');
  await page.waitForFunction(() => !window.sharedBrain.view.running, null, { timeout: 40_000 });
  const frames = () => page.evaluate(() => window.sharedBrain.view.frames);
  const before = await frames();
  await page.waitForTimeout(1500);
  expect(await frames()).toBe(before);
  await page.mouse.move(400, 400);
  await expect.poll(frames).toBeGreaterThan(before + 5);
});

test('with reduced motion nothing moves on its own', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'galaxy');
  await page.waitForFunction(() => !window.sharedBrain.view.running, null, { timeout: 5000 });
  expect(await page.evaluate(() => window.sharedBrain.view.time)).toBe(0);
});

/* unusual data */
test('one note against 500: both on screen, the one stays easy to find', async ({ page }) => {
  await startWith(page, { name: 'Uma', notes: [{ id: '1', title: 'subject 77' }] }, many('Otto', 500));
  const problems = await open(page);
  await expect(page.locator('#lists button')).toHaveText(['1In common', '0Only Uma', '499Only Otto']);
  for (const scene of ALL) {
    await page.getByRole('button', { name: scene.name, exact: true }).click();
    await page.waitForFunction(() => { const { camera } = window.sharedBrain.view; return Math.abs(camera.distance / camera.goalDistance - 1) < 0.02; });
    const { radius, screen, width, height } = await page.evaluate(() => { const { view: { camera }, pair } = window.sharedBrain, n = pair.byKey.get('a:note:1'); return { radius: n.screen.r, screen: [n.screen.x, n.screen.y], width: camera.width, height: camera.height }; });
    expect(radius, scene.id).toBeGreaterThan(1);
    expect(screen[0] > 0 && screen[0] < width && screen[1] > 0 && screen[1] < height, scene.id).toBe(true);
  }
  await list(page, 'Only Uma').click();
  await expect(page.locator('#panel-body')).toHaveText('Every note of Uma has a counterpart.');
  await list(page, 'In common').click();
  await expect(page.locator('#panel li')).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('zero bridges: the page says so and still works', async ({ page }) => {
  await startWith(page, many('Uma', 30, 'Moss'), many('Otto', 40, 'Tide'));
  const problems = await open(page);
  await expect(page.locator('#lists button')).toHaveText(['0In common', '30Only Uma', '40Only Otto']);
  await expect(page.locator('[data-bridge]')).toHaveCount(0);
  await list(page, 'In common').click();
  await expect(page.locator('#panel-body')).toHaveText('No title and no tag of Uma is also in the notes of Otto. They may still know the same things under other names.');
  for (const name of ['Galaxy', 'Columns']) await page.getByRole('button', { name, exact: true }).click();
  expect(problems).toEqual([]);
});

test('text inside notes is never treated as HTML', async ({ page }) => {
  const bad = '<img src=x onerror="window.hacked=1">';
  const person = { name: bad, notes: [{ id: 'a', title: bad, folder: bad, tags: [bad], aliases: [bad], excerpt: bad, url: 'javascript:window.hacked=1' }, { id: 'b', title: 'B' }], links: [{ from: 'b', to: 'a' }], missing: [{ title: bad, from: ['a'] }] };
  await startWith(page, person, person);
  await open(page, address('galaxy', 'a:note:a'));
  await expect(title(page)).toHaveText(bad);
  await list(page, 'In common').click();
  await expect(page.locator('#panel li').first()).toContainText(bad);
  await page.fill('#search', 'img');
  await expect(page.getByRole('option').first()).toContainText(bad);
  await expect(page.locator('img, #panel a')).toHaveCount(0);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('a broken file gives a readable message', async ({ page }) => {
  await startWith(page, { notes: [{ title: 'No id' }] }, { notes: [] });
  await page.goto('/');
  await expect(page.locator('#error')).toContainText('note 0 needs an "id"');
});

/* diagrams */
test('a diagram stays flat: dragging moves it, clicking a stop selects it', async ({ page }) => {
  const problems = await open(page, 'bus');
  const camera = () => page.evaluate(() => { const c = window.sharedBrain.view.camera; return { yaw: c.yaw, pitch: c.pitch, x: window.sharedBrain.pair.graphs[0].root.screen.x }; });
  const before = await camera();
  await page.mouse.move(700, 440); await page.mouse.down(); await page.mouse.move(600, 440, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => (await camera()).x).toBeLessThan(before.x - 50);
  expect(await camera()).toMatchObject({ yaw: 0, pitch: 0 });
  await page.getByRole('button', { name: 'Center' }).click();
  const p = await pointOf(page, N + 'Product/Heron');
  await page.mouse.click(p.x, p.y);
  await expect(title(page)).toHaveText('Heron');
  expect(problems).toEqual([]);
});

test('turning the window tall puts one person above the other', async ({ page }) => {
  await open(page, 'columns');
  const apart = () => page.evaluate(() => { const [a, b] = window.sharedBrain.pair.graphs.map((g) => g.root.screen); return Math.round(Math.abs(b.x - a.x)) > Math.round(Math.abs(b.y - a.y)) ? 'side by side' : 'stacked'; });
  expect(await apart()).toBe('side by side');
  await page.setViewportSize({ width: 700, height: 1000 });
  await expect.poll(apart).toBe('stacked');
});
