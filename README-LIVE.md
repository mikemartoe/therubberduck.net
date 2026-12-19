# ON AIR · LIVE sign

> **Rule since Dec 14, 2026 (Duck):** the ON AIR sign stays off. It only lights when The Rubber Duck
> himself sends a link and tells us to turn it on. There is **no replay mode** and **no automatic NEW DISPATCH
> lighting** from `latestArticle` any more. Never turn the sign on automatically. To turn it off again, run
> `python3 tools/update-live-json.py --off`, commit, push and purge Cloudflare.

A vintage light-box sign in the upper-left of every room landing page (homepage, Private Theater,
Listening Room, SCI[F] + OSS room, Q-drop Ledger, Meme Dump, Twitter/X Archive, DUCK SAUCE, Collectibles
(merch.html), Site Sponsors (sponsor.html), Red Pill Album (album.html), Drive-In (/watch/)). PC: just under the
header bar. Phones: inside the header bar, right of the logo.

- Script: `/assets/trd/onair.js` (CSS is inside it). Include on a page with
  `<script src="/assets/trd/onair.js?v=20261214c" defer data-trd-keep></script>`.
- Data: `/live.json`, fetched on load and every 2 minutes while the tab is open.

```json
{ "live": false, "liveUrl": "", "liveLabel": "", "liveStart": "", "liveEnd": "",
  "latestArticle": { "slug": "...", "title": "...", "url": "/newsroom/<slug>/", "publishedAt": "YYYY-MM-DD or ISO" } }
```

## New live link = edit ONE file (`/live.json`)
When there is a live link to where The Rubber Duck is speaking -> set these fields in `live.json`, commit, push, purge Cloudflare:
```json
"live": true,
"liveUrl": "https://x.com/therubberduck79/status/2122915526754324765",
"liveLabel": "Live on X Spaces",
"liveStart": "2026-11-17T23:55:00-05:00",
"liveEnd":   "2026-11-18T01:15:00-05:00",
"replayUntil": "",
"replayLabel": "",
```
Only do this when The Rubber Duck sends a link and says to turn the light on. `replayUntil` / `replayLabel`
are no longer used (the replay mode was removed on Dec 14, 2026); leave them empty.
Leave `latestArticle` alone. `liveStart` / `liveEnd` are ISO times with the offset (-05:00 in winter, -04:00 in summer).
- Before `liveStart`: sign lit, label **LIVE TODAY 11:55 PM ET** (or **LIVE TUE 11:55 PM ET** on an earlier day), click opens the link.
- `liveStart` .. `liveEnd`: label = `liveLabel` (or **LIVE NOW** if empty), click opens the link. Flips by itself at the start time, no deploy.
  The pop-up says "on X Spaces" only when the link is on x.com / twitter.com; for other links (e.g. Rumble) it uses `liveLabel` (changed Dec 14, 2026).
- After `liveEnd`: the sign goes dim by itself (there is no replay mode any more, since Dec 14, 2026). Set `live` back to false later with `--off`.
- Without `liveStart`/`liveEnd` it behaves like before (lit "live now" until `live` is set false).
- While upcoming/live, a small ON AIR pop-up shows bottom-left with one line and **Join** / **Set reminder**
  (opens the link in a new tab). Closing it is remembered per link (`localStorage["trd.onairPop.closed:<url>:<soon|live>"]`).
  There is no "Missed it? Listen to the replay" pop-up any more (removed Dec 14, 2026).
  On the homepage it stays hidden while the Christmas bundle pop-up is open and appears after that is closed.
  It lifts itself above the Ledger phone nav pill / support button and the Listening Room player bar.
- Test any time without deploying: add `?onair-now=2026-11-17T14:25:00-05:00` to a page URL.

## When it lights up
1. `live: true` with a `liveUrl`, and the time is before `liveEnd` (or no end is set) → lit, upcoming (**LIVE TODAY …**)
   or live (**LIVE NOW ON X** / `liveLabel`), click opens `liveUrl` (new tab if off-site). This only happens when
   The Rubber Duck sends a link and says to turn the light on.
2. Otherwise it stays dim (unlit). `latestArticle` no longer lights the sign (NEW DISPATCH lighting removed Dec 14, 2026),
   and there is no replay state. On PC the dim sign fades away once you scroll; a lit sign stays.
   Respects `prefers-reduced-motion` (no flicker / glow pulse).

## Go live / end live
```
python3 tools/update-live-json.py --live "https://x.com/i/spaces/XXXX" --label "Live on X Spaces" \
  --start 2026-11-17T23:55:00-05:00 --end 2026-11-18T01:15:00-05:00
python3 tools/update-live-json.py --off
```
Commit + push `live.json`. GitHub Pages usually serves it within ~1–2 minutes; open pages pick it up within 2 more.

## Every DUCK SAUCE publish
Run `python3 tools/newsroom-feeds.py` (rebuilds `newsroom/feed.xml` and the 48-hour `sitemaps/news.xml`, and applies the reusable "support the mission" block at the end of every `newsroom/<slug>/` article from `tools/templates/article-support.html`; give new stories a full time like `2026-11-24T09:15:00-05:00`), then run `python3 tools/update-live-json.py` as the last step (sets `latestArticle` to the newest
`newsroom/<slug>/` story by schema `datePublished`). For a story filed today that carries an older
original X date, pass `--published-at 2026-11-09T18:00:00-05:00`.

Note (Dec 14, 2026): `latestArticle` is still kept up to date for the newsroom tooling, but it no longer lights the ON AIR sign.
