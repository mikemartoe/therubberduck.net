# Broadcast episode pages and the podcast feed

For The Rubber Duck live broadcasts: Tuesdays and Fridays at 1:00 PM Eastern, 75 minutes, starting Friday, January 1, 2027 (episode ID `TRD-20270101-001`).

Nothing here submits anything to Apple Podcasts, Spotify or any other directory. The feed at `https://therubberduck.net/podcast.xml` is already the feed Apple Podcasts lists for the show (id 6846779307), so any change to `podcast.xml` on `main` reaches Apple and Spotify on their next crawl.

## Where things are

| What | Where |
| --- | --- |
| Episode page template | `tools/templates/broadcast-episode.html` |
| Episode 1 stub (unlinked, `noindex, nofollow`) | `listen/TRD-20270101-001/index.html` → `https://therubberduck.net/listen/TRD-20270101-001/` |
| Podcast feed | `podcast.xml` |
| Show artwork | `podcast-cover-3000.jpg` (3000x3000 JPEG, RGB, no alpha) |
| Existing episode audio host | `https://memes.therubberduck.net/podcast/episodes/` (the 5 X Spaces MP3s) |
| Series schema (`PodcastSeries`, with Apple and Spotify `sameAs`) | `listen/index.html`, `@id` `https://therubberduck.net/listen/#podcast` |

Episode pages use the existing `/listen/<id>/` scheme, the same as the Spaces pages (`/listen/1XyedygoPKjPMm/`) and the Rumble show pages (`/listen/v6p5lh2/`). There is no `/podcast/` folder. Episode IDs follow `TRD-YYYYMMDD-NNN`, for example `TRD-20270105-002` for Tuesday, January 5, 2027.

## Before each show (optional upcoming stub)

1. Copy the template to `listen/<EPISODE_ID>/index.html`.
2. Fill the `{{...}}` placeholders that are known: episode ID, date, planned time, planned length.
3. Leave `<meta name="robots" content="noindex, nofollow">`.
4. Do not link the page from `/listen/`, the Listening Room, navigation, `llms.txt`, `llms-full.txt`, `sitemaps/all-urls.txt` or any sitemap.
5. Leave the player, audio, minutes, sources, transcript, clips and replay links as comments or "after the show" notes. Never put in a guessed Rumble embed, audio URL, duration or file size.

## After each show: fill the page

Replace, using only real values from the recording:

- **Title and description**: the episode title The Rubber Duck uses, and a 1–2 sentence description. Update `<title>`, meta description, OG and Twitter title/description, the breadcrumb and `<h1>`.
- **Status line**: change "Upcoming live broadcast" to the air date.
- **Player**: replace the note with the Rumble embed from the template comment, using the real embed ID.
- **Audio**: if the MP3 is hosted, add the `<audio>` player from the template comment with the real URL.
- **Facts**: real length, and the topics actually covered.
- **Minutes**: replace the planned rundown with minutes written from the recording, and say they come from a machine transcript if they do, as the existing Spaces pages do.
- **Sources**: links to the original sources shown on screen.
- **Transcript and clips**: add when ready, or leave the "after the show" note.
- **Links**: Rumble, YouTube and X replay URLs.
- **Share image**: swap the podcast cover for the Rumble thumbnail if there is one (update `og:image` and `twitter:image`).
- **JSON-LD**:
  - `PodcastEpisode`: final `name` and `description`; `duration` in ISO 8601 from the real recording (for example `PT1H15M`); `sameAs` replay URLs. When the MP3 exists, add an `AudioObject` node (`@id` `...#audio`, `contentUrl` = MP3 URL, `encodingFormat` `audio/mpeg`, `duration`) and `"audio": {"@id": "...#audio"}` on the episode.
  - `VideoObject` (add once the replay exists): `name`, `description`, `thumbnailUrl` (Rumble thumbnail), `uploadDate`, `embedUrl` (`https://rumble.com/embed/<id>/`), `duration`, `publication` → `#broadcast`.
  - `BroadcastEvent`: set `isLiveBroadcast` to `false`; correct `endDate` to the actual end; add the Rumble URL as `sameAs`.
  - Check the JSON parses, and that no `{{` or `PLACEHOLDER` remains outside comments.

## After each show: publish the page

1. Switch robots to `index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1` and remove the robots comment.
2. Add the page to `sitemaps/media.xml` (the sitemap that lists the other `/listen/` pages), following the existing `<url>` format, and update that sitemap's `lastmod` and the `sitemaps/media.xml` entry in `sitemap.xml` if that is the usual practice.
3. Add it to `sitemaps/all-urls.txt` if that file lists `/listen/` pages.
4. Link it from `/listen/` (and the Listening Room if new broadcasts are listed there). Linking is a visible site change; follow Duck's rules for archive pages.
5. Merge to `main`. The IndexNow workflow runs on pushes to `main` and submits changed HTML pages, skipping pages that are still `noindex`. To submit by hand: `python3 tools/indexnow.py` (see the script's options).
6. Check the live URL returns 200, the canonical is right, and robots is index.
7. After a live, verified site update, send the one PWA push, per the standing rule.

## After each show: add the feed `<item>`

Add the item only when the MP3 is hosted and reachable. Put new episodes at the top of the item list.

Required and recommended fields:

```xml
<item>
  <title>EPISODE TITLE</title>
  <description><![CDATA[<p>EPISODE DESCRIPTION</p><p><a href="https://therubberduck.net/listen/EPISODE_ID/">Show notes, minutes and sources</a> | <a href="https://therubberduck.net/">therubberduck.net</a> | <a href="https://therubberduck.net/merch.html">Support the site, keep it free</a></p>]]></description>
  <link>https://therubberduck.net/listen/EPISODE_ID/</link>
  <guid isPermaLink="false">trd-broadcast-EPISODE_ID</guid>
  <pubDate>Fri, 01 Jan 2027 00:00:00 -0500</pubDate>
  <enclosure url="HOSTED_MP3_URL" length="FILE_SIZE_IN_BYTES" type="audio/mpeg"/>
  <itunes:duration>H:MM:SS</itunes:duration>
  <itunes:episode>1</itunes:episode>
  <itunes:episodeType>full</itunes:episodeType>
  <itunes:explicit>false</itunes:explicit>
  <itunes:author>The Rubber Duck</itunes:author>
</item>
```

- `guid`: set once, never change it. `trd-broadcast-` keeps broadcast episodes distinct from the `trd-space-` GUIDs.
- `pubDate`: RFC 2822, real publish time with offset (`-0500` in winter). The date above is only a format example.
- `enclosure`: `length` is the exact byte size of the hosted file (`curl -sI URL` → `Content-Length`). The host must answer HEAD and byte-range requests. Use an ASCII file name.
- `itunes:duration`: measured from the file, not the planned 75 minutes.
- `itunes:episode`: optional for an episodic show. If used, number the broadcasts from 1 and do not renumber the existing Spaces.
- Optional: `podcast:transcript` once a transcript file is hosted.
- Update `<lastBuildDate>` to the time of the change.
- Do not change existing episode GUIDs, enclosure URLs, the show title, or `<podcast:guid>`.
- Validate: `python3 -c "import xml.dom.minidom as m; m.parse('podcast.xml')"`, then check the live feed after deploy.

## Still needed before Episode 1 can go into the feed

- Where the broadcast audio will be hosted (the existing episodes use `memes.therubberduck.net/podcast/episodes/`), and the final MP3 URL.
- The MP3 itself, its byte size and its duration.
- The episode title and the Rumble/YouTube/X replay URLs.
