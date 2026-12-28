# Shared Brain 3D

**The notes of two colleagues in one 3D map, with bridges where they know the same things. See what both know, what only one knows, and who to ask.**

![Two galaxies of notes, Nora in orange and Elias in blue, joined by bridges; then one bridge that says why it is there; then the notes only Elias has](docs/demo.webp)

<!-- The demo address works once the repository is public and GitHub Pages is switched on: Settings > Pages > Source: GitHub Actions, then run the "pages" workflow by hand. -->
**[Open the demo](https://pietrolizziodev.github.io/shared-brain-3d/)**, or run it with [Node.js](https://nodejs.org) 22 or newer. One command, with two folders of Markdown notes:

```sh
npx github:pietrolizziodev/shared-brain-3d "/path/to/my/notes" "/path/to/a/colleague/notes"
```

Then open http://localhost:4174. Leave the paths out to see the demo. Nora (product) and Elias (operations) are invented, and so is Fennmoor, the cargo bike maker they work for.

## What it is for

- **A handover.** Elias is leaving. **Only Elias** lists the 55 notes nobody else has: that is the agenda for the last two weeks.
- **A new colleague.** Put your notes next to those of the person you work with. **In common** is where you can already talk; the rest shows what to learn, and from whom.
- **Two departments, one problem.** Product writes *Brake noise complaints*, operations writes *Brake noise*. A bridge shows that both are working on it, before they solve it twice.

## How to read the bridges

![On the left a solid bridge from Harbour Bakery to HB pilot: same name, Harbour Bakery is an alias. On the right a dashed bridge from Brake noise complaints to Brake noise: 2 of 3 important words are the same](docs/bridges.jpg)

| Line | Meaning | Example from the demo |
| --- | --- | --- |
| Solid | **Same title.** Case and accents do not count | *Café bike* and *Cafe Bike* |
| Solid | **Same name.** One title is an alias of the other note | *Harbour Bakery* and *HB pilot*, which has the alias "Harbour Bakery" |
| Solid | **Same tag** | `#safety` and `#safety` |
| Dashed | **Similar titles.** They share at least 60% of their important words | *Fleet service contract* and *Service contract for fleets* |

Point at a bridge to see why it exists, or click it.

**What a dashed bridge does not mean:** that the two notes say the same thing. Only titles are compared, by fixed rules and without AI. In the demo *Small box* (an idea for a smaller cargo box) meets *Small parts box* (a tray of screws), and they have nothing to do with each other. Of the 10 dashed bridges in the demo, that is the one that is wrong; [how this was measured](docs/DESIGN.md#when-are-two-titles-similar). One button switches all of them off.

And no bridge does not prove that nobody knows: the same subject may have another name.

## Use your own notes

**In the page.** Press **Use your notes** and choose two folders, or your folder and a colleague's share file.

**From the terminal**, with the command above. Each of the two can be a folder or a `.json` file.

**You do not have to hand over your notes.** Your colleague makes a share file, with **Create a share file** in the page or with:

```sh
npx github:pietrolizziodev/shared-brain-3d --share "/path/to/my/notes" --exclude "Private"
```

It holds titles, other names, folders, tags and links. Never the text, web addresses or file paths. Before saving, it shows everything the file will contain, and you can leave folders out. Then:

```sh
npx github:pietrolizziodev/shared-brain-3d "/path/to/my/notes" elias.share.json
```

Obsidian vaults work as they are, and so does any folder of `.md` files: `[[wikilinks]]`, relative links, `#tags`, and `tags:` and `aliases:` in the front matter.

<details><summary>All options</summary>

| | |
| --- | --- |
| `--name "Nora" --name "Elias"` | Names to show, in order. Otherwise the folder names |
| `--exclude "Private"` | Leave a folder or file of yours out; can be repeated |
| `--no-excerpts` | Leave the text of the notes out of the map |
| `--out map.json` | Save the map, or the share file, instead of showing it. `shared-brain-3d map.json` shows it again |
| `--yes` | With `--share`: save without asking |
| `--port 5000`, `--lan` | Another port; let other devices on your network open the map |

| In the page | Mouse and keyboard | Touch |
| --- | --- | --- |
| Turn a scene, move a diagram | drag | one finger |
| Zoom, move | wheel, Shift + drag, `W A S D Q E` | two fingers |
| Open a note or a bridge | click | tap |
| Search, pause, close | `/`, Space, Esc | the field and the buttons |

</details>

## Use it in your own system

| You have | Do this |
| --- | --- |
| A wiki, a CRM, a ticket system | Write one JSON file per person in [this shape](docs/FORMAT.md) and pass them to the command instead of folders. Only `id` and `title` are required |
| A website or an intranet | Copy the `web` folder to any static host and replace `web/data/brains.json` with a file made with `--out`. No server code, no build. Whoever can open the page can read that file: put it behind the same login as the notes |
| A page of your own | Host `web` as above, then `<iframe src="/shared-brain/" title="Shared notes" style="width:100%;height:600px;border:0"></iframe>`. Several maps on one site: `/shared-brain/?data=/maps/sales.json#galaxy` |
| A Node.js script | `npm install github:pietrolizziodev/shared-brain-3d`, then: |

```js
import { writeFile } from 'node:fs/promises';
import { compare, readNotes, toMap } from 'shared-brain-3d';

const mine = await readNotes('/path/to/my/notes', { exclude: ['Private'], excerpts: false });
const theirs = await readNotes('elias.share.json');

const { bridges, onlyA, onlyB } = compare(mine, theirs); // the result alone, for a report
await writeFile('web/data/brains.json', JSON.stringify(toMap(mine, theirs))); // or the map
```

There are 16 views of the same notes, 13 scenes in 3D and three flat diagrams, because what hides in one shape shows in another.

| | |
| --- | --- |
| ![Two black holes with their notes around them](docs/black-hole.jpg) | ![The double helix, with the list of notes only Elias has](docs/only.jpg) |
| ![The bubbles diagram: each folder a circle, each note a disc](docs/bubbles.jpg) | <img src="docs/phone.jpg" alt="On a phone, one person above the other" width="240"> |

## Privacy

- Nothing is uploaded. The page may load its own files and is not allowed to contact any other address. That rule is part of the page, so it holds wherever you host it.
- Notes opened in the page stay in its memory. Reload, and they are gone. Neither the address nor the tab title mentions them.
- The command only reads your folders. The map goes in a temporary file that is deleted when you stop it, and the local server answers this computer only, unless you add `--lan`.
- A share file still tells what you write about. Titles can be confidential: read the preview before you send it.
- **Save image** hides the titles when the notes are your own, unless you tick the box.

## Limits

- Two people, no more.
- No live updates, no accounts, no server: you compare two sets of notes as they are now. When they change, run it again.
- Bridges come from titles, aliases and tags. The text of the notes is not compared, and translations are not recognised: *Batteries* and *Batterie* do not meet.
- Titles everybody has, such as *Index*, *Inbox* or a date, never make a bridge.
- Comfortable up to about 1,000 notes each. With 2,500 each it took 8 seconds to open on a machine without a graphics card.
- Eight folders per person have a place of their own; with more, the smaller ones share the eighth.
- Tested in Chromium, including an emulated phone. Not yet tried on Safari, Firefox or a physical phone. Many phones cannot open a folder; a share file works there too.

## Tests

```sh
npm install
npx playwright install chromium
npm test
```

How it works, what I chose and what I measured: [docs/DESIGN.md](docs/DESIGN.md).

## Author

Pietro Lizzio, software developer: [LinkedIn](https://www.linkedin.com/in/pietrolizziodev). It grew out of [second-brain-3d](https://github.com/pietrolizziodev/second-brain-3d), the same map for one person. Questions or problems: [open an issue](https://github.com/pietrolizziodev/shared-brain-3d/issues).

Built with Claude Code.

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
