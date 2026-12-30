# ON AIR · LIVE sign

> **Rule since Dec 14, 2026 (Duck):** the ON AIR sign stays off. It only lights when The Rubber Duck
> himself sends a link and tells us to turn it on. There is **no replay mode** and **no automatic NEW DISPATCH
> lighting** from `latestArticle` any more. Never turn the sign on automatically. To turn it off again, run
> `python3 tools/update-live-json.py --off`, commit, push and purge Cloudflare.

A vintage light-box sign in the upper-left of every room landing page (homepage, Private Theater,
Listening Room, SCI[F] + OSS room, Q-drop Ledger, Meme Dump, Twitter/X Archive, THE SIGNAL, Collectibles
(merch.html), Site Sponsors (sponsor.html), Red Pill Album (album.html), Drive-In (/watch/)). PC: just under the
header bar. Phones: inside the header bar, right of the logo.

- Script: `/assets/trd/onair.js` (CSS is inside it). Include on a page with
  `<script src="/assets/trd/onair.js?v=20261230ns" defer data-trd-keep></script>`.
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

## Every THE SIGNAL publish
Run `python3 tools/newsroom-feeds.py` (rebuilds `newsroom/feed.xml` and the 48-hour `sitemaps/news.xml`, and applies the reusable "Support the site, keep it free" block at the end of every `newsroom/<slug>/` article from `tools/templates/article-support.html`; give new stories a full time like `2026-11-24T09:15:00-05:00`), then run `python3 tools/update-live-json.py` as the last step (sets `latestArticle` to the newest
`newsroom/<slug>/` story by schema `datePublished`). For a story filed today that carries an older
original X date, pass `--published-at 2026-11-09T18:00:00-05:00`.

Note (Dec 14, 2026): `latestArticle` is still kept up to date for the newsroom tooling, but it no longer lights the ON AIR sign.

## LIVE NOW card and /watch/ live player (added Dec 21, 2026, Duck approved)
While `/live.json` is live (mode "live": `live: true` with a `liveUrl`, not past `liveEnd`), `onair.js` also:
- shows a dismissible **LIVE NOW** card bottom-left on every page that loads `onair.js`, except `/watch/`. It shows the
  broadcast title and two links: **Watch in Video Room** (`/watch/`) and **Rumble Live Chat & Rants** (`liveUrl`, new tab).
  Dismissing it is remembered per `liveUrl` (`localStorage["trd.liveNow.closed:<liveUrl>"]`), so a new broadcast shows it again.
- puts a **LIVE NOW** player at the top of `/watch/` with the Rumble embed, a **YouTube backup** switch, and a
  **Rumble Live Chat & Rants** button.
Both disappear by themselves when `live` is false or `liveEnd` has passed (pages re-check `/live.json` every 2 minutes).
Before `liveStart` (mode "soon") the older small pop-up (Set reminder) is unchanged. The ON AIR sign rules are unchanged.

Optional fields for this (keep them when editing `live.json` by hand):
```json
"liveTitle": "LIVE - President Trump Makes an Announcement on Trump Accounts - 12/21/26",
"liveEmbedUrl": "https://rumble.com/embed/v7i4l0m/",
"youtubeUrl": "https://www.youtube.com/watch?v=QLNoImZTMIU"
```
- `liveTitle`: title shown on the card and above the `/watch/` player. Falls back to `liveLabel`, then "The Rubber Duck is live now".
- `liveEmbedUrl`: the Rumble **embed** URL, which is not the page slug. Get it from Rumble oEmbed:
  `https://rumble.com/api/Media/oembed.json?url=<rumble page url>` and copy the iframe `src` (for the Dec 21 stream,
  page `v7kaxy4` embeds as `v7i4l0m`). Only `https://rumble.com/embed/...` is accepted. Without it, `/watch/` shows the
  YouTube backup if `youtubeUrl` is set, otherwise just the title and buttons.
- `youtubeUrl`: YouTube watch/live URL of the backup stream; played from `youtube-nocookie.com`. Leave out if there is none.
- Set these with `--title`, `--embed` and `--youtube`, together with `--live` or on their own to update the
  current broadcast. Running `tools/update-live-json.py` with no live options (as after a THE SIGNAL publish) keeps them.
  Starting a new broadcast clears the previous broadcast's title and embed links, as does `--off`.
  Updating the same active `liveUrl` keeps them unless new values are given.

## Live player and LIVE NOW card with the ON AIR sign off
Add `"sign": false` to `/live.json`, or pass `--no-sign`. The ON AIR sign then stays dim the whole time,
exactly as when nothing is live. Only The Rubber Duck can decide to light the sign.

- Before `liveStart`: sign dim; no **LIVE TODAY ...**, no **Set reminder** pop-up, no LIVE NOW card and no player.
- From `liveStart` until `liveEnd`: sign still dim; the `/watch/` player and the site-wide dismissible **LIVE NOW** card appear.
  The card still does not appear on `/watch/`.
- From `liveEnd` onward, or with `live: false`: the player and card disappear; the sign stays dim.

If `sign` is absent or `true`, behavior is exactly the same as before: the sign, pop-ups and player all follow `live`.

Example for the Friday, Jan 1, 2027 premiere (1:00 PM to 2:15 PM ET). Use the actual title and links from Broadcast:
```
python3 tools/update-live-json.py --live "RUMBLE_PAGE_URL" --label "Live on Rumble" \
  --title "BROADCAST_TITLE" --embed "https://rumble.com/embed/EMBED_ID/" \
  --start 2027-01-01T13:00:00-05:00 --end 2027-01-01T14:15:00-05:00 --no-sign
```
Add `--youtube "YOUTUBE_URL"` if there is a YouTube backup. This can be set up before the premiere; the player and card
start and stop by themselves at the given times. Deploy the updated `onair.js` before publishing a `live.json` that uses
`"sign": false`, because the older script ignores this field and would light the sign.

`tools/update-live-json.py` keeps `"sign": false` on every later run, including newsroom updates, `--off` and starting another
broadcast. Run `python3 tools/update-live-json.py --no-sign` to turn off only the sign during a current broadcast.
To light the sign, **only when The Rubber Duck says so**, run `python3 tools/update-live-json.py --with-sign`
(or add `--with-sign` to a new `--live` command). This removes the field and restores the default behavior.

After changing `onair.js`, bump its `?v=` on the pages that load it (JS is cached for a year).
