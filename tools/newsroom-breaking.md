# THE SIGNAL breaking news

Breaking items live in `newsroom/breaking.json`. The builder is `tools/newsroom-breaking.py`. The script docstring lists every item field and the steps for a new item or an update.

## Add or update an item

1. Edit `newsroom/breaking.json`. Each item needs `slug`, `kind` (`new` or `update`), `canonical`, `headline`, `status`, `summary`, `body`, `citations`, and `article_published`.
2. Status must be one of: reported claim, what was said, what changed, verified, watch.
3. Put citation screenshots in `newsroom/<slug>/cite/` using the screenshot file name from the JSON. WebP, with width and height in `screenshot_size`.
4. For a new item, inline links come from markdown in `body` or from `body_links`.
5. For an update to any existing `/newsroom/<slug>/` article, set `kind` to `update`, keep the original `article_published`, and set `updated`, `updated_note`, and `update_heading`.
6. A rerun keeps each item's stored published time. It changes an updated time only when that item's `updated` field in the JSON changed.
7. Run:

```bash
python3 tools/newsroom-breaking.py
```

`--now` defaults to the current America/New_York time. The newsroom breaking section shows cards newest first and only items published or updated in the last 48 hours. Older articles stay live at their URLs.

That rebuilds the newsroom breaking section, new article pages, article updates, hero images, `newsroom/feed.xml`, the news sitemap (articles from the last two days), `sitemaps/pages.xml`, `sitemaps/all-urls.txt`, `llms.txt` and `llms-full.txt`.

Citation markup follows the newsroom citation rules: a `blockquote` with `cite`, a `figure` with a linked screenshot and caption, descriptive alt text, lazy loading, structured citation objects, and EO library links.

A push to `main` notifies IndexNow through `.github/workflows/indexnow.yml`.
