// A neutral vault with four folders, used to compare the scenes with the
// reference geometry. Changing it invalidates test/reference-geometry.json.
export function fixture() {
  let s = 99;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const notes = [{ id: 'index', title: 'Index' }], links = [], missing = [];
  ['Alpha', 'Beta', 'Gamma', 'Delta'].forEach((folder, i) => {
    for (let k = 0; k < [14, 12, 11, 9][i]; k++) notes.push({ id: `${folder}-${k}`, title: `${folder} note ${k}`, folder });
  });
  const docs = notes.slice(1);
  docs.forEach((d, i) => { d.tags = ['tag-' + String(i % 18).padStart(2, '0')]; });
  for (let i = 0; i < 110; i++) links.push({ from: docs[Math.floor(r() * docs.length)].id, to: docs[Math.floor(r() * docs.length)].id });
  docs.slice(0, 8).forEach((d) => links.push({ from: 'index', to: d.id }));
  for (let i = 0; i < 9; i++) missing.push({ title: 'Missing ' + i, from: docs.slice(i * 4, i * 4 + 1 + (i % 3)).map((d) => d.id) });
  return { name: 'Fixture', home: 'index', notes, links, missing };
}
