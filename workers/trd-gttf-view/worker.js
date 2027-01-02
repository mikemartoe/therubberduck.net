/* Allowlisted reader for the GTTF source viewer.
   GET /api/gttf-view?u=<exact source url>
   Only URLs in allowlist.js are fetched. */

import { ALLOWLIST } from "./allowlist.js";

const MAX_BYTES = 1_500_000;
const UA = "Mozilla/5.0 (compatible; therubberduck-gttf-view/1.0; +https://therubberduck.net/gttf/)";

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function isGov(url) {
  const host = hostOf(url);
  return host === "gov" || host.endsWith(".gov");
}

function isJtn(url) {
  const host = hostOf(url);
  return host === "justthenews.com" || host.endsWith(".justthenews.com");
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function decode(html) {
  return html
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function textOf(html) {
  return decode(html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim());
}

function meta(html, key) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, "i"));
  if (a) return decode(a[1]).trim();
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, "i"));
  return b ? decode(b[1]).trim() : "";
}

function headlineOf(html) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) {
    const title = textOf(h1[1]);
    if (title) return title;
  }
  return meta(html, "og:title") || textOf((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
}

function excerptOf(html) {
  const summary = html.match(/class="summary__paragraph"[^>]*>([\s\S]*?)<\/p>/i);
  if (summary) {
    const text = textOf(summary[1]);
    if (text.length > 40) return text.slice(0, 600);
  }
  const desc = meta(html, "og:description") || meta(html, "description");
  if (desc.length > 40) return desc.slice(0, 600);
  const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => textOf(m[1]));
  const chunks = [];
  for (const text of paras) {
    if (text.length < 60) continue;
    if (/^(by |updated:)/i.test(text)) continue;
    chunks.push(text);
    if (chunks.join(" ").length > 280) break;
  }
  return chunks.join(" ").slice(0, 600);
}

function youtubeId(url) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : "";
}

function articleBody(html) {
  const opened = html.match(/<div[^>]*class="[^"]*node__text--full-article[^"]*"[^>]*>/i);
  if (opened) {
    const start = opened.index;
    let end = html.length;
    for (const marker of ["node__text--dig-deeper", "</article>"]) {
      const found = html.indexOf(marker, start + opened[0].length);
      if (found >= 0) end = Math.min(end, found);
    }
    return html.slice(start, end);
  }
  const art = html.match(/<article[\s\S]*?<\/article>/i);
  let source = art ? art[0] : "";
  source = source.replace(/<!-- Default Player -->[\s\S]*?jtn-video[\s\S]*?<\/div>\s*<\/div>/i, " ");
  source = source.replace(/<[^>]+class="[^"]*(?:related|sidebar|playlist|product-carousel|jtn-video)[^"]*"[\s\S]*?<\/(?:div|aside|section)>/gi, " ");
  return source;
}

function videosOf(html) {
  html = articleBody(html);
  const videos = [];
  const seen = new Set();
  const add = (item) => {
    const key = item.embed || item.src || "";
    if (!key || seen.has(key)) return;
    seen.add(key);
    videos.push(item);
  };
  for (const m of html.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)) {
    const src = decode(m[1]);
    const yid = youtubeId(src);
    if (yid) add({ platform: "youtube", title: "YouTube video", embed: "https://www.youtube.com/embed/" + yid });
    const rumble = src.match(/rumble\.com\/embed\/(v[a-z0-9]+)/i);
    if (rumble) add({ platform: "rumble", title: "Rumble video", embed: "https://rumble.com/embed/" + rumble[1] + "/" });
    const vimeo = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeo) add({ platform: "vimeo", title: "Vimeo video", embed: "https://player.vimeo.com/video/" + vimeo[1] });
    if (/players\.brightcove\.net|bcove\.video|cdn\.jwplayer\.com|content\.jwplatform\.com/i.test(src)) {
      add({ platform: "player", title: "Video", embed: src });
    }
  }
  const blob = html.replace(/\\\//g, "/");
  const playlist = /\{"sources":\[\{"src":"(https:\/\/[^"]+rumble\.cloud\/[^"]+\.mp4[^"]*)","type":"video\/mp4"\}\],"poster":"([^"]*)","title":"((?:\\.|[^"\\])*)"/g;
  let hit;
  while ((hit = playlist.exec(blob))) {
    add({
      platform: "rumble",
      title: hit[3].replace(/\\u([0-9a-fA-F]{4})/g, (_, n) => String.fromCharCode(parseInt(n, 16))) || "Rumble video",
      src: hit[1].replace(/\\u0026/g, "&"),
      poster: hit[2]
    });
  }
  return videos;
}

