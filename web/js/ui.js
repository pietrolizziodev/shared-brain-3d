// Panels, search and scene switching. Text from notes always goes through
// textContent: a note can contain anything.
import { $, download, el, plural } from './dom.js';
import { COMMON, KINDS, PEOPLE, across, colorOf, fold, other, searchNodes } from './graph.js';
import { createDialogs } from './own.js';
import { ALL, GROUPS } from './scenes/index.js';

const LISTS = ['common', 'only-a', 'only-b'];
const MOST = 1000; // rows in a list; the search finds the rest

export function createUI(first, view, { show }) {
  let pair, nodes, lists, list = null;
  const panel = $('#panel'), search = $('#search'), results = $('#results');
  const whose = (n) => pair.names[n.brain];

  /** Fills the page with two people's notes; called again when the reader opens others. */
  function setPair(p) {
    ({ nodes } = pair = p);
    // Browsers keep page titles in the history, and some send it to other devices.
    document.title = p.opened ? 'Your notes · Shared Brain 3D' : `${p.names.join(' and ')} · Shared Brain 3D`;
    $('#people').replaceChildren(...p.names.flatMap((name, i) => [i ? ' + ' : null, el('span', { textContent: name, style: { '--c': PEOPLE[i] } })]).filter(Boolean));
    $('#counts').textContent = `${p.graphs.map((g) => g.counts.notes).join(' and ')} notes`;
    $('#titles').checked = !p.own;
    list = null;
    panel.hidden = true;
    clearSearch();
    fillLegend();
    fillLists();
    if (view.scene) remember();
    insets();
  }

  /* scenes */
  const buttons = new Map();
  GROUPS.forEach((group) => {
    const box = el('div', { className: 'group' }, el('h2', { textContent: group.name }));
    group.scenes.forEach((s) => {
      const b = el('button', { type: 'button', textContent: s.name, onclick: () => setScene(s), data: { scene: s.id } });
      buttons.set(s, b);
      box.append(b);
    });
    $('#scenes').append(box);
  });
  function setScene(scene) {
    view.setScene(scene);
    buttons.forEach((b, s) => b.setAttribute('aria-pressed', s === scene));
    const strip = $('#scenes'), b = buttons.get(scene);
    if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    $('#scene-name').textContent = scene.name;
    $('#hint').textContent = scene.hint;
    remember();
  }

  /* legend, doubling as filters */
  function fillLegend() {
    const toggle = (data, swatch, text, count, apply) => {
      const b = el('button', { type: 'button', data }, swatch, text, el('span', { textContent: count }));
      b.setAttribute('aria-pressed', 'true');
      b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); apply(on); refresh(); };
      return b;
    };
    const line = (kind, text) => {
      const which = pair.bridges.filter((b) => b.kind === kind);
      return which.length ? [toggle({ bridge: kind }, el('i', { className: 'line ' + kind, style: { '--c': COMMON } }), text, which.length, (on) => which.forEach((b) => { b.visible = on; }))] : [];
    };
    $('#legend').replaceChildren(...line('same', 'Same'), ...line('similar', 'Similar'), ...['folder', 'note', 'tag', 'missing'].flatMap((kind) => {
      const which = nodes.filter((n) => n.kind === kind);
      return which.length ? [toggle({ kind }, el('i', { className: kind }), KINDS[kind].label, which.length, (on) => which.forEach((n) => { n.visible = on; }))] : [];
    }));
  }
  /** After something was switched on or off. */
  function refresh() {
    fillLists();
    if (view.selected && !view.selected.visible) select(null);
    else if (view.selected) showNote(view.selected);
    else if (view.bridge && !view.bridge.visible) select(null);
    else if (list) showList(list);
    updateSearch();
    view.wake();
  }

  /* who knows what */
  function fillLists() {
    const { common, only } = lists = pair.lists();
    $('#lists').replaceChildren(...[['In common', common, COMMON], [`Only ${pair.names[0]}`, only[0], PEOPLE[0]], [`Only ${pair.names[1]}`, only[1], PEOPLE[1]]].map(([name, rows, color], i) => {
      const b = el('button', { type: 'button', data: { list: LISTS[i] }, style: { '--c': color }, onclick: () => openList(list === LISTS[i] && !panel.hidden && !view.selected ? null : LISTS[i]) }, el('b', { textContent: rows.length }), el('span', { textContent: name }));
      b.setAttribute('aria-pressed', LISTS[i] === list);
      return b;
    }));
  }
  function setList(which) {
    list = which;
    document.querySelectorAll('#lists button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.list === which));
    const { common, only } = lists;
    view.setLens(which === 'common' ? new Set(common.flatMap((b) => [b.a, b.b])) : which ? new Set(only[LISTS.indexOf(which) - 1]) : null);
  }
  function openList(which) {
    view.select(null);
    setList(which);
    if (which) { view.center(); showList(which); } else { panel.hidden = true; insets(); }
    remember();
  }

  /* panel */
  const dot = (n) => el('i', { className: n.kind, style: { '--c': colorOf(n) } });
  const row = (n, note, extra) => el('li', {}, el('button', { type: 'button', onclick: () => select(n, true), data: { node: n.key } }, dot(n), el('span', { textContent: n.label }), note ? el('small', { textContent: note }) : null), extra);
  const section = (title, items, ...rest) => (items.length || rest.length ? el('section', {}, el('h3', {}, title, el('span', { textContent: items.length })), el('ul', {}, ...items.slice(0, MOST)), ...rest, items.length > MOST ? el('p', { className: 'faint', textContent: `${items.length - MOST} more: use the search.` }) : null) : null);
  const say = (text, className = 'excerpt') => el('p', { className, textContent: text });
  function fill(path, title, body) {
    $('#panel-path').replaceChildren(...[path].flat());
    $('#panel-title').textContent = title;
    $('#panel-body').replaceChildren(...body.filter(Boolean));
    $('#panel-body').scrollTop = 0;
    panel.hidden = false;
    insets();
  }

  const both = (b) => el('li', {}, el('button', { type: 'button', className: 'both', onclick: () => select(b.a, true), data: { node: b.a.key } },
    el('span', {}, dot(b.a), el('span', { textContent: b.a.label })), b.a.label === b.b.label ? null : el('span', {}, dot(b.b), el('span', { textContent: b.b.label })),
    b.by === 'title' ? el('small', { textContent: `${b.a.folder || 'no folder'} · ${b.b.folder || 'no folder'}` }) : b.by === 'tag' ? null : el('small', { textContent: b.because })));
  function showList(which) {
    const [one, two] = pair.names;
    if (which === 'common') {
      const { common } = lists, of = (test) => common.filter(test).map(both), similar = pair.bridges.filter((b) => b.kind === 'similar'), off = similar.length && !similar[0].visible;
      const change = similar.length ? el('button', { type: 'button', className: 'link', textContent: off ? `Show ${plural(similar.length, 'similar title')}` : 'Hide similar titles', onclick: () => $('#legend [data-bridge=similar]').click() }) : null;
      return fill(plural(common.length, 'bridge'), 'In common', [
        say(common.length ? `What ${one} and ${two} both have. Pick one to see it on the map.` : pair.bridges.length ? 'Nothing here with the bridges you left on.' : `No title and no tag of ${one} is also in the notes of ${two}. They may still know the same things under other names.`),
        section('Same title or name', of((b) => b.kind === 'same' && b.by !== 'tag')), section('Same tag', of((b) => b.by === 'tag')), section('Similar titles', of((b) => b.kind === 'similar')), change,
      ]);
    }
    const who = LISTS.indexOf(which) - 1, rows = lists.only[who], folders = new Map(), [name, peer] = who ? [two, one] : [one, two];
    rows.forEach((n) => folders.set(n.folder, (folders.get(n.folder) || []).concat(n)));
    fill(plural(rows.length, 'note'), `Only ${name}`, [
      say(rows.length ? `${peer} has no note with these titles${pair.bridges.some((b) => b.kind === 'similar' && !b.visible) ? '' : ', or with similar ones'}. ${name} is the person to ask.` : `Every note of ${name} has a counterpart.`),
      ...[...folders].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([f, items]) => section(f || 'No folder', items.map((n) => row(n)))),
    ]);
  }

  function showNote(n) {
    const near = (test) => n.edges.filter(test).map((e) => other(e, n)).filter((o) => o.visible).sort((a, b) => b.degree - a.degree);
    const rows = (test, folder) => near(test).map((o) => row(o, folder && o.folder));
    const name = whose(n), peer = pair.names[1 - n.brain], met = n.bridges.filter((b) => b.visible && across(b, n).visible), graph = pair.graphs[n.brain];
    const back = list ? el('button', { type: 'button', className: 'back', textContent: '‹ ' + (list === 'common' ? 'In common' : `Only ${pair.names[LISTS.indexOf(list) - 1]}`), onclick: () => openList(list) }) : null;
    let where = `${name} · ${KINDS[n.kind].label}`;
    const body = [];
    if (met.length) body.push(el('section', { className: 'bridges' }, el('h3', {}, `Also in ${peer}'s notes`), el('ul', {}, ...met.map((b) => row(across(b, n), across(b, n).folder, say(b.because + '.', 'why ' + b.kind))))));
    if (n.kind === 'note') {
      where = `${name} · ${n.path || n.folder || 'Note'}`;
      if (!met.length && !n.home) body.push(say(`Only ${name} has this. Ask ${name}.`, 'alone'));
      body.push(say(n.excerpt || (graph.nodes.some((o) => o.excerpt) ? 'No preview for this note.' : `Only titles were shared. Ask ${name} for the text.`)));
      if (n.tags.length) body.push(el('p', { className: 'tags' }, ...n.tags.map((t) => {
        const tag = graph.byId.get('tag:' + t);
        return tag ? el('button', { type: 'button', textContent: '#' + t, onclick: () => select(tag, true) }) : el('span', { textContent: '#' + t });
      })));
      if (/^(https?|obsidian):\/\//.test(n.url)) body.push(el('p', {}, el('a', { href: n.url, textContent: n.url.startsWith('obsidian') ? 'Open in Obsidian' : 'Open note', rel: 'noopener noreferrer' })));
      body.push(section('Links to', rows((e) => e.kind === 'link' && (e.a === n || e.both), true)));
      body.push(section('Linked from', rows((e) => e.kind === 'link' && (e.b === n || e.both), true)));
      body.push(section('Mentioned, not written yet', rows((e) => e.kind === 'missing')));
    } else if (n.kind === 'tag') {
      body.push(section(`Notes of ${name}`, rows(() => true, true)));
      met.forEach((b) => body.push(section(`Notes of ${peer}`, across(b, n).edges.map((e) => other(e, across(b, n))).filter((o) => o.visible).map((o) => row(o, o.folder)))));
    } else {
      const text = { missing: `${name} mentions this but has not written it yet.`, root: `${plural(graph.counts.notes, 'note')}, ${plural(graph.counts.links, 'link')}, ${plural(graph.counts.folders, 'folder')} at the top level.` }[n.kind];
      if (text) body.push(say(text));
      body.push(section({ missing: 'Linked from', root: 'Contains', folder: 'Notes in this folder' }[n.kind], rows((e) => n.kind !== 'folder' || e.a === n, n.kind !== 'folder')));
    }
    fill([back, back ? null : where].filter(Boolean), n.label, back ? [say(where, 'faint'), ...body] : body);
  }
  function showBridge(b) {
    fill(b.kind === 'same' ? 'Bridge · same' : 'Bridge · similar', b.a.label === b.b.label ? b.a.label : `${b.a.label} · ${b.b.label}`, [
      say(b.because + '.', 'why ' + b.kind), b.kind === 'similar' ? say('Only the titles were compared. The notes may be about different things.') : null,
      section('Its two ends', [b.a, b.b].map((n) => row(n, whose(n)))),
    ]);
  }
  function insets() {
    const box = panel.getBoundingClientRect(), sheet = matchMedia('(max-width: 760px)').matches;
    view.setInsets(panel.hidden ? {} : sheet ? { bottom: box.height } : { right: box.width });
    view.reserved = [...document.querySelectorAll('.title, #use-notes, .search, #lists, .group, .caption, #legend, .controls')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - 4, r.top, r.right + 4, r.bottom]);
  }
  view.addEventListener('resize', insets);
  new ResizeObserver(insets).observe(panel);

  /** Selects a note; without one, back to the open list, or to nothing. */
  function select(n, fly = false) {
    if (n) showNote(n); else if (view.selected || view.bridge) { if (list) return openList(list); panel.hidden = true; insets(); }
    view.select(n, { fly });
    remember();
  }
  function close() { openList(null); }
  $('#panel-close').onclick = close;
  view.addEventListener('pick', ({ detail: { node, bridge, fly } }) => {
    if (bridge) { showBridge(bridge); view.selectBridge(bridge); remember(); } else select(node, fly);
  });

  /* search */
  let hits = [], cursor = 0;
  function updateSearch() {
    const text = search.value.trim();
    const found = searchNodes(nodes, text);
    hits = found.hits;
    cursor = 0;
    // Chosen on click and not on press: the list closes, and the click would land on what lies below.
    results.replaceChildren(...hits.map((n, i) => {
      const li = el('li', { id: 'hit-' + i, onmousedown: (e) => e.preventDefault(), onclick: () => choose(n) }, dot(n), el('span', { textContent: n.label }), el('small', { textContent: `${whose(n)} · ${n.kind === 'note' ? n.folder || 'Note' : KINDS[n.kind].label}` }));
      li.setAttribute('role', 'option');
      return li;
    }));
    if (text && found.total > hits.length) results.append(el('li', { className: 'more', textContent: `${found.total - hits.length} more, keep typing` }));
    if (text && !hits.length) results.append(el('li', { className: 'more', textContent: 'Nothing with this name' }));
    results.hidden = !text;
    search.setAttribute('aria-expanded', !!text);
    mark();
    const q = fold(text);
    view.setHighlight(text.length > 1 && hits.length ? new Set(nodes.filter((n) => n.visible && n.search.includes(q))) : null);
  }
  function mark() {
    [...results.children].forEach((li, i) => li.setAttribute('aria-selected', i === cursor && i < hits.length));
    if (hits.length) search.setAttribute('aria-activedescendant', 'hit-' + cursor); else search.removeAttribute('aria-activedescendant');
  }
  function clearSearch() { search.value = ''; updateSearch(); }
  function choose(n) { clearSearch(); search.blur(); setList(null); select(n, true); }
  search.oninput = updateSearch;
  search.onblur = () => { results.hidden = true; view.setHighlight(null); };
  search.onfocus = () => { if (search.value) updateSearch(); };
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && hits[cursor]) choose(hits[cursor]);
    else if (e.key === 'Escape') { clearSearch(); search.blur(); }
    else if (hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { cursor = (cursor + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  /* the reader's own notes */
  const notice = $('#notice');
  let fading;
  function tell(text, seconds) {
    clearTimeout(fading);
    notice.hidden = !text;
    notice.firstElementChild.textContent = text;
    if (seconds) fading = setTimeout(tell, seconds * 1000, '');
  }
  notice.lastElementChild.onclick = () => tell('');
  const dialogs = createDialogs({
    show,
    shown: () => tell((pair.bridges.length ? '' : 'No bridges: no title or tag is in both. ') + 'These notes are in this page only. Reload it and they are gone.', 10),
  });
  $('#use-notes').onclick = () => dialogs.open();

  /* picture */
  $('#save-image').onclick = () => view.snapshot({ titles: $('#titles').checked }).toBlob((blob) => download(blob, `shared-brain-3d-${view.scene.id}.png`));

  /* controls */
  const pause = $('#pause');
  pause.onclick = () => { view.setPaused(!view.paused); pause.textContent = view.paused ? 'Play' : 'Pause'; };
  pause.hidden = view.reduced.matches;
  $('#zoom-in').onclick = () => view.zoom(1.35);
  $('#zoom-out').onclick = () => view.zoom(1 / 1.35);
  $('#center').onclick = () => view.center();
  $('#show-legend').onclick = (e) => { const open = document.body.classList.toggle('legend-open'); e.currentTarget.setAttribute('aria-expanded', open); };
  addEventListener('keydown', (e) => {
    if (e.target === search || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === '/') { e.preventDefault(); search.focus(); }
    else if (e.key === 'Escape') { if (view.selected || view.bridge) select(null); else close(); }
    else if (e.key === ' ' && e.target === document.body && !pause.hidden) { e.preventDefault(); pause.click(); }
  });
  if (!view.webgl) $('#hint').after(el('p', { className: 'warning', textContent: 'This browser has no WebGL: notes and bridges are shown without the particles.' }));

  /* the address keeps scene and note, so reload and bookmarks work */
  function remember() {
    const open = pair.opened ? '' : view.selected ? view.selected.key : list || '';
    history.replaceState(null, '', location.pathname + location.search + '#' + view.scene.id + (open && '/' + encodeURIComponent(open)));
  }
  function restore() {
    const [scene, open] = location.hash.slice(1).split('/');
    const wanted = ALL.find((s) => s.id === scene) || ALL.find((s) => s.id === 'milky-way');
    let key = '';
    try { key = decodeURIComponent(open || ''); } catch { /* malformed address: open without a note */ }
    if (wanted !== view.scene) { view.selected = null; setScene(wanted); }
    if (LISTS.includes(key)) openList(key);
    else if ((pair.byKey.get(key) || null) !== view.selected) select(pair.byKey.get(key) || null, true);
  }
  addEventListener('hashchange', restore);
  setPair(first);
  restore();
  insets();
  return { setPair };
}
