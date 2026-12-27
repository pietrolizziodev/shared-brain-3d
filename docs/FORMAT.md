# Files and functions

Three JSON files, all with the same notes inside. The importer writes them from Markdown folders, and anything that can produce this shape works too: a wiki export, a script over a ticket system, a database query.

## The notes of one person

What the command and **Choose a file** accept in place of a folder.

```json
{
  "version": 1,
  "name": "Elias",
  "home": "Index",
  "notes": [
    {
      "id": "Delivery/HB pilot",
      "title": "HB pilot",
      "folder": "Delivery",
      "aliases": ["Harbour Bakery"],
      "tags": ["fleet"],
      "path": "Delivery/HB pilot.md",
      "excerpt": "Six bikes, two shops, one contract.",
      "url": "https://example.org/hb-pilot"
    },
    { "id": "Index", "title": "Index" }
  ],
  "links": [{ "from": "Index", "to": "Delivery/HB pilot" }],
  "missing": [{ "title": "Dealer handbook", "from": ["Delivery/HB pilot"] }]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | no | The person's name, shown everywhere |
| `home` | no | `id` of the note next to the centre. It never makes a bridge: everybody has one |
| `notes[].id` | yes | Unique text, in quotes even if it is a number; links refer to it |
| `notes[].title` | yes | Label and search text. **Makes bridges** |
| `notes[].aliases` | no | Other names of the same note. **Make bridges** |
| `notes[].tags` | no | Without `#`. **Make bridges.** On the map when two notes of a person use it, or both people |
| `notes[].folder` | no | Groups notes. One level only: a folder becomes a galaxy, an arm, a cell |
| `notes[].path` | no | Shown above the title |
| `notes[].excerpt` | no | Preview, plain text |
| `notes[].url` | no | "Open" link; only `http(s)://` and `obsidian://` are accepted |
| `links[]` | no | Directed. Links to unknown ids are ignored |
| `missing[]` | no | Notes that others link to but nobody has written |

On the map each person has at most 8 folders (smaller ones share the eighth), 48 tags of their own plus up to 100 shared ones, and 60 missing notes. Everything else is still in the panel.

## The share file

The same shape with less in it. Ids are plain numbers, because the ids of the importer are file paths.

```json
{
  "version": 1,
  "name": "Elias",
  "home": "2",
  "notes": [
    { "id": "1", "title": "HB pilot", "folder": "Delivery", "aliases": ["Harbour Bakery"], "tags": ["fleet"] },
    { "id": "2", "title": "Index" }
  ],
  "links": [{ "from": "2", "to": "1" }]
}
```

Never in it: `excerpt`, `path`, `url`, any field not listed here, the titles of notes not written yet, and links to notes in a folder you left out.

## The map

What the page reads: `data/brains.json`, or the address given in `?data=`, which must be on the same site.

```json
{ "version": 1, "brains": [ { "name": "Nora", "notes": [] }, { "name": "Elias", "notes": [] } ] }
```

`brains` holds exactly two people in the first shape (with at least one note each). Bridges are not stored: the page works them out when it opens, so an old file gets better rules for free. Make this file with `--out map.json`, or in Node with `toMap`.

The part of the address after `#` chooses what is open: `#columns`, `#milky-way/common`, `#atom/only-b`, or `#galaxy/` followed by `a:note:` or `b:note:` and an id, encoded for an address.

## Functions for Node.js

```js
import { compare, describe, importVault, readNotes, toMap, toShareFile } from 'shared-brain-3d';
```

| Function | Gives |
| --- | --- |
| `await readNotes(path, { name, exclude, excerpts })` | The notes of one person, from a folder or a `.json` file. `exclude` is a list of folders or files; `excerpts: false` leaves the text out |
| `await importVault(folder, options)` | `{ graph, ambiguous }`: the same for folders only, plus the links that could mean several notes |
| `compare(one, two)` | `{ bridges, onlyA, onlyB }`. A bridge is `{ kind, by, a, b, because }`: `kind` is `same` or `similar`; `by` is `title`, `alias`, `tag` or `words`; `a` and `b` are note ids, or tags. `onlyA` and `onlyB` are note ids |
| `toMap(one, two)` | The map file |
| `toShareFile(graph, { name, without })` | The share file. `without` is a list of top folders; `''` stands for notes outside any folder |
| `describe(file)` | `{ folders, titles, aliases, tags, links }`: everything a share file contains, to show before saving |
