#!/usr/bin/env python3
"""Ping IndexNow for therubberduck.net.

The key file lives at the site root as {key}.txt and is public by design.
No API secret is required. On a GitHub Actions push, this script submits
URLs for HTML (and sitemap) files changed in the push. Pass --sitemap to
submit every URL in the sitemap index, in batches.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

SITE = "https://therubberduck.net"
HOST = "therubberduck.net"
ENDPOINT = "https://api.indexnow.org/indexnow"
BATCH = 10000
ROOT = Path(__file__).resolve().parents[1]


# This key is already live at the site root (added earlier). Do not add a second key file.
PREFERRED_KEY = "87ec15a7d3106650da00344f9439e6e9"

def find_key() -> tuple[str, Path]:
    preferred = ROOT / (PREFERRED_KEY + ".txt")
    if preferred.is_file() and preferred.read_text(encoding="utf-8").strip() == PREFERRED_KEY:
        return PREFERRED_KEY, preferred
    keys = []
    for p in ROOT.glob("*.txt"):
        text = p.read_text(encoding="utf-8").strip()
        if text and p.name == text + ".txt" and 8 <= len(text) <= 128 and all(
            c.isalnum() or c in "-_" for c in text
        ):
            keys.append((text, p))
    if not keys:
        sys.exit("No IndexNow key file found at repo root ({key}.txt).")
    return keys[0]



# Private API and the private dashboard are never submitted.
# Public Exchange pages are submitted; private and utility Exchange pages keep noindex and are skipped.
EXCLUDED_PREFIXES = ("api/swap", "intel")


def normalize_path(path: str) -> str:
    return path.replace("\\", "/").lstrip("./")


def is_excluded_path(path: str) -> bool:
    path = normalize_path(path).strip("/")
    for prefix in EXCLUDED_PREFIXES:
        if path == prefix or path.startswith(prefix + "/"):
            return True
    return False


def url_path(url: str) -> str:
    if url.startswith(SITE + "/"):
        return url[len(SITE) + 1 :]
    if url.rstrip("/") == SITE:
        return ""
    return url


def is_excluded_url(url: str) -> bool:
    return is_excluded_path(url_path(url))


def robots_noindex(html: str | None) -> bool:
    if not html:
        return False
    import re

    for tag in re.findall(r"<meta\b[^>]*>", html, flags=re.I):
        if not re.search(r"""\bname\s*=\s*["']robots["']""", tag, flags=re.I):
            continue
        content = re.search(r"""\bcontent\s*=\s*["']([^"']*)["']""", tag, flags=re.I)
        if content and re.search(r"\bnoindex\b", content.group(1), flags=re.I):
            return True
    return False


def git_file(rev: str, path: str) -> str | None:
    import subprocess

    proc = subprocess.run(
        ["git", "show", f"{rev}:{path}"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return None
    return proc.stdout


def html_path_for_url(url: str) -> str | None:
    path = url_path(url)
    if path == "" or path.endswith("/"):
        return (path + "index.html") if path else "index.html"
    if path.endswith(".html"):
        return path
    return None


def to_url(path: str) -> str | None:
    path = normalize_path(path)
    if is_excluded_path(path):
        return None
    if path.endswith(".html"):
        if path in {"offline.html", "404.html"}:
            return None
        if path == "index.html":
            return SITE + "/"
        if path.endswith("/index.html"):
            return SITE + "/" + path[: -len("index.html")]
        return SITE + "/" + path
    if path == "sitemap.xml" or path.startswith("sitemaps/"):
        return SITE + "/" + path
    return None


def changed_urls(base: str, head: str) -> list[str]:
    import subprocess

    out = subprocess.check_output(
        ["git", "diff", "--name-only", "--diff-filter=ACMR", base, head],
        cwd=ROOT,
        text=True,
    )
    urls = []
    for line in out.splitlines():
        path = normalize_path(line.strip())
        u = to_url(path)
        if not u:
            continue
        if path.endswith(".html"):
            head_html = git_file(head, path)
            if robots_noindex(head_html):
                base_html = git_file(base, path)
                newly_noindex = base_html is not None and not robots_noindex(base_html)
                if not newly_noindex:
                    continue
        urls.append(u)
    return sorted(set(urls))


def sitemap_urls() -> list[str]:
    import re

    index = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    locs = re.findall(r"<loc>([^<]+)</loc>", index)
    urls: list[str] = []
    for loc in locs:
        name = loc.split("/sitemaps/")[-1] if "/sitemaps/" in loc else None
        if loc.rstrip("/").endswith("sitemap.xml"):
            # already the index; skip its own loc if present
            continue
        path = ROOT / "sitemaps" / name if name else None
        if not path or not path.exists():
            # try relative from site path
            rel = loc.replace(SITE + "/", "")
            path = ROOT / rel
        if not path.exists():
            print("missing sitemap", loc, file=sys.stderr)
            continue
        text = path.read_text(encoding="utf-8")
        urls.extend(re.findall(r"<loc>([^<]+)</loc>", text))
    # unique, keep order
    seen = set()
    out = []
    for u in urls:
        if u in seen or not u.startswith(SITE):
            continue
        if is_excluded_url(u):
            continue
        html_path = html_path_for_url(u)
        if html_path and robots_noindex(git_file("HEAD", html_path)):
            continue
        seen.add(u)
        out.append(u)
    return out


def post(key: str, urls: list[str]) -> tuple[int, str]:
    body = json.dumps(
        {"host": HOST, "key": key, "keyLocation": f"{SITE}/{key}.txt", "urlList": urls}
    ).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=body,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sitemap", action="store_true", help="Submit every URL in the sitemap index")
    ap.add_argument("--base", default="", help="git base SHA (default: previous commit)")
    ap.add_argument("--head", default="HEAD")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    key, keypath = find_key()
    print("key file:", keypath.name)

    if args.sitemap:
        urls = sitemap_urls()
    else:
        base = args.base
        if not base:
            import subprocess

            try:
                base = subprocess.check_output(
                    ["git", "rev-parse", "HEAD~1"], cwd=ROOT, text=True
                ).strip()
            except Exception:
                print("No previous commit; nothing to diff. Use --sitemap for a full submit.")
                return 0
        urls = changed_urls(base, args.head)

    if not urls:
        print("No URLs to submit.")
        return 0
    print(f"{len(urls)} URL(s) to submit")
    ok = True
    for i in range(0, len(urls), BATCH):
        batch = urls[i : i + BATCH]
        print(f"batch {i // BATCH + 1}: {len(batch)} URLs")
        if args.dry_run:
            print("dry-run, first 5:", batch[:5])
            continue
        status, body = post(key, batch)
        print("IndexNow response:", status, body[:300])
        if status not in (200, 202):
            ok = False
        if i + BATCH < len(urls):
            time.sleep(1)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
