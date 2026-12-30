# The Exchange: launch SEO checklist

Staged on `exchange-launch-seo-20261230`. Do not merge or deploy until The Rubber Duck gives the launch go-ahead and the closed beta has passed testing. Until then, keep `/swap-shop/barter/` unlisted.

Public search pages in this change:
- https://therubberduck.net/swap-shop/barter/
- https://therubberduck.net/swap-shop/barter/wanted/

Private, account, messaging, moderation, form, preview and individual listing/member template pages remain `noindex, nofollow`. The private API under `/api/swap/` and `/intel/` remain excluded from IndexNow.

## Merge order

1. **App release first.** After the owner's go-ahead, merge and verify Boss Bot's final Exchange app changes. Boss Bot owns the app's functionality and UI. Before releasing public SEO, resolve or accept the known blockers:
   - Listings, member profiles and most app content are rendered only by JavaScript.
   - Listing details show "Sign in to view listing details" to signed-out visitors (`assets/swap-shop/barter/listing.js`).
   - Listings use `/swap-shop/barter/listing/?id=...` and members use `/swap-shop/barter/member/?handle=...`. These shared templates have no unique titles.
   - `/swap-shop/barter/wanted/` has `data-tab="all"`, so it shows all listings rather than only Wanted listings.
   - Joining requires an invite code or an allowlisted email.
   - App pages and the current `/swap-shop/` page still display closed-beta or coming-soon wording. The rules page is marked pending attorney review.
2. **Update this branch.** Bring the latest `main` into this branch with a normal merge. Resolve conflicts while preserving the app changes. Check the homepage links if the separate homepage speed work has landed. Do not force-push.
3. **Refresh dates and check.** Set the two new `<lastmod>` values in `sitemaps/shop.xml` and the shop entry in `sitemap.xml` to the actual launch date. Run `node tools/swap-barter-test.js`. Do not run the full `tools/seo-build.py` or an i18n rebuild.
4. **Create the rollback tag** using the commands below.
5. **Merge this SEO branch into `main`** with a normal merge or fast-forward. All SEO exclusions are reversed together, so robots.txt, metadata, sitemaps and internal links become live in one deployment.
6. **Wait for deployment.** GitHub Pages usually serves changes within 1–2 minutes; cached responses can take longer. If needed, purge the affected URLs, `/robots.txt`, the sitemaps and the three linking pages from Cloudflare.
7. **Verify live pages, then submit** to IndexNow, Google Search Console and Bing.
8. **On-site search follow-up.** This branch does not change `sitenav.js`, `signup-pop.js`, `signup.js`, `logic.js` or `assets/search/`. In a separate approved follow-up, add the two public pages below to `assets/search/site-index.json` (type `0`, Room), add corresponding entries to `ROOMS` in `tools/site-search-build.py`, and update `assets/search/site-index.v.json` through `tools/search-index-pointer.py`:
   - `/swap-shop/barter/`: The Exchange | Peer-to-Peer Barter and Trading
   - `/swap-shop/barter/wanted/`: Wanted Listings and Want Ads | The Exchange
9. After the update is live and verified, send one web app push through the site's PWA push alerts system.

## Rollback tag

Create this immediately before merging the SEO branch into `main`:

```bash
git fetch origin
git tag -a rollback/before-exchange-launch-seo origin/main -m "Before The Exchange launch SEO"
git push origin refs/tags/rollback/before-exchange-launch-seo
```

## IndexNow

Run only after the public pages are live. The GitHub Actions workflow `.github/workflows/indexnow.yml` submits files changed by a push to `main`, using the previous commit as its default base. Submit explicitly as well to make sure both pages and their linking pages are included.

From a checkout of the deployed `main`:

```bash
python3 - <<'PY'
import sys
sys.path.insert(0, "tools")
import indexnow

key, _ = indexnow.find_key()
paths = ["swap-shop/barter/", "swap-shop/barter/wanted/", "", "swap-shop/", "gear.html"]
urls = [indexnow.SITE + "/" + p for p in paths]
for u in urls:
    assert not indexnow.is_excluded_url(u), u
    print(u)
status, body = indexnow.post(key, urls)
print("IndexNow response:", status, body[:300])
sys.exit(0 if status in (200, 202) else 1)
PY
```

