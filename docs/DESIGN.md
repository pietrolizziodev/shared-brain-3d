# Design

How Shared Brain 3D works, what was chosen and discarded, and what was measured. To use it, start from the [README](../README.md). The scenes, the renderer and the importer come from second-brain-3d, and [its design notes](https://github.com/pietrolizziodev/second-brain-3d/blob/main/docs/DESIGN.md) explain them; this page is about two people instead of one.

## The problem

Two colleagues write notes about the same work and never see each other's. Reading them all is out of the question, and so is asking about everything. The useful questions are three: what do we both know, what do only you know, and who do I ask? The map answers with bridges, two lists and a name.

## How it works

```mermaid
flowchart LR
  A[Folder] -->|importer.js| GA[Notes of one person]
  F[Share file] --> GB[Notes of the other]
  GA --> C[compare.js<br>bridges, only A, only B]
  GB --> C
  GA & GB & C --> P[pair.js<br>two graphs and their bridges]
  P --> S[scenes/*.js<br>built once per person]
  S --> V[view.js, renderer.js, overlay.js]
  GA -->|share.js| SF[Share file]
```

- **`compare.js` is the whole idea in one file.** It takes two lists of notes and gives back bridges, each with the reason in words. It knows nothing about pages or folders, so the page, the command and your own script use the same one.
- **Each person gets a scene of their own.** The 13 scenes are the functions of second-brain-3d without a change: a test compares every particle with the original, bit for bit (one colour differs: the rings of the spine follow the colour of the notes). They are built twice and tinted.
- **The two stand side by side on the screen, not in space.** In one shared space a quarter turn would hide one behind the other. So turning the scene turns each in its place, and the distance between them is added after the turn, in the shader. On a tall window the same number is vertical, and one stands above the other.
- **Bridges are drawn like ropes through a ring.** Straight lines would cover both galaxies. These gather near the middle and fan out at the ends, and each can still be followed.
- **It stops.** After 15 seconds without input the motion eases out and drawing ends completely.

## When is it the same thing?

Case, accents and extra spaces never count. Aliases count as titles. Three rules keep out bridges that mean nothing:

- *Index*, *Inbox*, *Meeting notes* and plain dates never make a bridge: everybody has them, whatever they work on.
- A shared tag joins the two tags, not all the notes that use them. Sharing `#battery` does not mean that somebody else has your note, so those notes stay in **Only Nora**.
- When both have several notes with one name, each gets one bridge instead of one for every pair: 5 notes called *Overview Alpha* against 3 give 5 bridges, not 15.

## When are two titles similar?

Score: the important words two titles share, divided by all the important words of both. *Brake noise complaints* and *Brake noise* share 2 of 3, so 0.67. Articles, prepositions and words like "notes" are not important, in English and Italian; English plurals count as their singular. Two more rules: at least two words must be shared, unless the titles have the same single word, and different numbers mean different things (*Roadmap 2026*, *Roadmap 2027*).

Where to draw the line was decided on data. Before choosing, I went through the demo and wrote down the 14 pairs of notes about the same subject under different titles ([`test/subjects.mjs`](../test/subjects.mjs)). A second set checks for bridges out of nowhere: the 142 titles of the second-brain-3d demo, compared with each other. One person wrote those, each about something else, so every pair found there is a mistake.

| From | Found | Right | Wrong | Missed | Wrong in the second set (10,011 pairs) |
| --- | --- | --- | --- | --- | --- |
| 0.3 | 16 | 11 | 5 | 3 | 3 |
| 0.4 | 16 | 11 | 5 | 3 | 3 |
| 0.5 | 16 | 11 | 5 | 3 | 1 |
| **0.6** | **10** | **9** | **1** | **5** | **0** |
| 0.7 | 5 | 5 | 0 | 9 | 0 |
| 0.8 | 3 | 3 | 0 | 11 | 0 |

At 0.5 one dashed bridge in three is wrong, and a reader who meets two wrong ones stops believing the others. At 0.7 most of the real ones are gone. 0.6 it is. The one mistake left, *Small box* and *Small parts box*, stays in the demo on purpose: it shows what "similar" cannot promise.

This is a small test on invented titles, judged by one person. Repeat it with `node tools/measure-similar.mjs`, and with `--list` to see every pair.

## The share file

It is built from a list of what goes in, not by deleting what should stay out: a field added to the importer next year cannot slip through. Four details:

- **Ids are plain numbers.** The importer uses the path of a note as its id, and a path can say more than a title.
- **Aliases are included**, because they make bridges, and the preview lists them.
- **Titles of notes not written yet are left out**, with the links to folders you exclude. Both could name something you chose not to share.
- **The command asks before saving**, and refuses to save if nobody can answer, unless you add `--yes`.

## Chosen and discarded

| Chosen | Discarded | Why |
| --- | --- | --- |
| Fixed rules on titles | A language model or embeddings | A bridge must say why it exists, give the same answer twice, and work without sending notes anywhere |
| A file you hand over | Live sync, accounts | They need a server that sees everybody's notes. A file can be read before it is sent |
| Similar bridges on, one button to hide them | Off by default | They are the ones you would not have found by searching a title |
| The closest match for each note | Every match above 0.6 | One good suggestion is read, six are not |
| One colour per person, for notes, links and names | Colours by kind of node | "Whose is it?" is the first question here. Orange and blue also stay apart for people who do not see red and green |
| Constellations seen from outside, as two globes | Standing inside the sky, as in second-brain-3d | You cannot stand inside two skies at once |
| Bridges worked out when the page opens | Bridges saved in the file | Old files follow the current rules |

## Measured

On a cloud machine with 4 threads of an Intel Xeon at 2.1 GHz and **no graphics card**, Chromium 159, 1280 × 800, demo notes. 100% is one core, all browser processes together.

| | CPU | Frames per second |
| --- | --- | --- |
| Empty page | 0.4% | 0 |
| Milky Way, moving | 123% | 23 |
| Milky Way, at rest | 1.6% | 0 |
| Cosmic web, moving | 123% | 26 |
| Cosmic web, at rest | 0.1% | 0 |

The moving figures are a worst case, since the processor is also doing the work of the graphics card. Repeat them on Linux with `node tools/measure-cpu.mjs milky-way cosmic-web`.

| Notes per person | Bridges | From opening the page to the first picture |
| --- | --- | --- |
| 82 and 81 (demo) | 38 | 0.4 s |
| 500 | 227 | 1.4 s |
| 1,000 | 394 | 2.3 s |
| 2,500 | 894 | 7.6 s |

Each time is the middle one of three. The generated notes have two links each, and one title in three is in both.

The package that npm installs is 83 kB, 35 files.

## What the tests cover

The rules (same, alias, tag, similar, false friends, titles that everybody has), the share file and what must never be in it, the 13 scenes bit for bit, the diagrams from 1 to 2,000 notes, all 16 views with the two people apart and every bridge drawn on a desktop and on an emulated phone, the keyboard, one note against 500, no bridges at all, coming to rest, no request to other addresses, the page in an iframe under a sub-path, the command, and the package installed in an empty folder.
