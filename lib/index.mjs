// What `import ... from 'shared-brain-3d'` gives you. Documented in docs/FORMAT.md.
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { compare as compareGraphs } from '../web/js/compare.js';
import { buildGraph } from '../web/js/graph.js';
import { importVault } from './import.mjs';

export { importVault };
export { toShareFile, describe } from '../web/js/share.js';

/** One person's notes, from a folder of Markdown or from a .json file. Returns a graph. */
export async function readNotes(path, options = {}) {
  let graph;
  if (extname(path).toLowerCase() === '.json') {
    const text = await readFile(path, 'utf8').catch(() => { throw new Error(`No such file: ${path}`); });
    try { graph = JSON.parse(text); } catch { throw new Error(`Not a JSON file: ${path}`); }
    if (graph && Array.isArray(graph.brains)) throw new Error(`${path} holds two people already. Show it on its own, without a second path.`);
    if (options.name) graph = { ...graph, name: options.name };
  } else ({ graph } = await importVault(path, options));
  try { buildGraph(graph); } catch (e) { throw new Error(`${path}: ${e.message}`); }
  return graph;
}

/** The file the page reads, `data/brains.json`. */
export const toMap = (one, two) => ({ version: 1, brains: [one, two] });

/** The bridges between two graphs, and the ids of the notes only one of them has. */
export function compare(one, two) {
  for (const graph of [one, two]) buildGraph(graph); // refuses a broken graph with a reason
  return compareGraphs(one, two);
}
