// Finds where two people's notes are about the same thing. Fixed rules, no
// guessing by a model: every bridge can say why it exists. Runs in the page and in Node.
//   same     same title or alias, or the same tag; case and accents do not count
//   similar  titles that share most of their important words
import { fold } from './graph.js';

/**
 * How much of the important words two titles must share: shared words divided by all
 * the words of both. Chosen on data, see docs/DESIGN.md and tools/measure-similar.mjs.
 */
export const SIMILAR_FROM = 0.6;

const set = (s) => new Set(s.split(' '));
// Words that say nothing about the subject, in English and Italian.
const SMALL = set('a an the and or but of to in on at by for from with without about as is are be do does did we i our my your their it its this that these those how what why when where who which not no vs via per up out over '
  + 'il lo la i gli le un uno una e ed o di del dello della dei degli delle da dal dalla in nel nella nei nelle con su sul sulla per tra fra che non come cosa chi quando dove al allo alla ai agli alle '
  + 'note notes meeting meetings new draft nota appunti riunione nuovo nuova bozza');
// Titles that everybody has, whatever they work on.
const EVERYBODY = set('index readme home start here inbox todo untitled template misc archive journal diary daily today indice inizio senza titolo diario oggi');

/** One form for a title: lower case, no accents, single spaces. */
const plain = (s) => fold(s).replace(/\s+/g, ' ').trim();
const split = (s) => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
/** "bikes" and "bike", "batteries" and "battery" are one word. English plurals only. */
const single = (w) => (w.length < 4 ? w : w.replace(/ies$/, 'y').replace(/(x|ch|sh|ss)es$/, '$1').replace(/([^s])s$/, '$1'));

/** The words of a title that carry its meaning. */
export const importantWords = (title) => [...new Set(split(title).filter((w) => !SMALL.has(w) && (w.length > 1 || /\p{N}/u.test(w))).map(single))];
/** False for "Index", "Meeting notes" or "2027-03-14": two people can both have one and share nothing. */
const saysSomething = (title) => split(title).some((w) => /\p{L}/u.test(w) && !SMALL.has(w) && !EVERYBODY.has(w));

/** Share of important words two titles have in common, from 0 to 1, and which ones. */
export function similarity(a, b) {
  const shared = a.filter((w) => b.includes(w)), all = a.length + b.length - shared.length;
  // "Roadmap 2026" and "Roadmap 2027" are two things.
  const numbers = (list) => list.filter((w) => /^\p{N}+$/u.test(w)).sort().join();
  if (numbers(a) && numbers(b) && numbers(a) !== numbers(b)) return { score: 0, shared };
  // A single shared word is too little, unless it is all there is.
  if (shared.length < 2 && all > 1) return { score: 0, shared };
  return { score: all ? shared.length / all : 0, shared };
}

/**
 * Compares two graphs in the shape of docs/FORMAT.md. Returns the bridges, sorted, and the
 * ids of the notes without a counterpart on either side.
 */
export function compare(one, two) {
  const [a, b] = [one, two].map(({ notes, home }) => notes.filter((n) => n.id !== home).map((n) => ({
    id: n.id, title: n.title, plain: plain(n.title), words: saysSomething(n.title) ? importantWords(n.title) : [],
    names: [...new Set([n.title, ...(Array.isArray(n.aliases) ? n.aliases : [])].map(String).filter(saysSomething).map(plain))],
  })));
  const bridges = [], met = new Set();
  const add = (bridge) => { bridges.push(bridge); return bridge; };

  // Same title or alias. When several notes share a name each gets one bridge, not one per pair.
  const named = (list) => {
    const map = new Map();
    for (const n of list) for (const name of n.names) map.set(name, (map.get(name) || []).concat(n));
    return map;
  };
  const inB = named(b);
  for (const [name, left] of named(a)) {
    const right = inB.get(name);
    if (!right) continue;
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const x = left[Math.min(i, left.length - 1)], y = right[Math.min(i, right.length - 1)], key = x.id + '\n' + y.id;
      if (met.has(key)) continue;
      met.add(key).add('a ' + x.id).add('b ' + y.id);
      const by = x.plain === name && y.plain === name ? 'title' : 'alias';
      add({ kind: 'same', by, a: x.id, b: y.id, because: by === 'title' ? 'Same title' : `Same name: “${x.plain === name ? x.title : y.plain === name ? y.title : name}” is an alias` });
    }
  }

  // Same tag.
  const tags = ({ notes }) => new Map(notes.flatMap((n) => (Array.isArray(n.tags) ? n.tags : []).map((t) => [plain(t), t])));
  const tagsOfB = tags(two);
  for (const [t, name] of tags(one)) if (tagsOfB.has(t)) add({ kind: 'same', by: 'tag', a: name, b: tagsOfB.get(t), because: 'Same tag' });

  // Similar titles: for each note without a counterpart, the closest one on the other side.
  const using = new Map();
  b.forEach((n) => n.words.forEach((w) => using.set(w, (using.get(w) || []).concat(n))));
  const closest = new Map();
  for (const x of a) for (const y of new Set(x.words.flatMap((w) => using.get(w) || []))) {
    const { score, shared } = similarity(x.words, y.words);
    if (score < SIMILAR_FROM) continue;
    for (const [side, n] of [['a ', x], ['b ', y]]) {
      if (met.has(side + n.id)) continue;
      const best = closest.get(side + n.id);
      if (!best || score > best.score) closest.set(side + n.id, { x, y, score, shared });
    }
  }
  const similar = new Set([...closest.values()].map((c) => c.x.id + '\n' + c.y.id));
  for (const c of closest.values()) {
    if (!similar.delete(c.x.id + '\n' + c.y.id)) continue;
    const all = new Set([...c.x.words, ...c.y.words]).size;
    add({ kind: 'similar', by: 'words', a: c.x.id, b: c.y.id, score: Math.round(c.score * 100) / 100, because: `Similar titles: ${c.shared.length} of ${all} important words are the same (${c.shared.join(', ')})` });
  }

  const order = (br) => (br.kind === 'similar' ? 2 : br.by === 'tag' ? 1 : 0);
  bridges.sort((x, y) => order(x) - order(y) || (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : 1));
  return { bridges, ...only(one, two, bridges) };
}

/** Notes that no bridge of the given list touches. The home notes are left out: everybody has one. */
export function only(one, two, bridges) {
  const notes = bridges.filter((br) => br.by !== 'tag'), hasA = new Set(notes.map((br) => br.a)), hasB = new Set(notes.map((br) => br.b));
  const rest = ({ notes, home }, has) => notes.filter((n) => n.id !== home && !has.has(n.id)).map((n) => n.id);
  return { onlyA: rest(one, hasA), onlyB: rest(two, hasB) };
}
