#!/usr/bin/env python3
"""
Build Q Drop Ledger referenced-post context data (data/drop-ref-context.json)
and self-hosted WebP thumbnails (assets/trd/ref-media/).

Scans all 4,966 drops in data/drops.js and existing quoted posts in data/drop-refs.js
for >>NNNN references that do not yet have context cards (both drop-body references
and 1-level nested references inside quoted posts, e.g. >>150522875 in drop #201).

Resumable: caches fetched threads/posts in tools/ledger-ref-cache.json.
"""
import html as html_lib
import io
import json
import re
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DROPS_JS = ROOT / "data" / "drops.js"
REFS_JS = ROOT / "data" / "drop-refs.js"
CACHE_PATH = ROOT / "tools" / "ledger-ref-cache.json"
OUT_JSON = ROOT / "data" / "drop-ref-context.json"
MEDIA_DIR = ROOT / "assets" / "trd" / "ref-media"

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
REF_RE = re.compile(r">>(\d+)")


def parse_js_assign(path: Path, prefix: str):
    raw = path.read_text("utf-8")
    idx = raw.index(prefix) + len(prefix)
    body = raw[idx:].lstrip()
    val, _ = json.JSONDecoder().raw_decode(body)
    return val


def fetch_bytes(url: str, timeout: int = 20) -> tuple[int, bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        return e.code, b"", ""
    except Exception:
        return 0, b"", ""


def html_to_text(raw_html: str) -> str:
    if not raw_html:
        return ""
    s = raw_html
    s = re.sub(r"</p>\s*<p[^>]*>", "\n", s, flags=re.I)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html_lib.unescape(s)
    lines = [ln.rstrip() for ln in s.replace("\r", "").split("\n")]
    out = []
    blank = 0
    for ln in lines:
        if ln.strip() == "":
            blank += 1
            if blank <= 1:
                out.append("")
        else:
            blank = 0
            out.append(ln)
    return "\n".join(out).strip()


def save_webp_thumb(img_bytes: bytes, dest: Path, max_w: int = 480) -> bool:
    try:
        im = Image.open(io.BytesIO(img_bytes))
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGB")
        w, h = im.size
        if w > max_w:
            nh = max(1, int(h * (max_w / float(w))))
            im = im.resize((max_w, nh), Image.LANCZOS)
        MEDIA_DIR.mkdir(parents=True, exist_ok=True)
        im.save(dest, format="WEBP", quality=76, method=4)
        return True
    except Exception:
        return False


def parse_8kun_html_posts(thread_html: str, wanted_pids: set[str]) -> dict:
    """Parse specific post IDs from an 8kun thread HTML page."""
    found = {}
    for pid in wanted_pids:
        # Find <div class="post ..." id="reply_{pid}"> or id="op_{pid}">
        m = re.search(
            r'<div[^>]*\bid="(?:reply|op)_' + re.escape(pid) + r'"[^>]*>',
            thread_html,
            re.I,
        )
        if not m:
            continue
        start = m.start()
        # Slice until the next post div (or 20KB cap)
        next_m = re.search(r'<div[^>]*class="post (?:reply|op)\b', thread_html[m.end():], re.I)
        end = (m.end() + next_m.start()) if next_m else min(len(thread_html), start + 25000)
        block = thread_html[start:end]

        # For op posts, files div may appear just BEFORE <div class="post op ...">
        pre_block = thread_html[max(0, start - 2500):start] if 'id="op_' in m.group(0) else ""

        name_m = re.search(r'<span class="name"[^>]*>(.*?)</span>', block, re.S)
        name = html_lib.unescape(re.sub(r"<[^>]+>", "", name_m.group(1))).strip() if name_m else "Anonymous"

        trip_m = re.search(r'<span class="trip"[^>]*>(.*?)</span>', block, re.S)
        trip = html_lib.unescape(re.sub(r"<[^>]+>", "", trip_m.group(1))).strip() if trip_m else ""

        hid_m = re.search(r'<span class="poster_id"[^>]*>(.*?)</span>', block, re.S)
        hid = html_lib.unescape(re.sub(r"<[^>]+>", "", hid_m.group(1))).strip() if hid_m else ""

        ts = 0
        t_m = re.search(r'unixtime="(\d+)"', block)
        if t_m:
            ts = int(t_m.group(1))
        else:
            dt_m = re.search(r'<time[^>]*datetime="([^"]+)"', block)
            if dt_m:
                try:
                    ts = int(datetime.fromisoformat(dt_m.group(1).replace("Z", "+00:00")).timestamp())
                except Exception:
                    ts = 0

        body_m = re.search(r'<div class="body"[^>]*>(.*?)</div>\s*(?:<div class="post_modified"|<br|</div>|$)', block, re.S)
        if not body_m:
            body_m = re.search(r'<div class="body"[^>]*>(.*?)</div>', block, re.S)
        com = body_m.group(1) if body_m else ""

        # Image inside block or pre_block
        img_src = ""
        img_name = ""
        files_region = block if 'class="post-image"' in block else pre_block
        im_m = re.search(r'<img[^>]*class="[^"]*post-image[^"]*"[^>]*src="([^"]+)"', files_region, re.I)
        if im_m:
            img_src = html_lib.unescape(im_m.group(1))
        fn_m = re.search(r'<span class="postfilename"[^>]*>(.*?)</span>', files_region, re.S | re.I)
        if fn_m:
            img_name = re.sub(r"\s+View Same.*$", "", html_lib.unescape(re.sub(r"<[^>]+>", "", fn_m.group(1)))).strip()

        found[pid] = {
            "name": name or "Anonymous",
            "trip": trip,
            "hid": hid,
            "time": ts,
            "com": com,
            "img_src": img_src,
            "imgName": img_name,
        }
    return found


def parse_4plebs_post(thread_html: str, pid: str, tid: str) -> dict | None:
    pat = re.compile(
        r'<article[^>]*\bid="' + re.escape(pid) + r'"[^>]*>(.*?)</article>',
        re.S | re.I,
    )
    m = pat.search(thread_html)
    if not m:
        return None
    block = m.group(1)

    author_m = re.search(r'<span class="post_author"[^>]*>(.*?)</span>', block, re.S)
    author = html_lib.unescape(re.sub(r"<[^>]+>", "", author_m.group(1))).strip() if author_m else "Anonymous"

    trip_m = re.search(r'<span class="post_tripcode"[^>]*>(.*?)</span>', block, re.S)
    trip = html_lib.unescape(re.sub(r"<[^>]+>", "", trip_m.group(1))).strip() if trip_m else ""

    hid_m = re.search(r'<span class="poster_hash"[^>]*>(.*?)</span>', block, re.S)
    hid = html_lib.unescape(re.sub(r"<[^>]+>", "", hid_m.group(1))).strip() if hid_m else ""
    if hid.startswith("ID:"):
        hid = hid[3:].strip()

    ts = 0
    time_m = re.search(r'<time[^>]*datetime="([^"]+)"', block)
    if time_m:
        try:
            dt = datetime.fromisoformat(time_m.group(1).replace("Z", "+00:00"))
            ts = int(dt.timestamp())
        except Exception:
            ts = 0

    text_m = re.search(r'<div class="text"[^>]*>(.*?)</div>', block, re.S)
    text = html_to_text(text_m.group(1)) if text_m else ""

    img_url = ""
    img_name = ""
    img_m = re.search(r'<img[^>]*class="[^"]*post_image[^"]*"[^>]*src="([^"]+)"', block, re.I)
    if not img_m:
        img_m = re.search(r'<div class="thread_image_box"[^>]*>.*?<img[^>]*src="([^"]+)"', block, re.S | re.I)
    if img_m:
        img_url = html_lib.unescape(img_m.group(1))
        if img_url.startswith("//"):
            img_url = "https:" + img_url
        elif img_url.startswith("/web/"):
            img_url = "https://web.archive.org" + img_url
    fn_m = re.search(r'class="post_file_filename"[^>]*>(.*?)</a>', block, re.S | re.I)
    if fn_m:
        img_name = html_lib.unescape(re.sub(r"<[^>]+>", "", fn_m.group(1))).strip()

    return {
        "id": pid,
        "a": author or "Anonymous",
        "tr": trip,
        "hid": hid,
        "t": ts,
        "u": f"https://archive.4plebs.org/pol/thread/{tid}/#{pid}",
        "x": text,
        "img_src": img_url,
        "imgName": img_name,
    }


def collect_known(arr, known_set):
    if not arr:
        return
    for r in arr:
        if r.get("id"):
            known_set.add(str(r["id"]))
        if r.get("r"):
            collect_known(r["r"], known_set)


def try_download_8kun_thumb(p: dict, bname: str, pid: str) -> tuple[str, str]:
    dest = MEDIA_DIR / f"{bname}-{pid}.webp"
    img_name = p.get("imgName") or ((p.get("filename") or pid) + str(p.get("ext") or ""))
    if dest.exists():
        return f"assets/trd/ref-media/{bname}-{pid}.webp", img_name

    candidates = []
    if p.get("img_src"):
        src = p["img_src"]
        if src.startswith("//"):
            src = "https:" + src
        candidates.append(src)
        if "media.8ch.net" in src:
            candidates.append(src.replace("media.8ch.net", "media.128ducks.com"))
            candidates.append(src.replace("media.8ch.net", "8kun.top"))
    tim = str(p.get("tim") or "")
    ext = str(p.get("ext") or "").lower()
    if tim and ext in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
        candidates.extend([
            f"https://media.128ducks.com/file_store/thumb/{tim}.jpg",
            f"https://media.128ducks.com/file_store/thumb/{tim}{ext}",
            f"https://8kun.top/file_store/thumb/{tim}.jpg",
            f"https://8kun.top/file_store/thumb/{tim}{ext}",
        ])
    for tu in candidates:
        st, ib, _ = fetch_bytes(tu, timeout=10)
        if st == 200 and ib and save_webp_thumb(ib, dest):
            return f"assets/trd/ref-media/{bname}-{pid}.webp", img_name
    return "", ""


def main():
    drops = parse_js_assign(DROPS_JS, "window.QDROPS=")
    drop_refs = parse_js_assign(REFS_JS, "window.TRD_DROP_REFS=")

    if CACHE_PATH.exists():
        cache = json.loads(CACHE_PATH.read_text("utf-8"))
    else:
        cache = {"threads": {}, "posts": {}}

    q_by_post = {}
    for d in drops:
        n, ts, board, bpath, url, text = d[0], d[1], d[2], d[3], d[4], d[5]
        m = re.search(r"#(\d+)$", str(url or ""))
        if m:
            q_by_post[f"{board}|{bpath}|{m.group(1)}"] = d

    total_body_mentions = 0
    unique_body_refs = set()
    unique_nested_refs = set()
    missing = {}

    for d in drops:
        n, ts, board, bpath, url, text = d[0], d[1], d[2], d[3], d[4], d[5]
        ref_list = drop_refs.get(str(n), [])
        known = set()
        collect_known(ref_list, known)

        for m in REF_RE.finditer(str(text or "")):
            total_body_mentions += 1
            pid = m.group(1)
            key = f"{board}|{bpath}|{pid}"
            unique_body_refs.add(key)
            if pid not in known and key not in missing:
                missing[key] = {
                    "kind": "body",
                    "dropN": n,
                    "board": board,
                    "boardPath": bpath,
                    "pid": pid,
                    "sourceUrl": str(url or ""),
                }

        for r in ref_list:
            src_u = str(r.get("u") or url or "")
            for m in REF_RE.finditer(str(r.get("x") or "")):
                pid = m.group(1)
                key = f"{board}|{bpath}|{pid}"
                unique_nested_refs.add(key)
                if pid not in known and key not in missing:
                    missing[key] = {
                        "kind": "nested",
                        "dropN": n,
                        "board": board,
                        "boardPath": bpath,
                        "pid": pid,
                        "sourceUrl": src_u,
                    }

    resolved_posts = {}
    qdrop_resolved = 0
    kun_threads = {}
    plebs_threads = {}
    other_missing = []

    for key, meta in missing.items():
        if key in q_by_post:
            qd = q_by_post[key]
            resolved_posts[key] = {
                "id": meta["pid"],
                "q": qd[0],
                "a": "Q",
                "t": qd[1],
                "u": qd[4],
                "x": qd[5] or "",
            }
            qdrop_resolved += 1
            continue

        cached_post = cache["posts"].get(key)
        # Re-attempt 8kun posts that previously failed only because .json returned HTML
        if cached_post and not cached_post.get("na"):
            continue

        u = meta["sourceUrl"]
        m_kun = re.search(r"(?:8kun\.top|8ch\.net)/+([a-z]+)/res/(\d+)", u, re.I)
        m_plebs = re.search(r"archive\.4plebs\.org/pol/thread/(\d+)", u, re.I)
        if m_kun and m_kun.group(1).lower() in ("qresearch", "cbts", "thestorm"):
            tk = (m_kun.group(1).lower(), m_kun.group(2))
            if cached_post and cache["threads"].get(f"8kun_html:{tk[0]}:{tk[1]}") is not None:
                continue
            kun_threads.setdefault(tk, []).append((key, meta))
        elif m_plebs:
            if cached_post:
                continue
            plebs_threads.setdefault(m_plebs.group(1), []).append((key, meta))
        else:
            if cached_post:
                continue
            other_missing.append((key, meta))

    print(f"To fetch via 8kun HTML fallback: {len(kun_threads)} threads", flush=True)
    fetched_kun = 0
    for (bname, tid), items in kun_threads.items():
        tkey = f"8kun_html:{bname}:{tid}"
        wanted = {meta["pid"] for _, meta in items}
        # First check if JSON cache already had posts
        existing = cache["threads"].get(f"8kun:{bname}:{tid}") or {}
        if not existing:
            url = f"https://8kun.top/{bname}/res/{tid}.html"
            st, body, _ = fetch_bytes(url, timeout=20)
            fetched_kun += 1
            if st == 200 and body and b'active_page = "thread"' in body:
                html_str = body.decode("utf-8", "ignore")
                existing = parse_8kun_html_posts(html_str, wanted)
            cache["threads"][tkey] = {"found": list(existing.keys())}
            if fetched_kun % 20 == 0:
                CACHE_PATH.write_text(json.dumps(cache), "utf-8")
                print(f"  [8kun html] {fetched_kun}/{len(kun_threads)} threads...", flush=True)
            time.sleep(0.15)
        else:
            cache["threads"][tkey] = {"found": [pid for pid in wanted if pid in existing]}

        for key, meta in items:
            pid = meta["pid"]
            p = existing.get(pid)
            post_url = f"https://8kun.top/{bname}/res/{tid}.html#{pid}"
            if p:
                rec = {
                    "id": pid,
                    "a": p.get("name") or "Anonymous",
                    "tr": p.get("trip") or "",
                    "hid": p.get("hid") or "",
                    "t": int(p.get("time") or 0),
                    "u": post_url,
                    "x": html_to_text(p.get("com", "")),
                }
                img_path, img_name = try_download_8kun_thumb(p, bname, pid)
                if img_path:
                    rec["img"] = img_path
                    if img_name:
                        rec["imgName"] = img_name
                cache["posts"][key] = rec
            else:
                cache["posts"][key] = {"id": pid, "u": post_url, "na": 1}

    CACHE_PATH.write_text(json.dumps(cache), "utf-8")
    print(f"Done 8kun HTML ({fetched_kun} threads fetched).", flush=True)

    # Assemble final compact output
    archive_resolved = 0
    failed_count = 0
    images_captured = 0
    out_posts = {}
    for key in missing:
        raw_rec = resolved_posts.get(key) or cache["posts"].get(key)
        if not raw_rec:
            continue
        clean = {}
        for k in ("id", "q", "a", "tr", "hid", "t", "u", "x", "img", "imgName", "na"):
            v = raw_rec.get(k)
            if v not in (None, "", 0):
                clean[k] = v
        if clean.get("a") == "Anonymous":
            del clean["a"]
        out_posts[key] = clean
        if clean.get("na"):
            failed_count += 1
        elif key not in resolved_posts:
            archive_resolved += 1
        if clean.get("img"):
            images_captured += 1

    payload = {
        "v": "20261231",
        "stats": {
            "dropsWithRefs": len({d[0] for d in drops if REF_RE.search(str(d[5] or ""))}),
            "bodyMentions": total_body_mentions,
            "uniqueBodyRefs": len(unique_body_refs),
            "uniqueNestedRefs": len(unique_nested_refs),
            "supplementaryTotal": len(out_posts),
            "resolvedFromLocalQ": qdrop_resolved,
            "resolvedFromArchives": archive_resolved,
            "unavailable": failed_count,
            "imagesCaptured": images_captured,
        },
        "posts": out_posts,
    }
    OUT_JSON.write_text(json.dumps(payload, separators=(",", ":")), "utf-8")
    size_kb = OUT_JSON.stat().st_size / 1024.0
    print("\n=== BUILD COMPLETE ===")
    print(json.dumps(payload["stats"], indent=2))
    print(f"Output: {OUT_JSON} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
