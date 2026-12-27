// Reads a folder from disk for the importer in web/js/importer.js.
// Reads files, writes nothing and opens no connection.
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { importFolder } from '../web/js/importer.js';

const folder = (path) => ({
  name: basename(path),
  async entries() {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory() || e.isFile()) // symbolic links are not followed
      .map((e) => (e.isDirectory() ? folder(join(path, e.name)) : { name: e.name, text: () => readFile(join(path, e.name), 'utf8') }));
  },
});

export async function importVault(path, options) {
  const root = resolve(path), info = await stat(root).catch(() => null);
  if (!info || !info.isDirectory()) throw new Error(`Not a folder: ${root}`);
  return importFolder(folder(root), options);
}