function readableGov(html) {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");
  const main = cleaned.match(/<main[\s\S]*?<\/main>/i) || cleaned.match(/<article[\s\S]*?<\/article>/i);
  const source = main ? main[0] : cleaned;
  const blocks = [];
  for (const m of source.matchAll(/<(h1|h2|h3|p|li)[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = textOf(m[2]);
    if (text.length < 2) continue;
    blocks.push({ tag: m[1].toLowerCase(), text });
    if (blocks.length >= 80) break;
  }
  return blocks;
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
body{margin:0;background:#151B33;color:#F6F1E4;font:16px/1.45 Barlow,system-ui,sans-serif}
.wrap{padding:18px 18px 28px}
.copy{margin:0 0 12px;color:#E4C98A;font-size:13px}
h1{margin:0 0 10px;color:#E4C98A;font-size:24px;line-height:1.25}
h2,h3{color:#E4C98A}
p,li{margin:0 0 10px}
.video{margin:14px 0}
iframe,video{width:100%;aspect-ratio:16/9;border:0;background:#000}
.switch{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
button{border:1px solid #D0AF6C;background:#1C2444;color:#F6F1E4;padding:6px 8px;font:600 13px/1.2 Barlow,sans-serif}
</style></head><body><div class="wrap">${body}</div></body></html>`;
}

function videoBlock(videos) {
  if (!videos.length) return "";
  const first = videos[0];
  const player = first.embed
    ? `<iframe src="${escapeHtml(first.embed)}" title="${escapeHtml(first.title)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>`
    : `<video controls playsinline poster="${escapeHtml(first.poster || "")}" src="${escapeHtml(first.src || "")}"></video>`;
  const list = videos.length > 1
    ? `<div class="switch">${videos.map((v, i) => `<button type="button" data-i="${i}">${escapeHtml(v.title || ("video " + (i + 1)))}</button>`).join("")}</div>`
    : "";
  const data = escapeHtml(JSON.stringify(videos));
  return `<div class="video" id="player">${player}</div>${list}<script type="application/json" id="videos">${data}</script>
<script>
const videos = JSON.parse(document.getElementById("videos").textContent);
document.querySelectorAll(".switch button").forEach(btn => btn.addEventListener("click", () => {
  const v = videos[Number(btn.dataset.i)];
  const player = document.getElementById("player");
  player.innerHTML = v.embed
    ? '<iframe src="' + v.embed + '" title="' + (v.title || "video") + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>'
    : '<video controls playsinline poster="' + (v.poster || "") + '" src="' + (v.src || "") + '"></video>';
}));
</script>`;
}

async function readLimited(res) {
  const reader = res.body && res.body.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(Math.min(size, MAX_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.byteLength + offset > out.byteLength ? chunk.subarray(0, out.byteLength - offset) : chunk;
    out.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= out.byteLength) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(out);
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET") return htmlResponse(page("GTTF", "<p>Use GET.</p>"), 405);
    const target = url.searchParams.get("u") || "";
    if (!ALLOWLIST.has(target)) {
      return htmlResponse(page("Not allowed", "<p>That source is not on the GTTF allowlist.</p>"), 403);
    }
    if (/\.pdf($|\?)/i.test(target) || /\.zip($|\?)/i.test(target)) {
      return htmlResponse(page("File", "<p>This source is a file. Open it from the viewer window.</p>"), 415);
    }
    let upstream;
    try {
      upstream = await fetch(target, {
        headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml" },
        redirect: "follow"
      });
    } catch (err) {
      console.log(JSON.stringify({ event: "gttf_view_fetch_failed", host: hostOf(target) }));
      return htmlResponse(page("Unavailable", "<p>The source could not be fetched.</p>"), 502);
    }
    const ctype = upstream.headers.get("Content-Type") || "";
    if (!/html|text\/plain/i.test(ctype) && upstream.ok) {
      return htmlResponse(page("Unsupported", "<p>This source is not an HTML page.</p>"), 415);
    }
    const html = await readLimited(upstream);
    const domain = hostOf(target);
    if (isGov(target)) {
      const title = headlineOf(html) || domain;
      const blocks = readableGov(html);
      const body = `<p class="copy">copy of ${escapeHtml(domain)}</p>`
        + `<h1>${escapeHtml(title)}</h1>`
        + (blocks.length
          ? blocks.map(b => `<${b.tag === "h1" ? "h2" : b.tag}>${escapeHtml(b.text)}</${b.tag === "h1" ? "h2" : b.tag}>`).join("")
          : `<p>${escapeHtml(excerptOf(html) || "The page did not return readable text.")}</p>`);
      console.log(JSON.stringify({ event: "gttf_view_gov", host: domain, status: upstream.status }));
      return htmlResponse(page(title, body), upstream.ok ? 200 : 502);
    }
    const title = headlineOf(html) || domain;
    const excerpt = excerptOf(html);
    const videos = isJtn(target) || videosOf(html).length ? videosOf(html) : [];
    const body = `<p class="copy">${escapeHtml(domain)}</p><h1>${escapeHtml(title)}</h1>`
      + (excerpt ? `<p>${escapeHtml(excerpt)}</p>` : "")
      + videoBlock(videos);
    console.log(JSON.stringify({ event: "gttf_view_excerpt", host: domain, videos: videos.length, status: upstream.status }));
    return htmlResponse(page(title, body), upstream.ok || html ? 200 : 502);
  }
};
