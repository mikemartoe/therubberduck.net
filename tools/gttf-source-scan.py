#!/usr/bin/env python3
"""Build the GTTF in-window source map.

Reads every outbound URL in gttf/data.js, records framing headers, and for
Just the News / Solomon pages extracts the headline, opening excerpt, and any
embeddable video. Writes gttf/source-view.json, gttf/source-view.js,
gttf/frame-audit.json, and workers/trd-gttf-view/allowlist.js.
"""
from __future__ import annotations

import json
import re
import ssl
import urllib.error
import urllib.request
from html import unescape
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "gttf" / "data.js"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)
CTX = ssl.create_default_context()
MAX_READ = 1_500_000


def urls_from_data() -> list[str]:
    text = DATA_JS.read_text()
    found = re.findall(r'https://[^"\s]+', text)
    out = []
    seen = set()
    for url in found:
        url = url.rstrip(").,;")
        if url not in seen:
            seen.add(url)
            out.append(url)
    return out


def host_of(url: str) -> str:
    return urlparse(url).hostname.replace("www.", "") if urlparse(url).hostname else ""


def is_gov(url: str) -> bool:
    host = host_of(url)
    return host == "gov" or host.endswith(".gov")


def is_jtn(url: str) -> bool:
    host = host_of(url)
    return host == "justthenews.com" or host.endswith(".justthenews.com")


def fetch(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=25, context=CTX) as res:
            raw = res.read(MAX_READ)
            return {
                "status": res.status,
                "final": res.geturl(),
                "xfo": res.headers.get("X-Frame-Options") or "",
                "csp": res.headers.get("Content-Security-Policy") or "",
                "ctype": res.headers.get("Content-Type") or "",
                "body": raw,
                "error": "",
            }
    except urllib.error.HTTPError as err:
        raw = b""
        try:
            raw = err.read(MAX_READ)
        except Exception:
            raw = b""
        return {
            "status": err.code,
            "final": url,
            "xfo": err.headers.get("X-Frame-Options") or "" if err.headers else "",
            "csp": err.headers.get("Content-Security-Policy") or "" if err.headers else "",
            "ctype": err.headers.get("Content-Type") or "" if err.headers else "",
            "body": raw,
            "error": str(err)[:180],
        }
    except Exception as err:
        return {
            "status": None,
            "final": url,
            "xfo": "",
            "csp": "",
            "ctype": "",
            "body": b"",
            "error": str(err)[:180],
        }


def frame_ancestors(csp: str) -> str:
    low = csp.lower()
    i = low.find("frame-ancestors")
    if i < 0:
        return ""
    return csp[i : i + 120]


def refuses_framing(xfo: str, csp: str) -> bool:
    x = (xfo or "").lower()
    if "deny" in x or "sameorigin" in x or "allow-from" in x:
        return True
    fa = frame_ancestors(csp).lower()
    if not fa:
        return False
    if "'none'" in fa:
        return True
    # A self-only ancestor list cannot include therubberduck.net.
    if "'self'" in fa and "therubberduck.net" not in fa and "*" not in fa:
        return True
    if "therubberduck.net" not in fa and "http" in fa:
        return True
    return False


def text_of(html: str) -> str:
    html = re.sub(r"(?is)<script[^>]*>.*?</script>", " ", html)
    html = re.sub(r"(?is)<style[^>]*>.*?</style>", " ", html)
    html = re.sub(r"(?is)<[^>]+>", " ", html)
    html = unescape(html)
    return re.sub(r"\s+", " ", html).strip()


def meta(html: str, key: str) -> str:
    pat = rf'<meta[^>]+(?:property|name)=["\']{re.escape(key)}["\'][^>]+content=["\']([^"\']+)["\']'
    m = re.search(pat, html, re.I)
    if m:
        return unescape(m.group(1)).strip()
    pat = rf'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']{re.escape(key)}["\']'
    m = re.search(pat, html, re.I)
    return unescape(m.group(1)).strip() if m else ""


def headline_of(html: str) -> str:
    m = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.I | re.S)
    if m:
        title = text_of(m.group(1))
        if title:
            return title
    og = meta(html, "og:title")
    if og:
        return og
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    return text_of(m.group(1)) if m else ""


def excerpt_of(html: str) -> str:
    m = re.search(r'class="summary__paragraph"[^>]*>(.*?)</p>', html, re.I | re.S)
    if m:
        text = text_of(m.group(1))
        if len(text) > 40:
            return text[:600]
    desc = meta(html, "og:description") or meta(html, "description")
    if desc and len(desc) > 40:
        return desc[:600]
    paras = re.findall(r"<p[^>]*>(.*?)</p>", html, re.I | re.S)
    chunks = []
    for p in paras:
        text = text_of(p)
        if len(text) < 60:
            continue
        if text.lower().startswith("by ") or text.lower().startswith("updated:"):
            continue
        chunks.append(text)
        if sum(len(c) for c in chunks) > 280:
            break
    return " ".join(chunks)[:600]


