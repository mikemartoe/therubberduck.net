# THE SIGNAL breaking news

Breaking items live in `newsroom/breaking.json`. The builder is `tools/newsroom-breaking.py`.

## Add or update an item

1. Edit `newsroom/breaking.json`. Each item needs `slug`, `kind` (`new` or `update`), `canonical`, `headline`, `status`, `summary`, `body`, and `citations`.
2. Status must be one of: reported claim, what was said, what changed, verified, watch.
3. Put citation screenshots in `newsroom/<slug>/cite/` using the screenshot file name from the JSON. WebP, with width and height in `screenshot_size`.
4. For an update to an existing article, set `kind` to `update` and `canonical` to that article URL. Do not create a second slug.
5. Set times:
   - `preview_timestamp` is the single stand-in go-live time used for new preview items and for an update's `dateModified`.
   - When the item actually goes live, replace `preview_timestamp` with the real ET time in ISO 8601 with the ET offset, for example `2026-12-27T18:00:00-05:00`.
   - Keep an existing article's original `article_published`. Do not reset it.
   - Add `updated` only after a substantive change.
6. Run:

```bash
python3 tools/newsroom-breaking.py
```

That rebuilds the newsroom breaking section, new article pages, the Cuba update block, hero images, `newsroom/feed.xml`, the news sitemap (articles from the last two days), `sitemaps/pages.xml`, `sitemaps/all-urls.txt`, `llms.txt` and `llms-full.txt`.

Citation markup follows the newsroom citation rules: a `blockquote` with `cite`, a `figure` with a linked screenshot and caption, descriptive alt text, lazy loading, structured citation objects, and EO library links.

A push to `main` notifies IndexNow through `.github/workflows/indexnow.yml`. Preview branches do not.
