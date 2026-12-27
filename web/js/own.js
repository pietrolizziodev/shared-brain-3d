// The two dialogs for the reader's own notes: compare two people, create a share file.
import { $, download, el, plural } from './dom.js';
import { chooseFile, chooseFolder } from './folder.js';
import { buildGraph } from './graph.js';
import { importFolder } from './importer.js';
import { describe, toShareFile } from './share.js';

const nextFrame = () => new Promise((r) => setTimeout(r));

/** Reads a chosen folder in this page. Returns null if none was chosen. */
async function readFolder(report, options) {
  const folder = await chooseFolder();
  if (!folder) return null;
  let painted = 0;
  const { graph } = await importFolder(folder, {
    ...options,
    async onProgress(done, total) {
      if (performance.now() - painted < 100) return;
      report(`Reading ${done} of ${total} notes…`);
      await nextFrame();
      painted = performance.now();
    },
  });
  return graph;
}

export function createDialogs({ show, shown }) {
  const compare = $('#compare'), share = $('#share');
  for (const d of [compare, share]) {
    d.querySelector('.close').onclick = () => d.close();
    d.onclick = (e) => { if (e.target === d) d.close(); }; // a click beside it
  }

  /* compare */
  const chosen = [null, null], ready = $('#show-map');
  const people = [...compare.querySelectorAll('.person')].map((box, who) => {
    const status = el('p', { className: 'status', textContent: 'Nothing chosen yet' });
    const name = el('input', { type: 'text', autocomplete: 'off', maxLength: 60, placeholder: who ? 'Their name' : 'Your name', ariaLabel: who ? 'Their name' : 'Your name' });
    const problem = compare.querySelector('.problem');
    const pick = async (button, read) => {
      const before = status.textContent;
      button.disabled = true;
      problem.textContent = '';
      try {
        const graph = await read((text) => { status.textContent = text; });
        if (graph) {
          const { counts } = buildGraph(graph); // refuses a broken file with a reason
          chosen[who] = graph;
          status.textContent = `${plural(counts.notes, 'note')} in ${plural(counts.folders, 'folder')}`;
          if (!name.value.trim() || name.dataset.given) { name.value = String(graph.name || ''); name.dataset.given = 1; }
          box.classList.add('done');
        } else status.textContent = before;
      } catch (error) { problem.textContent = error.message; status.textContent = before; }
      button.disabled = false;
      ready.disabled = !chosen.every(Boolean);
    };
    name.oninput = () => delete name.dataset.given;
    box.append(
      el('h3', { textContent: who ? 'Your colleague' : 'You' }), name,
      el('div', { className: 'choose' },
        el('button', { type: 'button', textContent: 'Choose a folder', onclick: (e) => pick(e.currentTarget, readFolder) }),
        el('button', { type: 'button', textContent: 'Choose a file', onclick: (e) => pick(e.currentTarget, chooseFile) })),
      status);
    return { name };
  });
  ready.onclick = async () => {
    ready.disabled = true;
    ready.textContent = 'Drawing…';
    await nextFrame();
    try {
      show(chosen.map((graph, i) => ({ ...graph, name: people[i].name.value.trim() || graph.name || `Person ${i + 1}` })));
      compare.close();
      shown();
    } catch (error) { compare.querySelector('.problem').textContent = error.message; }
    ready.textContent = 'Show the map';
    ready.disabled = false;
  };
  $('#make-share').onclick = () => { compare.close(); share.showModal(); };

  /* share */
  let source = null, file = null;
  const folder = $('#share-folder'), problem = share.querySelector('.problem'), boxes = $('#share-folders');
  function update() {
    const without = [...boxes.querySelectorAll('input:not(:checked)')].map((i) => i.value);
    file = toShareFile(source, { name: $('#share-name').value.trim() || source.name, without });
    const { titles, aliases, tags, links } = describe(file), left = source.notes.length - titles.length;
    $('#share-count').textContent = `The file will contain ${plural(titles.length, 'title')}, ${plural(tags.length, 'tag')} and ${plural(links, 'link')}` + (left ? `. ${plural(left, 'note')} left out.` : '.');
    const part = (name, list) => (list.length ? [el('b', { textContent: name }), el('p', { textContent: list.join(' · ') })] : []);
    $('#share-preview').replaceChildren(...part('Titles', titles), ...part('Other names of the same notes', aliases), ...part('Folders', describe(file).folders.map(([f]) => f).filter(Boolean)), ...part('Tags', tags.map((t) => '#' + t)));
    $('#share-save').disabled = !titles.length;
  }
  folder.onclick = async () => {
    folder.disabled = true;
    problem.textContent = '';
    try {
      const graph = await readFolder((text) => { folder.textContent = text; }, { excerpts: false });
      if (graph) {
        source = graph;
        $('#share-name').value = graph.name;
        boxes.replaceChildren(...describe(toShareFile(graph)).folders.map(([f, n]) => el('label', {}, el('input', { type: 'checkbox', checked: true, value: f, onchange: update }), el('span', { textContent: f || 'Notes outside any folder' }), el('small', { textContent: n }))));
        $('#share-content').hidden = false;
        update();
      }
    } catch (error) { problem.textContent = error.message; }
    folder.textContent = source ? 'Choose another folder' : 'Choose your folder';
    folder.disabled = false;
  };
  $('#share-name').oninput = update;
  $('#share-save').onclick = () => {
    const name = file.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    download(new Blob([JSON.stringify(file, null, 1) + '\n'], { type: 'application/json' }), `${name || 'notes'}.share.json`);
    share.close();
  };

  return { open: () => compare.showModal() };
}