def youtube_id(url: str) -> str:
    m = re.search(r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{6,})", url)
    return m.group(1) if m else ""


def vimeo_id(url: str) -> str:
    m = re.search(r"vimeo\.com/(?:video/)?(\d+)", url)
    return m.group(1) if m else ""


def rumble_embed(url: str) -> str:
    m = re.search(r"rumble\.com/embed/(v[a-z0-9]+)", url, re.I)
    if m:
        return "https://rumble.com/embed/" + m.group(1) + "/"
    return ""


def add_video(videos: list, item: dict) -> None:
    key = item.get("embed") or item.get("src") or ""
    if not key:
        return
    if any((v.get("embed") or v.get("src")) == key for v in videos):
        return
    videos.append(item)


def article_body(html: str) -> str:
    """Return the main story element only, without hero players, sidebars, or playlists."""
    opened = re.search(r'<div[^>]*class="[^"]*node__text--full-article[^"]*"[^>]*>', html, re.I)
    if opened:
        start = opened.start()
        end = len(html)
        for marker in ("node__text--dig-deeper", "</article>"):
            found = html.find(marker, opened.end())
            if found >= 0:
                end = min(end, found)
        return html[start:end]
    art = re.search(r"<article[\s\S]*?</article>", html, re.I)
    source = art.group(0) if art else ""
    source = re.sub(r"<!-- Default Player -->[\s\S]*?jtn-video[\s\S]*?</div>\s*</div>", " ", source, flags=re.I)
    source = re.sub(
        r'<[^>]+class="[^"]*(?:related|sidebar|playlist|product-carousel|jtn-video)[^"]*"[\s\S]*?</(?:div|aside|section)>',
        " ",
        source,
        flags=re.I,
    )
    return source


def videos_of(html: str) -> list[dict]:
    html = article_body(html)
    videos: list[dict] = []
    for src in re.findall(r'<iframe[^>]+src=["\']([^"\']+)["\']', html, re.I):
        src = unescape(src)
        yid = youtube_id(src)
        if yid:
            add_video(videos, {
                "platform": "youtube",
                "title": "YouTube video",
                "embed": "https://www.youtube.com/embed/" + yid,
            })
            continue
        rem = rumble_embed(src)
        if rem:
            add_video(videos, {"platform": "rumble", "title": "Rumble video", "embed": rem})
            continue
        vid = vimeo_id(src)
        if vid and "vimeo.com" in src:
            add_video(videos, {
                "platform": "vimeo",
                "title": "Vimeo video",
                "embed": "https://player.vimeo.com/video/" + vid,
            })
            continue
        if re.search(r"players\.brightcove\.net|bcove\.video|cdn\.jwplayer\.com|content\.jwplatform\.com", src, re.I):
            add_video(videos, {"platform": "player", "title": "Video", "embed": src})
    for href in re.findall(r'https?://(?:www\.)?(?:youtube\.com/watch\?v=|youtu\.be/)[A-Za-z0-9_-]+', html):
        yid = youtube_id(href)
        if yid:
            add_video(videos, {
                "platform": "youtube",
                "title": "YouTube video",
                "embed": "https://www.youtube.com/embed/" + yid,
            })
    # A Rumble file counts only when the article body itself carries it.
    # Page-level playlists and the default hero player are ignored.
    blob = html.replace("\\/", "/")
    for m in re.finditer(
        r'\{"sources":\[\{"src":"(https://[^"]+rumble\.cloud/[^"]+\.mp4[^"]*)","type":"video/mp4"\}\],"poster":"([^"]*)","title":"((?:\\.|[^"\\])*)"',
        blob,
    ):
        title = unescape(m.group(3).encode("utf-8").decode("unicode_escape"))
        add_video(videos, {
            "platform": "rumble",
            "title": title or "Rumble video",
            "src": m.group(1).replace("\\u0026", "&"),
            "poster": m.group(2),
        })
    return videos


def truth_embed(url: str) -> str:
    m = re.search(r"truthsocial\.com/@([^/]+)/(\d+)", url)
    if m:
        return f"https://truthsocial.com/@{m.group(1)}/{m.group(2)}/embed"
    m = re.search(r"truthsocial\.com/@([^/]+)/?$", url)
    if m:
        return f"https://truthsocial.com/@{m.group(1)}/embed"
    return ""


