# THE SIGNAL

**THE SIGNAL** is a narrative tracker by The Rubber Duck™.

Tagline, kept verbatim:

> "in an information war - noise is fog, truth is signal."

Mission, credited to TRD, kept verbatim:

> "I track the stories that form the 4 AM MSM talking points so that when you wake up to start your day - you can bypass all the noise barking out of your TV and phone - and plug right into the signal."

This folder is the brand kit for the Substack newsletter and future daily article graphics. The live newsroom URLs stay `/newsroom.html` and `/newsroom/<slug>/`.

## Look

- Deep navy `#0C1020`, `#151B33`, `#1C2444`
- Gold `#D0AF6C`, `#E4C98A`
- Cream ink `#F6F1E4`
- Wordmark **THE SIGNAL** stays in capitals
- New prose is lowercase except proper nouns

The visual idea is noise and fog resolving into one clean gold line.

## How a dispatch is labeled

Readers should be able to tell four things apart at a glance:

| Cue | Meaning |
|---|---|
| reported claim | what an outlet, official, or post actually said |
| what changed | wording or placement that moved over time |
| verified | supported by the record or by the morning snapshots |
| watch | unconfirmed, developing, or still worth checking |

The newsroom landing page carries a short “how to read this room” key. Article pages carry the same key in the chrome, above the reporting.

## Files

| File | Use |
|---|---|
| `newsletter-banner.png` | wide email header, 1456×400 |
| `newsletter-cover.png` | post cover, 1456×816 |
| `logo-square.png` | 1024×1024 mark |
| `wordmark.png` | transparent wordmark |
| `divider.png` | thin email divider |
| `og-newsroom.png` | 1200×630 newsroom share image |
| `sample-hero.png` | sample 1600×900 daily hero |
| `sample-card.png` | sample side-by-side consistency card |
| `make_graphics.py` | reusable generator |

## Make tomorrow’s graphics

```bash
python3 brand/the-signal/make_graphics.py
```

Edit the `SAMPLE` dict in `make_graphics.py`, or import `render_hero` and `render_card`. The generator writes a 1600×900 hero and a side-by-side discernment/consistency card in the navy-and-gold style.

Keep Field Dispatch numbering. Byline is The Rubber Duck. Do not put a personal name on the graphics.
