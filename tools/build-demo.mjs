// Writes web/data/brains.json from the two folders in demo/: node tools/build-demo.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { importVault, toMap } from '../lib/index.mjs';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
export async function demo() {
  const [nora, elias] = await Promise.all(['Nora', 'Elias'].map(async (name) => (await importVault(at('demo/' + name))).graph));
  return { ...toMap(nora, elias), demo: true };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(at('web/data'), { recursive: true });
  await writeFile(at('web/data/brains.json'), JSON.stringify(await demo(), null, 1) + '\n');
}
