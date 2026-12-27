// The file you give to a colleague: titles, folders, tags and links. Notes get plain
// numbers for ids, because the ids of the importer are paths. Built from a list of what
// goes in, not by deleting what should not: a new field elsewhere can never slip through.

const text = (v) => (typeof v === 'string' ? v : '');
const texts = (list) => (Array.isArray(list) ? list.filter((v) => typeof v === 'string' && v) : []);

/** `without` lists top folders to leave out; '' stands for the notes outside any folder. */
export function toShareFile(graph, { name = graph.name, without = [] } = {}) {
  const out = new Set(without), notes = graph.notes.filter((n) => !out.has(text(n.folder)));
  const number = new Map(notes.map((n, i) => [n.id, String(i + 1)]));
  return {
    version: 1, name: text(name) || 'Notes', ...(number.has(graph.home) && { home: number.get(graph.home) }),
    notes: notes.map((n) => ({
      id: number.get(n.id), title: text(n.title), ...(text(n.folder) && { folder: n.folder }),
      ...(texts(n.aliases).length && { aliases: texts(n.aliases) }), ...(texts(n.tags).length && { tags: texts(n.tags) }),
    })),
    // Links to a note that was left out, and names of notes not written yet, stay home:
    // both could tell the title of something you chose not to share.
    links: (graph.links || []).filter((l) => number.has(l.from) && number.has(l.to)).map((l) => ({ from: number.get(l.from), to: number.get(l.to) })),
  };
}

/** The same content in words, to look at before saving. */
export function describe(file) {
  const folders = new Map();
  file.notes.forEach((n) => folders.set(n.folder || '', (folders.get(n.folder || '') || 0) + 1));
  return {
    folders: [...folders].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    titles: file.notes.map((n) => n.title), aliases: file.notes.flatMap((n) => n.aliases || []),
    tags: [...new Set(file.notes.flatMap((n) => n.tags || []))].sort(), links: file.links.length,
  };
}
