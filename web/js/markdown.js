// Reads the parts of a Markdown note the map needs: front matter, links, tags, excerpt.

const unquote = (s) => s.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
const list = (s) => s.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean);

/** Just enough YAML for `title`, `tags` and `aliases`: scalars, [a, b] and dashed lists. */
export function frontMatter(text) {
  const m = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  let key = null;
  for (const line of m[1].split('\n')) {
    const item = /^\s*-\s+(.*)$/.exec(line), pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (item && key) { if (unquote(item[1])) meta[key].push(unquote(item[1])); }
    else if (pair) { key = pair[1].toLowerCase(); meta[key] = !pair[2] ? [] : key === 'title' ? [unquote(pair[2])] : list(pair[2]); }
  }
  return { meta, body: text.slice(m[0].length) };
}

// Code and comments can contain [[ ]] and # without meaning a link or a tag.
const stripCode = (s) => s
  .replace(/^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\2[`~]*[ \t]*(?=\n|$)|$(?![\s\S]))/gm, '')
  .replace(/(`+)[^`\n]+?\1/g, ' ')
  .replace(/%%[\s\S]*?%%/g, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ');

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function excerptOf(body, max) {
  const text = body
    .replace(/^\s{0,3}#{1,6}\s.*$/gm, '')
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, '')
    .replace(/^\s*\|.*\|\s*$/gm, '')
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, (_, t) => t.split('#')[0].split('/').pop())
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:>\s*)+(?:\[![\w-]+\][+-]?)?/gm, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, '')
    .replace(/(^|\s)#[\p{L}\p{M}\p{N}_/-]+/gu, '$1')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,;:!?]|$)/gm, '$1$2')
    .replace(/<[^>\n]+>/g, '')
    .replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max), space = cut.lastIndexOf(' ');
  return cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,;:.]+$/, '') + '…';
}

export function parseNote(source, { excerpt = 320 } = {}) {
  const { meta, body } = frontMatter(source.normalize('NFC').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  const text = stripCode(body), links = [], tags = new Map();
  for (const m of text.matchAll(/!?\[\[([^\[\]\n]+?)\]\]/g)) {
    // [[target#heading|alias]]; inside tables the pipe is written \|
    const target = m[1].split(/\\?\|/)[0].split('#')[0].trim();
    if (target) links.push({ target, wiki: true });
  }
  for (const m of text.matchAll(/(?<!!)\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))[^)\n]*\)/g)) {
    const url = (m[1] || m[2]).split('#')[0];
    if (/\.(md|markdown)$/i.test(url) && !/^[a-z][a-z0-9+.-]*:/i.test(url)) links.push({ target: decode(url), wiki: false });
  }
  const addTag = (t) => {
    const clean = t.replace(/^#/, '').replace(/\/+$/, '').normalize('NFC');
    if (clean && !/^[\d/_-]+$/.test(clean) && !tags.has(clean.toLowerCase())) tags.set(clean.toLowerCase(), clean.toLowerCase());
  };
  [...(meta.tags || []), ...(meta.tag || [])].flatMap((t) => t.split(/\s+/)).forEach(addTag);
  const prose = text.replace(/!?\[\[[^\]\n]*\]\]/g, ' ').replace(/\]\([^)\n]*\)/g, '] ').replace(/https?:\/\/\S+/g, ' ');
  for (const m of prose.matchAll(/(?<![^\s(,;])#([\p{L}\p{M}\p{N}_/-]+)/gu)) addTag(m[1]);
  return { title: (meta.title && meta.title[0]) || '', aliases: [...(meta.aliases || []), ...(meta.alias || [])], tags: [...tags.values()], links, excerpt: excerpt ? excerptOf(text, excerpt) : '' };
}
