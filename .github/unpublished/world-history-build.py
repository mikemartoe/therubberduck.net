#!/usr/bin/env python3
"""Build World History Map assets and static country pages for The Exchange."""
from __future__ import annotations

import json
import math
import os
import re
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path("/tmp/world-map")
NE_COUNTRIES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"
NE_ADMIN1 = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson"

# Internal list. Not shown on the site.
HOLD = {"CU", "IR", "KP", "SY", "RU", "BY", "VE"}
HOLD_A3 = {"CUB", "IRN", "PRK", "SYR", "RUS", "BLR", "VEN"}
HOLD_REGIONS = {("UA-43", "Crimea"), ("UA-40", "Sevastopol"), ("UA-14", "Donets'k"), ("UA-09", "Luhans'k")}

SKIP_A3 = {"ATA"}  # Antarctica drawn, not a community page
WIDTH, HEIGHT = 1000.0, 520.0


def fetch(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1000:
        return
    urllib.request.urlretrieve(url, dest)


def slugify(name: str) -> str:
    s = unicodedata.normalize("NFKD", name)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def project(lon: float, lat: float) -> tuple[float, float]:
    x = (lon + 180.0) / 360.0 * WIDTH
    y = (90.0 - lat) / 180.0 * HEIGHT
    return x, y


def ring_path(ring: list) -> str:
    if len(ring) < 3:
        return ""
    parts = []
    prev = None
    for i, pt in enumerate(ring):
        lon, lat = float(pt[0]), float(pt[1])
        x, y = project(lon, lat)
        key = (round(x, 1), round(y, 1))
        if key == prev:
            continue
        cmd = "M" if not parts else "L"
        parts.append(f"{cmd}{key[0]:.1f},{key[1]:.1f}")
        prev = key
    if len(parts) < 3:
        return ""
    return "".join(parts) + "Z"


def geom_path(geom: dict) -> str:
    if not geom:
        return ""
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    rings = []
    if gtype == "Polygon":
        rings = coords
    elif gtype == "MultiPolygon":
        for poly in coords:
            rings.extend(poly)
    elif gtype == "GeometryCollection":
        return "".join(geom_path(g) for g in geom.get("geometries") or [])
    out = []
    for ring in rings:
        d = ring_path(ring)
        if d:
            out.append(d)
    return "".join(out)


def iso_of(props: dict) -> str:
    for key in ("ISO_A2_EH", "ISO_A2", "WB_A2"):
        val = str(props.get(key) or "").strip().upper()
        if val and val != "-99":
            return val
    return ""


def load_json(path: Path) -> dict:
    return json.loads(path.read_text())


def page_shell(*, title: str, description: str, canonical: str, robots: str, body: str, extra_head: str = "", current: str = "world") -> str:
    nav_world = ' aria-current="page"' if current == "world" else ""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{description}">
<meta name="robots" content="{robots}">
<meta name="theme-color" content="#000000">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Swap Exchange">
<link rel="manifest" href="/swap-shop/barter/manifest.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="{canonical}">
<link rel="alternate" hreflang="en" href="{canonical}">
<link rel="alternate" hreflang="x-default" href="{canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Rubber Duck™">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<link rel="icon" href="/favicon-duck-white.ico" sizes="any">
<link rel="stylesheet" href="/assets/swap-shop/barter/exchange.css?v=15">
<link rel="stylesheet" href="/assets/swap-shop/barter/exchange-desktop.css?v=8" media="(min-width:900px)">
<link rel="stylesheet" href="/assets/swap-shop/barter/world.css?v=1">
{extra_head}
</head>
<body class="rx" data-world="{current}">
<div class="rx-preview">CLOSED BETA · Peer-to-peer Exchange · Demand meets supply · No escrow</div>
<header class="rx-top">
<a class="rx-brand" href="/swap-shop/barter/"><img src="/assets/trd/img/duck-banner.webp" width="40" height="34" alt="Rubber Duck"><span><strong>Rubber Duck Swap Shop &amp; Exchange</strong><em>TRADE NOT COMMERCE</em></span></a>
<p class="rx-tagline">TRADE NOT COMMERCE</p>
<nav class="rx-desk-nav" aria-label="Exchange"><a href="/swap-shop/barter/">Browse</a><a href="/swap-shop/barter/have/">Have</a><a href="/swap-shop/barter/wanted/">Wanted</a><a href="/swap-shop/barter/post/">Post</a><a href="/swap-shop/barter/world/"{nav_world}>World</a><a href="/swap-shop/barter/chat/">Community</a><a href="/swap-shop/barter/messages/">Messages</a><a href="/swap-shop/barter/account/">Membership</a></nav>
<label class="rx-search"><input id="rx-q" type="search" placeholder="Search listings" aria-label="Search listings"></label>
</header>
<main class="rx-main">
{body}
</main>
<footer class="rx-legal">Proprietary concept of The Rubber Duck™</footer>
<nav class="rx-tabbar rx-tabbar-world" aria-label="App"><a href="/swap-shop/barter/"><span class="rx-ico">▣</span>Browse</a><a href="/swap-shop/barter/world/"{" aria-current=\"page\"" if current == "world" else ""}><span class="rx-ico">◎</span>World</a><a href="/swap-shop/barter/post/"><span class="rx-ico">＋</span>Post</a><a href="/swap-shop/barter/chat/"><span class="rx-ico">◉</span>Chat</a><a href="/swap-shop/barter/account/"><span class="rx-ico">☺</span>Account</a></nav>
<script src="/assets/trd/onair.js?v=20261230ns" defer data-trd-keep></script>
<script src="/assets/swap-shop/barter/onair-place.js?v=1" defer></script>
<script src="/assets/swap-shop/barter/api.js?v=1"></script>
<script src="/assets/swap-shop/barter/session.js?v=5"></script>
<script src="/assets/swap-shop/barter/world-countries.js?v=1"></script>
<script src="/assets/swap-shop/barter/world.js?v=1"></script>
</body>
</html>
"""


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    countries_path = CACHE / "ne_50m_admin_0_countries.geojson"
    admin1_path = CACHE / "ne_10m_admin_1.geojson"
    fetch(NE_COUNTRIES, countries_path)
    fetch(NE_ADMIN1, admin1_path)
    countries_geo = load_json(countries_path)
    admin1_geo = load_json(admin1_path)

    catalog = []
    svg_parts = [
        f'<svg class="wh-map" viewBox="0 0 {int(WIDTH)} {int(HEIGHT)}" role="img" aria-label="World map" xmlns="http://www.w3.org/2000/svg">',
        '<rect width="100%" height="100%" fill="#07080c"/>',
        '<g class="wh-land">',
    ]

    used_slugs = set()
    for feat in countries_geo["features"]:
        props = feat.get("properties") or {}
        name = str(props.get("NAME_EN") or props.get("NAME") or props.get("ADMIN") or "").strip()
        a3 = str(props.get("ADM0_A3") or "").strip().upper()
        iso = iso_of(props)
        d = geom_path(feat.get("geometry") or {})
        if not d or not name:
            continue
        held = iso in HOLD or a3 in HOLD_A3
        if a3 in SKIP_A3 or held:
            svg_parts.append(f'<path class="wh-plain" d="{d}" fill="#1a1c24" stroke="#2c2e38" stroke-width="0.4"/>')
            continue
        if not iso:
            svg_parts.append(f'<path class="wh-plain" d="{d}" fill="#1a1c24" stroke="#2c2e38" stroke-width="0.4"/>')
            continue
        slug = slugify(name)
        if slug in used_slugs:
            slug = f"{slug}-{iso.lower()}"
        used_slugs.add(slug)
        catalog.append({"iso": iso, "slug": slug, "name": name})
        href = f"/swap-shop/barter/history/{slug}/"
        svg_parts.append(
            f'<a href="{href}" class="wh-country" data-slug="{slug}" data-name="{name}">'
            f'<path d="{d}" fill="#242733" stroke="#8e929e" stroke-width="0.45"><title>{name}</title></path></a>'
        )

    # Overlay held regions as plain shapes on top of Ukraine.
    for feat in admin1_geo["features"]:
        props = feat.get("properties") or {}
        iso3166 = str(props.get("iso_3166_2") or "")
        name = str(props.get("name") or "")
        if (iso3166, name) not in HOLD_REGIONS and iso3166 not in {"UA-43", "UA-40", "UA-14", "UA-09"}:
            continue
        d = geom_path(feat.get("geometry") or {})
        if d:
            svg_parts.append(f'<path class="wh-plain" d="{d}" fill="#1a1c24" stroke="#2c2e38" stroke-width="0.4"/>')

    svg_parts.append("</g></svg>")
    catalog.sort(key=lambda c: c["name"].lower())

    assets = ROOT / "assets/swap-shop/barter"
    write(assets / "world-map.svg", "\n".join(svg_parts) + "\n")
    write(
        assets / "world-countries.js",
        "window.TRD_WORLD_COUNTRIES = " + json.dumps(catalog, ensure_ascii=False) + ";\n",
    )

    world_dir = ROOT / "swap-shop/barter/world"
    history_dir = ROOT / "swap-shop/barter/history"

    world_body = """
<section class="rx-hero">
<p class="rx-kicker">World</p>
<h1>World History Map</h1>
<p>People in each country share their own histories. Reading is open. Sharing uses The Exchange membership.</p>
</section>
<div class="wh-toolbar">
<label class="wh-search">Find a country<input id="wh-country-q" type="search" placeholder="Search countries" aria-label="Search countries"></label>
<label class="wh-lang">Language
<select id="wh-lang" aria-label="Language">
<option value="en" selected>English</option>
<option value="es">Español</option>
<option value="fr">Français</option>
<option value="ar">العربية</option>
</select>
</label>
</div>
<p class="rx-muted" id="wh-lang-note">Language switcher is a stub. Pages stay in English for now.</p>
<div id="wh-suggest" class="wh-suggest" hidden></div>
<div class="wh-map-wrap" id="wh-map"></div>
<p class="wh-actions"><a class="rx-btn primary" href="/swap-shop/barter/world/submit/">Share a history</a> <a class="rx-btn" href="/swap-shop/barter/signin/?next=/swap-shop/barter/world/submit/">Sign in</a></p>
<section class="rx-card">
<h2>How labels work</h2>
<p><span class="rx-badge">Sourced</span> The writer lists numbered sources.</p>
<p><span class="rx-badge">Personal account</span> This is the writer’s own account.</p>
<p><span class="rx-badge">Disputed</span> Other accounts disagree. Counter-accounts are linked.</p>
</section>
<div id="wh-country-list" class="wh-country-list"></div>
"""
    write(
        world_dir / "index.html",
        page_shell(
            title="World History Map | The Exchange | The Rubber Duck™",
            description="A global community map where people share histories from their countries. Read freely. Filter by Sourced, Personal account, and Disputed.",
            canonical="https://therubberduck.net/swap-shop/barter/world/",
            robots="noindex, nofollow",
            extra_head='<script type="application/ld+json">{"@context":"https://schema.org","@type":"CollectionPage","name":"World History Map","url":"https://therubberduck.net/swap-shop/barter/world/","isPartOf":{"@type":"WebSite","name":"The Exchange","url":"https://therubberduck.net/swap-shop/barter/"},"breadcrumb":{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"The Exchange","item":"https://therubberduck.net/swap-shop/barter/"},{"@type":"ListItem","position":2,"name":"World","item":"https://therubberduck.net/swap-shop/barter/world/"}]}}</script>',
            body=world_body,
        ),
    )

    submit_body = """
<section class="rx-hero"><p class="rx-kicker">World</p><h1>Share a history</h1><p>Members can submit a country history. A moderator reviews every entry before it is public.</p></section>
<div id="wh-submit"></div>
"""
    write(
        world_dir / "submit/index.html",
        page_shell(
            title="Share a history | World | The Exchange",
            description="Submit a country history to The Exchange World map. Moderator review is required.",
            canonical="https://therubberduck.net/swap-shop/barter/world/submit/",
            robots="noindex, nofollow",
            body=submit_body,
            current="submit",
        ),
    )

    story_body = """
<nav class="wh-crumbs" aria-label="Breadcrumb"><a href="/swap-shop/barter/">The Exchange</a> › <a href="/swap-shop/barter/world/">World</a> › <span id="wh-crumb-country">History</span></nav>
<div id="wh-story"></div>
"""
    write(
        world_dir / "story/index.html",
        page_shell(
            title="History entry | World | The Exchange",
            description="A community history entry from The Exchange World map.",
            canonical="https://therubberduck.net/swap-shop/barter/world/story/",
            robots="noindex, nofollow",
            body=story_body,
            current="story",
        ),
    )

    mod_body = """
<section class="rx-hero"><p class="rx-kicker">Owner admin</p><h1>World moderation</h1><p>Approve, send back, or reject history submissions. Reports stay in a private queue.</p></section>
<div id="wh-moderate"></div>
"""
    write(
        world_dir / "moderate/index.html",
        page_shell(
            title="World moderation | The Exchange",
            description="Private moderator queue for World history submissions and reports.",
            canonical="https://therubberduck.net/swap-shop/barter/world/moderate/",
            robots="noindex, nofollow",
            body=mod_body,
            current="moderate",
        ),
    )

    sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    sitemap.append("  <url><loc>https://therubberduck.net/swap-shop/barter/world/</loc><lastmod>2026-12-31</lastmod><xhtml:link rel=\"alternate\" hreflang=\"en\" href=\"https://therubberduck.net/swap-shop/barter/world/\"/><xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"https://therubberduck.net/swap-shop/barter/world/\"/></url>")

    for c in catalog:
        slug, name = c["slug"], c["name"]
        canonical = f"https://therubberduck.net/swap-shop/barter/history/{slug}/"
        title = f"{name} histories | World | The Exchange"
        desc = f"Community histories from {name}. Read Sourced, Personal account, and Disputed entries. No account needed to read."
        ld = {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "CollectionPage",
                    "name": f"{name} histories",
                    "url": canonical,
                    "description": desc,
                    "isPartOf": {"@type": "WebSite", "name": "The Exchange", "url": "https://therubberduck.net/swap-shop/barter/"},
                },
                {
                    "@type": "BreadcrumbList",
                    "itemListElement": [
                        {"@type": "ListItem", "position": 1, "name": "The Exchange", "item": "https://therubberduck.net/swap-shop/barter/"},
                        {"@type": "ListItem", "position": 2, "name": "World", "item": "https://therubberduck.net/swap-shop/barter/world/"},
                        {"@type": "ListItem", "position": 3, "name": name, "item": canonical},
                    ],
                },
            ],
        }
        body = f"""
<nav class="wh-crumbs" aria-label="Breadcrumb"><a href="/swap-shop/barter/">The Exchange</a> › <a href="/swap-shop/barter/world/">World</a> › <span>{name}</span></nav>
<section class="rx-hero"><p class="rx-kicker">World</p><h1>{name}</h1><p>Histories shared by people connected to {name}.</p></section>
<div class="rx-pills" id="wh-filters">
<a class="rx-pill" href="/swap-shop/barter/history/{slug}/" data-label="" aria-pressed="true">All</a>
<a class="rx-pill" href="/swap-shop/barter/history/{slug}/?label=sourced" data-label="sourced">Sourced</a>
<a class="rx-pill" href="/swap-shop/barter/history/{slug}/?label=personal" data-label="personal">Personal account</a>
<a class="rx-pill" href="/swap-shop/barter/history/{slug}/?label=disputed" data-label="disputed">Disputed</a>
</div>
<div id="wh-country" data-slug="{slug}" data-name="{name}"></div>
<p class="wh-actions"><a class="rx-btn primary" href="/swap-shop/barter/world/submit/?country={slug}">Share a history from {name}</a></p>
"""
        write(
            history_dir / slug / "index.html",
            page_shell(
                title=title,
                description=desc,
                canonical=canonical,
                robots="noindex, nofollow",
                extra_head=f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>',
                body=body,
                current="country",
            ),
        )
        sitemap.append(
            f'  <url><loc>{canonical}</loc><lastmod>2026-12-31</lastmod>'
            f'<xhtml:link rel="alternate" hreflang="en" href="{canonical}"/>'
            f'<xhtml:link rel="alternate" hreflang="x-default" href="{canonical}"/></url>'
        )

    sitemap.append("</urlset>\n")
    write(ROOT / "sitemaps/world.xml", "\n".join(sitemap))
    print(f"countries {len(catalog)}")
    print("wrote map, catalog, pages, sitemap")


if __name__ == "__main__":
    main()
