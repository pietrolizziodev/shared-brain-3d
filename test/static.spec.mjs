// The web folder on its own, as any static host serves it: no server code, a sub-path in the address.
import { test, expect } from '@playwright/test';
import { hostStatic, lit, many, open } from './helpers.mjs';

let host;
test.beforeAll(async () => {
  host = await hostStatic({
    '/team.html': '<!doctype html><title>Team page</title><link rel="icon" href="data:,"><h1>Our notes</h1><iframe src="/shared-brain-3d/?data=../team/map.json#galaxy" title="Shared notes" width="900" height="600"></iframe>',
    '/team/map.json': JSON.stringify({ version: 1, brains: [many('Uma', 12), many('Otto', 9)] }),
  });
});
test.afterAll(() => host.close());

test('works from a sub-path', async ({ page }) => {
  const problems = await open(page, 'black-hole', '', host.url);
  expect((await lit(page)).share).toBeGreaterThan(0.004);
  expect(host.missing).toEqual([]);
  expect(problems).toEqual([]);
});

test('works inside an iframe of another page, with a map of its own', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto(host.origin + '/team.html');
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#people')).toHaveText('Uma + Otto');
  await expect(frame.locator('#scene-name')).toHaveText('Galaxy');
  await frame.getByRole('button', { name: 'In common' }).click();
  await expect(frame.locator('#panel-title')).toHaveText('In common');
  await frame.locator('#panel li button').first().click();
  await expect(frame.locator('#panel-body')).toContainText("Also in Otto's notes");
  expect(problems).toEqual([]);
});

test('may not contact other addresses even where no server says so', async ({ page }) => {
  await open(page, '', '', host.url);
  const refused = await page.evaluate(() => new Promise((resolve) => {
    const seen = [];
    document.addEventListener('securitypolicyviolation', (e) => { seen.push(e.effectiveDirective); if (seen.length === 2) resolve(seen.sort()); });
    fetch('https://example.org/').catch(() => {});
    new Image().src = 'https://example.org/x.png';
    setTimeout(() => resolve(seen), 3000);
  }));
  expect(refused).toEqual(['connect-src', 'img-src']);
  // The same goes for the address in ?data=
  await page.goto(host.url + '?data=https://example.org/map.json');
  await expect(page.locator('#error')).toBeVisible();
});
