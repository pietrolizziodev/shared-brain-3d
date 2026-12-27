// Turns a folder of Markdown notes into the graph described in docs/FORMAT.md.
// It sees folders as { name, entries() } and files as { name, text() }, so the
// same code runs behind the command and behind "Use your notes".
import { parseNote } from './markdown.js';

const AT_ONCE = 64; // files read together: one by one, a page would wait for a frame each time
const SKIP = new Set(['node_modules']);
const NOTE = /\.(md|markdown)$/i;
const HOME = /^(?:\d+[ _-]*)?(?:index|home|start(?: here)?|readme|moc)$/i;
// macOS stores "è" as two characters, other systems as one: compare them in one form.
const key = (s) => s.normalize('NFC').toLowerCase();

const lastPart = (path) => path.replace(/\/+$/, '').split('/').pop();
const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const extension = (path) => (/[^/](\.[^./]*)$/.exec(path) || ['', ''])[1];
/** Resolves "." and ".." in a relative path; ".." above the top stays, and so matches no note. */
function resolvePath(path) {
  const out = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && out.length && out.at(-1) !== '..') out.pop(); else out.push(part);
  }
  return out.join('/');
}

async function walk(entries, prefix, exclude, out) {
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = prefix ? prefix + '/' + e.name : e.name;
    if (e.name.startsWith('.') || SKIP.has(e.name) || exclude.has(key(path))) continue;
    if (e.entries) await walk(await e.entries(), path, exclude, out);
    else (NOTE.test(e.name) ? out.notes : out.files).push({ path, entry: e });
  }
  return out;
}

/** `onProgress(done, total)` is called while reading and may return a promise. */
export async function importFolder(root, { name, excerpts = true, exclude = [], onProgress } = {}) {
  const skip = new Set(exclude.map((p) => key(p.replace(/\\/g, '/').replace(/^\.?\/|\/$/g, ''))));
  const top = await root.entries(), obsidian = top.some((e) => e.entries && e.name === '.obsidian');
  const found = await walk(top, '', skip, { notes: [], files: [] });
  if (!found.notes.length) throw new Error(`No Markdown notes (.md) in ${root.name}`);

  const notes = [], byPath = new Map(), byName = new Map(), byAlias = new Map();
  const index = (map, k, n) => map.set(k, (map.get(k) || []).concat(n));
  let texts;
  for (const [i, { path: file }] of found.notes.entries()) {
    if (i % AT_ONCE === 0) {
      if (onProgress) await onProgress(i, found.notes.length);
      texts = await Promise.all(found.notes.slice(i, i + AT_ONCE).map((n) => n.entry.text()));
    }
    const parsed = parseNote(texts[i % AT_ONCE], { excerpt: excerpts ? 320 : 0 });
    const path = file.replace(NOTE, ''), slash = path.indexOf('/');
    const n = {
      ...parsed, file, path, id: byPath.has(key(path)) ? file.normalize('NFC') : path.normalize('NFC'),
      dir: parentOf(path), folder: slash > 0 ? path.slice(0, slash).normalize('NFC') : '',
      title: (parsed.title || lastPart(path)).normalize('NFC'),
    };
    notes.push(n);
    if (!byPath.has(key(path))) byPath.set(key(path), n);
    index(byName, key(lastPart(path)), n);
    parsed.aliases.forEach((a) => index(byAlias, key(a), n));
  }
  const attachments = new Set(found.files.flatMap((f) => [key(f.path), key(lastPart(f.path))]));

  const ambiguous = new Map();
  // Several notes share the name: same folder first, then nearest to the top, then A to Z.
  const choose = (candidates, from, target) => {
    if (candidates.length < 2) return candidates[0];
    const best = candidates.slice().sort((a, b) => (b.dir === from.dir) - (a.dir === from.dir) || a.path.split('/').length - b.path.split('/').length || (a.path < b.path ? -1 : 1))[0];
    ambiguous.set(key(target), { target, chosen: best.path, others: candidates.length - 1 });
    return best;
  };
  function find({ target, wiki }, from) {
    const clean = target.replace(/\\/g, '/').replace(NOTE, '');
    const relative = key(resolvePath(from.dir + '/' + clean));
    if (!wiki) return byPath.get(relative) || byPath.get(key(clean.replace(/^\/+/, '')));
    const t = key(clean.replace(/^\/+/, ''));
    if (/^\.{1,2}\//.test(clean)) return byPath.get(relative);
    if (!t.includes('/')) return choose(byName.get(t) || [], from, target) || choose(byAlias.get(t) || [], from, target);
    return byPath.get(t) || choose((byName.get(lastPart(t)) || []).filter((n) => key(n.path).endsWith('/' + t)), from, target);
  }

  const links = [], seen = new Set(), missing = new Map();
  for (const n of notes) for (const l of n.links) {
    const to = find(l, n);
    if (to) {
      const pair = n.id + '\n' + to.id;
      if (to !== n && !seen.has(pair)) { seen.add(pair); links.push({ from: n.id, to: to.id }); }
      continue;
    }
    // [[photo.png]] is an attachment, not a note somebody forgot to write.
    if (attachments.has(key(l.target)) || attachments.has(key(lastPart(l.target))) || /^\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp[34]|m4a|wav|ogg|webm|mov|canvas|base|csv|xlsx?|docx?|pptx?|zip)$/i.test(extension(l.target))) continue;
    const title = lastPart(l.target.replace(/\\/g, '/').replace(NOTE, '')).normalize('NFC');
    if (!title || title === '..') continue;
    const m = missing.get(key(title)) || { title, from: new Set() };
    m.from.add(n.id);
    missing.set(key(title), m);
  }

  const candidates = notes.filter((n) => !n.dir && HOME.test(lastPart(n.path)));
  const home = candidates.sort((a, b) => a.path.length - b.path.length)[0];
  const graph = {
    version: 1, name: name || root.name, ...(home && { home: home.id }),
    notes: notes.map((n) => ({
      id: n.id, title: n.title, ...(n.folder && { folder: n.folder }), path: n.file.normalize('NFC'),
      ...(n.aliases.length && { aliases: n.aliases.map((a) => a.normalize('NFC')) }), ...(n.tags.length && { tags: n.tags }), ...(n.excerpt && { excerpt: n.excerpt }),
      ...(obsidian && { url: `obsidian://open?vault=${encodeURIComponent(root.name)}&file=${encodeURIComponent(n.path)}` }),
    })),
    links,
    missing: [...missing.values()].map((m) => ({ title: m.title, from: [...m.from] })).sort((a, b) => b.from.length - a.from.length || (a.title < b.title ? -1 : 1)),
  };
  return { graph, ambiguous: [...ambiguous.values()] };
}
