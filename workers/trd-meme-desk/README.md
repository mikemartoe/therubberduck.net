# Meme Desk

Private, passphrase-gated page for adding a meme to the Meme Dump:
https://therubberduck.net/desk/m

The page is unlisted, noindexed, disallowed in robots.txt and not linked from
the nav. After Submit, the picture is stored on the `trd-memes` R2 bucket, a
sidecar is written under `intake/items/`, and this Worker merges that sidecar
into `/memes/data/memes.json` and `/assets/search/site-index.json` so the meme
is live and searchable at once. Share pages that are not in GitHub Pages yet
are served from R2 when the origin returns 404. A GitHub Action then commits
the catalog, the share page and the search row as The Rubber Duck, and the
sidecar is removed.

Secrets (Wrangler / dashboard only, never committed):

- `UPLOAD_SECRET` — the desk passphrase
- `INTAKE_PULL_SECRET` — used by `.github/workflows/meme-desk.yml` to read and
  ack pending items
- `GITHUB_TOKEN` — optional; if set, the Worker also tries to commit directly

The passphrase file for operators lives outside the repo.
