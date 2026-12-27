import { buildPair } from './pair.js';
import { View } from './view.js';
import { createUI } from './ui.js';

try {
  // ?data=other.json shows another file of the same site. The page may not load from elsewhere.
  const query = new URLSearchParams(location.search), file = query.get('data') || 'data/brains.json';
  const response = await fetch(file);
  if (!response.ok) throw new Error(`Could not load ${file} (${response.status}).`);
  const data = await response.json();
  // `own`: anything but the notes that ship with the project belongs to the reader.
  const pair = Object.assign(buildPair(data), { own: data.demo !== true });
  const view = new View(document.querySelector('#stage'), pair, { capture: query.has('capture') });
  const ui = createUI(pair, view, {
    show(brains) {
      const data = { version: 1, brains };
      // `opened`: these notes live in this page only, so the address must not mention them.
      const pair = Object.assign(buildPair(data), { own: true, opened: true });
      view.setPair(pair);
      ui.setPair(pair);
      window.sharedBrain = { data, pair, view };
    },
  });
  // For the console and the tests: `sharedBrain.view.running` tells whether anything is being drawn.
  window.sharedBrain = { data, pair, view };
} catch (error) {
  const box = document.querySelector('#error');
  box.hidden = false;
  box.querySelector('p').textContent = error.message;
  console.error(error);
}
