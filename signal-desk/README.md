# THE SIGNAL desk

Private editor for THE SIGNAL articles. Drafts stay off the public site until Duck publishes.

## Open the editor

- List: `/`
- Direct draft link: `/edit/<draft-id>`
- Open a live article: `/?article=<slug>`

On the published private app, Grok Bot sign-in is the lock. Only the signed-in owner can open it.

## Create a draft (newsroom assistant)

`POST /api/drafts` with JSON. From a signed-in owner session, or with:

```
Authorization: Bearer <SIGNAL_DRAFT_TOKEN>
```

```json
{
  "headline": "the headline exactly as typed",
  "dek": "the summary",
  "slug": "optional-slug",
  "status": "reported claim",
  "blocks": [
    { "type": "p", "html": "first paragraph with a <a href=\"https://example.com\">link</a>" },
    { "type": "h2", "html": "a heading" },
    { "type": "quote", "html": "a quoted line", "cite": "https://example.com" },
    { "type": "ul", "items": ["one", "two"] },
    { "type": "image", "src": "", "alt": "", "caption": "", "credit": "" },
    { "type": "embed", "provider": "x", "url": "https://x.com/…/status/…", "caption": "" }
  ]
}
```

The response includes `id` and `editor` (`/edit/<id>`). Send Duck that link.

Block types: `p`, `h2`, `h3`, `quote`, `ul`, `ol`, `image`, `map`, `video`, `embed`, `citation`.

Headline capitals are stored exactly as typed.

Status labels: `reported claim`, `what was said`, `what changed`, `verified`, `watch`, `what the records show`.

Save keeps a draft. Publish writes `/newsroom/<slug>/` with the existing THE SIGNAL article template, then rebuilds listings, sitemaps, llms files, search index and `sw.js`, and commits that result to `main` as The Rubber Duck `<noreply@therubberduck.net>`. The published app needs `GITHUB_TOKEN` (fine-grained, repo `mikemartoe/therubberduck.net`, Contents read and write) so Publish can post to therubberduck.net.

## Convert a live article

```
python3 tools/newsroom-editor.py extract <slug>
```

That writes `newsroom/<slug>/article.json` and does not change the live HTML. After that file exists, `tools/newsroom-breaking.py` leaves the article page alone.
