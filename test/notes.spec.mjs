// "Use your notes", the share file and "Save image".
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { answerWith, at, open } from './helpers.mjs';

let dir;
test.beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'notes-')); });
test.afterAll(() => rm(dir, { recursive: true, force: true }));

const command = (...args) => execFileSync('node', [at('bin/shared-brain-3d.mjs'), ...args], { cwd: dir, env: { ...process.env, INIT_CWD: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
const unique = (name) => join(dir, `${process.pid}-${Math.random()}-${name}`);
const box = (page, who) => page.locator(`.person[data-who="${who}"]`);
const start = (page) => page.getByRole('button', { name: 'Use your notes' }).click();
async function chooseFile(page, from, file) {
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), from.getByRole('button', { name: 'Choose a file' }).click()]);
  await dialog.setFiles(file);
}
/** Chooses the two demo folders as if they were the reader's own, and shows them. */
async function openBoth(page) {
  await start(page);
  for (const [who, name] of ['Nora', 'Elias'].entries()) {
    await answerWith(page, at('demo/' + name));
    await box(page, who).getByRole('button', { name: 'Choose a folder' }).click();
    await expect(box(page, who)).toContainText(`${[82, 81][who]} notes in 5 folders`);
  }
  await page.getByRole('button', { name: 'Show the map' }).click();
  await expect(page.locator('#compare')).toBeHidden();
}

test('two folders opened in the page give the same map as the command, and nothing leaves the page', async ({ page }) => {
  const problems = await open(page, 'atom/' + encodeURIComponent('a:note:Product/Heron')), requests = [];
  page.on('request', (r) => { if (!r.url().endsWith('/icon.svg')) requests.push(r.url()); }); // the tab icon, again
  await openBoth(page);
  const out = unique('map.json');
  command(at('demo/Nora'), at('demo/Elias'), '--out', out);
  expect(await page.evaluate(() => window.sharedBrain.data)).toEqual(JSON.parse(await readFile(out, 'utf8')));
  await expect(page.locator('#people')).toHaveText('Nora + Elias');
  await expect(page.locator('#scene-name')).toHaveText('Atom');
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#notice')).toContainText('These notes are in this page only.');
  // Nothing of the notes in the address or in the title, which browsers keep and sync.
  await page.fill('#search', 'fit stu');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel-title')).toHaveText('Fit study');
  await expect(page).toHaveURL(/#atom$/);
  await expect(page).toHaveTitle('Your notes · Shared Brain 3D');
  expect(requests).toEqual([]);
  expect(problems).toEqual([]);
});

test('my folder and the share file of a colleague, with names of my choice', async ({ page }) => {
  const problems = await open(page), file = unique('elias.share.json');
  command('--share', at('demo/Elias'), '--yes', '--out', file);
  await start(page);
  await expect(page.getByRole('button', { name: 'Show the map' })).toBeDisabled();
  await answerWith(page, at('demo/Nora'));
  await box(page, 0).getByRole('button', { name: 'Choose a folder' }).click();
  await expect(box(page, 0).locator('input')).toHaveValue('Nora');
  await expect(page.getByRole('button', { name: 'Show the map' })).toBeDisabled();
  await chooseFile(page, box(page, 1), file);
  await box(page, 1).locator('input').fill('My colleague');
  await page.getByRole('button', { name: 'Show the map' }).click();
  await expect(page.locator('#lists button')).toHaveText(['38In common', '56Only Nora', '55Only My colleague']);
  await page.fill('#search', 'shift plan');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel-body')).toContainText('Only titles were shared. Ask My colleague for the text.');
  expect(problems).toEqual([]);
});

test('browsers without folder handles use the upload field, with the same result', async ({ page }) => {
  await page.addInitScript(() => { delete window.showDirectoryPicker; });
  const problems = await open(page);
  await start(page);
  for (const [who, name] of ['Nora', 'Elias'].entries()) {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), box(page, who).getByRole('button', { name: 'Choose a folder' }).click()]);
    await dialog.setFiles(at('demo/' + name));
    await expect(box(page, who)).toContainText('notes in 5 folders');
  }
  await page.getByRole('button', { name: 'Show the map' }).click();
  await expect(page.locator('#lists button')).toHaveText(['38In common', '56Only Nora', '55Only Elias']);
  expect(problems).toEqual([]);
});

