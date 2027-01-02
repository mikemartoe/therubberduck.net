# THE SIGNAL

Two publications share the name **THE SIGNAL**. They are separate.

| Publication | What it is | Look |
|---|---|---|
| **THE SIGNAL** newsroom | the daily morning narrative tracker. Field Dispatches follow how a story's headlines formed and changed. | navy field, cream ink, gold waveform |
| **Duck Sauce newsletter** | the weekly letter to subscribers on Substack: a roundup of the week, what's new on the site, merch, the broadcast schedule, and the week's scripture. | cream letter paper, navy type, gold wax seal |

The waveform belongs to the newsroom only. Newsletter art uses a sealed envelope and a gold wax seal. No brown or warm-dark styling.

Newsroom tagline, kept verbatim:

> "in an information war - noise is fog, truth is signal."

Mission, credited to TRD, kept verbatim:

> "I track the stories that form the 4 AM MSM talking points so that when you wake up to start your day - you can bypass all the noise barking out of your TV and phone - and plug right into the signal."

The live newsroom URLs stay `/newsroom.html` and `/newsroom/<slug>/`. The newsletter goes out on Substack.

## Palette

- Deep navy `#0C1020`, `#151B33`, `#1C2444`
- Gold `#D0AF6C`, `#E4C98A`
- Cream `#F6F1E4`

Wordmark **THE SIGNAL** stays in capitals. New prose is lowercase except proper nouns.

## How a dispatch is labeled

Readers should be able to tell four things apart at a glance:

| Cue | Meaning |
|---|---|
| reported claim | what an outlet, official, or post actually said |
| what changed | wording or placement that moved over time |
| verified | supported by the record or by the morning snapshots |
| watch | unconfirmed, developing, or still worth checking |

The newsroom landing page carries a short “how to read this room” key. Article pages carry the same key in the chrome, above the reporting.

## Newsroom files

| File | Use |
|---|---|
| `logo-square.png` | 1024×1024 newsroom mark, gold waveform on navy |
| `wordmark.png` | transparent newsroom wordmark |
| `divider.png` | thin newsroom divider, the waveform |
| `og-newsroom.png` | 1200×630 newsroom share image |
| `sample-hero.png` | sample 1600×900 daily hero |
| `sample-card.png` | sample side-by-side consistency card |
| `waveform.svg` | the noise-to-signal line used on the newsroom |

## Newsletter files

| File | Use |
|---|---|
| `newsletter-cover.png` | post cover, 1456×816, cream letter with a sealed envelope |
| `newsletter-banner.png` | wide email header, 1456×400 |
| `newsletter-logo-square.png` | 1024×1024 letter mark |
| `newsletter-divider.png` | thin letter divider, gold rule and wax seal |

## Shared

| File | Use |
|---|---|
| `fonts/` | Cinzel, Oswald, Courier Prime, and EB Garamond, loaded by the generator |
| `sample-dispatch.json` | sample JSON for `--input` |
| `make_graphics.py` | reusable generator |

## Generate the two identities

```bash
python3 brand/the-signal/make_graphics.py --brand
python3 brand/the-signal/make_graphics.py --newsletter
python3 brand/the-signal/make_graphics.py --brand --newsletter --site
```

`--brand` writes the newsroom kit. `--newsletter` writes Duck Sauce newsletter art. `--site` writes the app cards, phone icons, and cassette faces. Running the script with no flags writes both brand kits. Cassette and app-card labels use THE SIGNAL DAILY for the newsroom and WEEKLY DUCK SAUCE for the Sunday letter. The waveform stays on the newsroom only. The weekly-letter app icon is a navy-and-gold sealed envelope with a deep-red duck seal and no lettering; the WEEKLY DUCK SAUCE name stays in the label under the icon.

## Make tomorrow’s graphics

```bash
python3 brand/the-signal/make_graphics.py --input brand/the-signal/sample-dispatch.json
```

`--input` reads a JSON file with hero and/or card fields. Missing fields fall back to the sample. Fonts load from `brand/the-signal/fonts/` relative to the script, so the generator does not depend on system fonts.

The generator writes a 1600×900 hero and a side-by-side consistency card in the navy-and-gold newsroom style. Use `--dispatch newsroom/<slug>` to write `hero.png` and the consistency card into an article folder.

Keep Field Dispatch numbering. Byline is The Rubber Duck. Do not put a personal name on the graphics.

## Breaking news

Breaking items are data in `newsroom/breaking.json`. Rebuild with `python3 tools/newsroom-breaking.py`. See `tools/newsroom-breaking.md`. Morning dispatches, from the 4:15–7:15 AM ET snapshots, remain one part of THE SIGNAL.