Expected response: HTTP 200 or 202.

## Google Search Console

1. Open https://search.google.com/search-console and select the `therubberduck.net` property.
2. Open **Sitemaps** and resubmit `https://therubberduck.net/sitemap.xml`. Optionally also submit `https://therubberduck.net/sitemaps/shop.xml`. Confirm that the status is Success.
3. Use the **URL Inspection** bar for `https://therubberduck.net/swap-shop/barter/`. Select **Test Live URL**. Confirm that crawling is allowed, indexing is allowed, and the user-declared canonical is the same URL. View the tested page to check the rendered content.
4. Select **Request Indexing**.
5. Repeat for `https://therubberduck.net/swap-shop/barter/wanted/`, then optionally `https://therubberduck.net/swap-shop/`, `https://therubberduck.net/gear.html` and `https://therubberduck.net/`.

## Bing Webmaster Tools

1. Open https://www.bing.com/webmasters and select `therubberduck.net`.
2. Open **Sitemaps** > **Submit sitemap**, and submit `https://therubberduck.net/sitemap.xml`.
3. Open **URL Inspection**, enter each public Exchange URL, and check that Bing can crawl the live page and sees no noindex directive.
4. Open **URL Submission** > **Submit URLs**. Submit both public Exchange URLs and the three linking pages: `https://therubberduck.net/swap-shop/`, `https://therubberduck.net/gear.html` and `https://therubberduck.net/`.
5. Check the IndexNow report in Bing Webmaster Tools for the submitted URLs.

## Post-launch checks

- [ ] `curl -s https://therubberduck.net/robots.txt` no longer contains `Disallow: /swap-shop/barter/`.
- [ ] Both public Exchange URLs return HTTP 200 without signing in, with no `X-Robots-Tag: noindex` header.
- [ ] Each public page has one unique title, description and self-referencing canonical, plus matching Open Graph and Twitter tags.
- [ ] Each public page has `en` and `x-default` hreflang links to itself. Add translated alternates only when translated pages exist.
- [ ] Validate both pages in https://validator.schema.org/ and https://search.google.com/test/rich-results. Expect CollectionPage, BreadcrumbList and Organization. Add ItemList or Offer markup only when real listings appear in the page; never use `swap-shop/barter/data/listings.json`, which is test data.
- [ ] `https://therubberduck.net/sitemaps/shop.xml`, `https://therubberduck.net/sitemaps/all-urls.txt`, `https://therubberduck.net/llms.txt` and `https://therubberduck.net/llms-full.txt` list both public pages and no private pages.
- [ ] `/`, `/swap-shop/` and `/gear.html` contain working links to `/swap-shop/barter/` on desktop and mobile, without layout changes that hide existing content.
- [ ] Admin, account, messages, chat, sign-in and other non-public pages still have `noindex, nofollow`, and member access controls still work.
- [ ] Check a rendered page without signing in and confirm the browse and Wanted views show appropriate listings.
- [ ] Complete the separate on-site search follow-up and confirm both pages appear in site search.
- [ ] Over the following days, review Google Search Console **Pages** and Bing **Site Explorer** for crawl, duplicate-canonical or soft-404 issues.

## Rollback

Restore the previous state with a new commit; do not reset or force-push `main`. If the SEO branch was merged as a merge commit, revert that merge:

```bash
git fetch origin
git switch main
git pull --ff-only origin main
# LAUNCH_COMMIT is the commit that introduced the SEO branch to main.
git revert -m 1 LAUNCH_COMMIT
```

If it was fast-forwarded or consists of several commits, revert each SEO commit from newest to oldest without `-m 1`. Compare with `rollback/before-exchange-launch-seo` if needed. Use `The Rubber Duck <noreply@therubberduck.net>` as author and committer, with no Co-authored-by trailer. Push to `main`, purge caches, and verify that robots.txt again disallows `/swap-shop/barter/`, both pages are noindex, and the discovery entries and internal links are gone. Remove any on-site search entries added later.

If search engines need to process the restored noindex, note that they cannot read a page blocked by robots.txt. Remove indexed URLs temporarily with Google Search Console **Removals** and Bing **Block URLs** if necessary.