test('changing your mind, a wrong file or an empty folder leave everything as it was', async ({ page }) => {
  const problems = await open(page), problem = page.locator('#compare .problem');
  await start(page);
  await page.evaluate(() => { window.showDirectoryPicker = async () => { throw new DOMException('The user aborted a request.', 'AbortError'); }; });
  const folder = box(page, 0).getByRole('button', { name: 'Choose a folder' });
  await folder.click();
  await expect(folder).toBeEnabled();
  await expect(problem).toBeEmpty();
  const empty = unique('empty');
  await mkdir(empty);
  await writeFile(join(empty, 'x.txt'), 'x');
  await answerWith(page, empty);
  await folder.click();
  await expect(problem).toContainText('No Markdown notes');
  for (const [name, text, says] of [['a.json', '{', 'is not a JSON file'], ['b.json', '{"brains":[]}', 'two people already'], ['c.json', '{"notes":[]}', 'Invalid graph file']]) {
    const file = unique(name);
    await writeFile(file, text);
    await chooseFile(page, box(page, 0), file);
    await expect(problem).toContainText(says);
    await expect(box(page, 0)).toContainText('Nothing chosen yet');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#compare')).toBeHidden();
  await expect(page.locator('#people')).toHaveText('Nora + Elias');
  expect(problems).toEqual([]);
});

test('without any way to choose a folder, a message says so', async ({ page }) => {
  await page.addInitScript(() => { delete window.showDirectoryPicker; delete HTMLInputElement.prototype.webkitdirectory; });
  await open(page);
  await start(page);
  await box(page, 0).getByRole('button', { name: 'Choose a folder' }).click();
  await expect(page.locator('#compare .problem')).toContainText('This browser cannot open a folder.');
});

test('share file: shows everything it will contain, lets you leave folders out, holds no text', async ({ page }) => {
  const problems = await open(page);
  await start(page);
  await page.getByRole('button', { name: 'Create a share file' }).click();
  await expect(page.locator('#share-content')).toBeHidden();
  await answerWith(page, at('demo/Nora'));
  await page.getByRole('button', { name: 'Choose your folder' }).click();
  const count = page.locator('#share-count'), preview = page.locator('#share-preview');
  await expect(count).toContainText('The file will contain 82 titles');
  await expect(preview).toContainText('Decision log');
  await page.getByLabel('Decisions', { exact: false }).uncheck();
  await expect(count).toContainText('The file will contain 72 titles');
  await expect(count).toContainText('10 notes left out.');
  await expect(preview).not.toContainText('Decision');
  await page.locator('#share-name').fill('Nòra P');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save share file' }).click()]);
  expect(download.suggestedFilename()).toBe('nora-p.share.json');
  const text = await readFile(await download.path(), 'utf8'), file = JSON.parse(text);
  expect(file.name).toBe('Nòra P');
  expect(file.notes).toHaveLength(72);
  expect(Object.keys(file).sort()).toEqual(['home', 'links', 'name', 'notes', 'version']);
  expect([...new Set(file.notes.flatMap(Object.keys))].sort()).toEqual(['aliases', 'folder', 'id', 'tags', 'title']);
  expect(text).not.toMatch(/Decision|\.md|:\/\//);
  // What the page showed is what the file holds.
  const shown = await preview.innerText();
  for (const { title } of file.notes) expect(shown).toContain(title);
  await expect(page.locator('#share')).toBeHidden();
  expect(problems).toEqual([]);
});

/** Clicks "Save image"; returns the file and every text drawn into it. */
async function save(page) {
  const [download, texts] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => {
    const { prototype } = CanvasRenderingContext2D, original = prototype.fillText, drawn = [];
    prototype.fillText = function (text, ...rest) { drawn.push(text); return original.call(this, text, ...rest); };
    const { view } = window.sharedBrain, paint = view.paint.bind(view);
    let calls = 0, inPicture = null;
    view.paint = (o) => { if (calls++) inPicture ||= drawn.slice(); return paint(o); }; // the second painting is the screen again
    document.querySelector('#save-image').click();
    delete view.paint;
    prototype.fillText = original;
    return inPicture;
  })]);
  const png = await readFile(await download.path());
  return { name: download.suggestedFilename(), texts, size: [png.readUInt32BE(16), png.readUInt32BE(20)], bytes: png.length };
}

test('saves the map as a picture: with titles for the demo, without for your own notes', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  const demo = await save(page);
  expect(demo.name).toBe('shared-brain-3d-milky-way.png');
  expect(demo.size).toEqual([2560, 1600]);
  expect(demo.bytes).toBeGreaterThan(300_000); // an empty picture of this size has a few thousand
  expect(demo.texts).toEqual(expect.arrayContaining(['Nora', 'Elias', 'Heron', 'Shared Brain 3D']));
  await openBoth(page);
  await expect(page.locator('#titles')).not.toBeChecked();
  expect((await save(page)).texts).toEqual(['Shared Brain 3D']);
  expect(problems).toEqual([]);
});