def x_embed(url: str) -> str:
    m = re.search(r"(?:x|twitter)\.com/[^/]+/status/(\d+)", url)
    if m:
        return "x-view.html?id=" + m.group(1)
    m = re.search(r"(?:x|twitter)\.com/([A-Za-z0-9_]+)/?$", url)
    if m and m.group(1).lower() not in {"intent", "share", "home", "i"}:
        return "x-view.html?user=" + m.group(1)
    return ""


def classify(url: str, got: dict, html: str) -> dict:
    ctype = (got["ctype"] or "").lower()
    host = host_of(url)
    refuses = refuses_framing(got["xfo"], got["csp"])
    info = {
        "url": url,
        "host": host,
        "status": got["status"],
        "ctype": got["ctype"],
        "xfo": got["xfo"],
        "frame_ancestors": frame_ancestors(got["csp"]),
        "refuses": refuses,
        "mode": "excerpt",
        "title": "",
        "excerpt": "",
        "embed": "",
        "videos": [],
    }
    if "pdf" in ctype or url.lower().endswith(".pdf"):
        info["mode"] = "pdf"
        return info
    if "zip" in ctype or url.lower().endswith(".zip"):
        info["mode"] = "file"
        info["title"] = url.rsplit("/", 1)[-1]
        info["excerpt"] = "This source is a file archive from " + host + "."
        return info
    embed = x_embed(url) or truth_embed(url)
    if embed:
        info["mode"] = "embed"
        info["embed"] = embed
        return info
    if host == "trumpstruth.org" and html:
        links = re.findall(r"https://truthsocial\.com/@[^/\"'\s]+/\d+", html)
        if links:
            # The archive page is readable here. Truth Social's own embed is used
            # for direct truthsocial.com links.
            info["mode"] = "excerpt"
            info["embed"] = truth_embed(links[0])
            info["title"] = headline_of(html)
            marker = "Original Post"
            text = text_of(html)
            if marker in text:
                info["excerpt"] = text.split(marker, 1)[1].strip()[:900]
            else:
                info["excerpt"] = excerpt_of(html)
            return info
    if html:
        info["title"] = headline_of(html)
        info["excerpt"] = excerpt_of(html)
        if is_jtn(url):
            info["videos"] = videos_of(html)
    ok = got["status"] == 200 and not refuses and "html" in ctype
    if ok and not is_jtn(url):
        info["mode"] = "direct"
        return info
    if is_gov(url) and "html" in ctype or (is_gov(url) and got["status"] in (200, 403, None)):
        if "pdf" not in ctype and "zip" not in ctype:
            info["mode"] = "worker"
            return info
    if is_jtn(url) or refuses or got["status"] != 200:
        info["mode"] = "excerpt"
        return info
    info["mode"] = "direct"
    return info


def main() -> None:
    rows = []
    views = {}
    for url in urls_from_data():
        got = fetch(url)
        html = ""
        ctype = (got["ctype"] or "").lower()
        if got["body"] and ("html" in ctype or not ctype):
            html = got["body"].decode("utf-8", "replace")
        info = classify(url, got, html)
        views[url] = {
            "mode": info["mode"],
            "host": info["host"],
            "title": info["title"],
            "excerpt": info["excerpt"],
            "embed": info["embed"],
            "videos": info["videos"],
        }
        rows.append({
            "url": url,
            "status": got["status"],
            "xfo": got["xfo"],
            "csp": got["csp"],
            "ctype": got["ctype"],
            "error": got["error"],
            "frame_ancestors": info["frame_ancestors"],
            "refuses": info["refuses"],
            "mode": info["mode"],
            "videos": len(info["videos"]),
        })
        print(info["mode"], got["status"], "videos", len(info["videos"]), url)

    (ROOT / "gttf" / "frame-audit.json").write_text(json.dumps(rows, indent=2) + "\n")
    payload = {"urls": views}
    (ROOT / "gttf" / "source-view.json").write_text(json.dumps(payload, indent=2) + "\n")
    (ROOT / "gttf" / "source-view.js").write_text(
        "window.GTTF_SOURCE_VIEW = " + json.dumps(payload) + ";\n"
    )
    allow = sorted(views)
    allow_js = "export const ALLOWLIST = new Set(" + json.dumps(allow, indent=2) + ");\n"
    worker_dir = ROOT / "workers" / "trd-gttf-view"
    worker_dir.mkdir(parents=True, exist_ok=True)
    (worker_dir / "allowlist.js").write_text(allow_js)
    counts = {}
    for info in views.values():
        counts[info["mode"]] = counts.get(info["mode"], 0) + 1
    print("COUNTS", json.dumps(counts, sort_keys=True), "total", len(views))


if __name__ == "__main__":
    main()
