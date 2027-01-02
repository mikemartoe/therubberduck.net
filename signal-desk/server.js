import { createServer } from "node:http";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID, timingSafeEqual, createHmac } from "node:crypto";
import { sql } from "./lib/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 8788);
const SITE_REPO = "https://github.com/mikemartoe/therubberduck.net.git";
const CHECKOUT = process.env.SIGNAL_SITE_CHECKOUT || "/tmp/therubberduck-site";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function send(res, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body ?? "");
  res.writeHead(status, {
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(payload);
}

function json(res, status, obj) {
  send(res, status, JSON.stringify(obj), { "content-type": "application/json; charset=utf-8" });
}

async function readBody(req, limit = 80 * 1024 * 1024) {
  const chunks = [];
  let n = 0;
  for await (const chunk of req) {
    n += chunk.length;
    if (n > limit) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (aa.length !== bb.length) {
    timingSafeEqual(Buffer.alloc(32), Buffer.alloc(32));
    return false;
  }
  return timingSafeEqual(aa, bb);
}

async function getSecret(name) {
  const envName = name;
  if (process.env[envName]) return process.env[envName];
  const rows = await sql("select value from app_secrets where name = $1", [name]);
  if (rows[0]?.value) return rows[0].value;
  const value = randomBytes(32).toString("hex");
  await sql("insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing", [name, value]);
  const again = await sql("select value from app_secrets where name = $1", [name]);
  return again[0].value;
}

async function identityOf(req) {
  try {
    const mod = await import("./cursor/identity.js");
    return mod.getIdentity(req);
  } catch {
    return { verified: false, reason: "identity_unavailable" };
  }
}

async function authorized(req) {
  const ident = await identityOf(req);
  if (ident.verified) return { ok: true, via: "identity", ident };
  const draftToken = await getSecret("SIGNAL_DRAFT_TOKEN");
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ") && safeEqual(auth.slice(7), draftToken)) {
    return { ok: true, via: "draft-token" };
  }
  const cookie = String(req.headers.cookie || "");
  const m = cookie.match(/(?:^|; )trd_signal_desk=([^;]*)/);
  if (m) {
    const session = await getSecret("SIGNAL_SESSION_SECRET");
    const expect = createHmac("sha256", session).update("duck-editor-v1").digest("hex");
    if (safeEqual(decodeURIComponent(m[1]), expect)) return { ok: true, via: "session" };
  }
  // Local desk on this machine: the published private gate is not in front.
  if (!process.env.CURSOR_APP_ID && process.env.SIGNAL_DESK_LOCAL === "1") {
    return { ok: true, via: "local" };
  }
  return { ok: false };
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "article";
}

function safeSlug(slug) {
  const s = String(slug || "").trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) || s.length > 80) {
    const err = new Error("bad slug");
    err.status = 400;
    throw err;
  }
  return s;
}

const ALLOWED_UPLOADS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
]);

function sniffUpload(buf, declared) {
  const type = String(declared || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_UPLOADS.has(type)) return "";
  if (type === "image/jpeg" && buf[0] === 0xff && buf[1] === 0xd8) return type;
  if (type === "image/png" && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return type;
  if (type === "image/gif" && buf.slice(0, 3).toString() === "GIF") return type;
  if (type === "image/webp" && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return type;
  if ((type === "video/mp4" || type === "video/quicktime") && buf.slice(4, 8).toString() === "ftyp") return type;
  if (type === "video/webm" && buf[0] === 0x1a && buf[1] === 0x45) return type;
  return "";
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function decodeEntities(value) {
  let prev = String(value || "");
  for (let i = 0; i < 8; i++) {
    const next = prev
      .replace(/&nbsp;/gi, " ")
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;/g, "'")
      .replace(/&#x0*27;/gi, "'")
      .replace(/&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&amp;/gi, "&");
    if (next === prev) return prev;
    prev = next;
  }
  return prev;
}

function scrubHtml(value) {
  const allowed = new Set(["p", "br", "strong", "b", "em", "i", "a", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td"]);
  const src = String(value || "");
  let out = "";
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(src))) {
    if (m[3] != null) {
      out += escapeHtml(decodeEntities(m[3]));
      continue;
    }
    if (!m[1]) {
      out += "&lt;";
      continue;
    }
    const tag = m[1].toLowerCase();
    const closing = m[0].startsWith("</");
    if (!allowed.has(tag)) continue;
    if (tag === "br") {
      out += "<br>";
      continue;
    }
    if (closing) {
      out += `</${tag}>`;
      continue;
    }
    if (tag === "a") {
      const hrefMatch = m[2].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = decodeEntities(hrefMatch ? (hrefMatch[2] || hrefMatch[3] || hrefMatch[4] || "") : "");
      if (/^(https:\/\/|\/|#)/i.test(href) && !/javascript:/i.test(href)) {
        out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`;
      } else {
        out += "<a>";
      }
      continue;
    }
    out += `<${tag}>`;
  }
  return out;
}

function safeIso(value) {
  const s = String(value || "");
  return /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(s) ? s : "";
}

function safeHeroV(value) {
  const s = String(value || "ed1");
  return /^[A-Za-z0-9._-]{1,24}$/.test(s) ? s : "ed1";
}

function safeMediaRef(src) {
  const s = String(src || "");
  return /^(\/api\/media\/[0-9a-f-]{36}|(?:cite\/)?[A-Za-z0-9._-]+)$/i.test(s) ? s : "";
}

function plainField(value, max = 500) {
  return decodeEntities(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max);
}

const STATUSES = new Set(["reported claim", "what was said", "what changed", "verified", "watch", "what the records show"]);

function safeHttpsUrl(url) {
  try {
    const u = new URL(String(url || ""));
    return u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function sanitizeCite(cite) {
  const next = { ...(cite || {}) };
  next.outlet = plainField(next.outlet, 200);
  next.title = plainField(next.title, 400);
  next.published = plainField(next.published, 80);
  next.excerpt = plainField(next.excerpt || next.text || "", 2000);
  next.alt = plainField(next.alt, 300);
  next.url = safeHttpsUrl(next.url);
  if (next.screenshot) next.screenshot = safeMediaRef(next.screenshot);
  if (next.src) next.src = safeMediaRef(next.src);
  delete next.file;
  delete next.text;
  return next;
}

function safeDraftId(id) {
  const s = String(id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)) {
    const err = new Error("bad draft");
    err.status = 400;
    throw err;
  }
  return s;
}

function allowedEmbedUrl(url) {
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:") return "";
    const host = u.hostname.replace(/^www\./, "");
    const ok = new Set(["x.com", "twitter.com", "truthsocial.com", "youtube.com", "youtu.be", "youtube-nocookie.com", "rumble.com", "archive.org"]);
    if (!ok.has(host)) return "";
    if (host === "archive.org" && !u.pathname.startsWith("/embed/")) return "";
    return u.toString();
  } catch {
    return "";
  }
}

function sanitizeDoc(doc) {
  const clean = emptyDoc(doc || {});
  clean.slug = safeSlug(clean.slug || slugify(clean.headline) || "draft");
  delete clean.id;
  clean.headline = plainField(clean.headline, 300);
  clean.dek = plainField(clean.dek, 2000);
  clean.status = STATUSES.has(clean.status) ? clean.status : "reported claim";
  clean.article_published = safeIso(clean.article_published);
  clean.updated = safeIso(clean.updated);
  clean.hero_v = safeHeroV(clean.hero_v);
  clean.hero = { ...(clean.hero || {}) };
  clean.hero.src = safeMediaRef(clean.hero.src);
  clean.hero.preview_src = safeMediaRef(clean.hero.preview_src);
  clean.hero.alt = plainField(clean.hero.alt, 300);
  clean.hero.caption = plainField(clean.hero.caption, 500);
  delete clean.hero.file;
  clean.citations = (clean.citations || []).map(sanitizeCite);
  clean.blocks = (clean.blocks || []).map((block) => {
    const next = { ...block };
    if (next.html) next.html = scrubHtml(next.html);
    if (next.caption_html) next.caption_html = scrubHtml(next.caption_html);
    if (next.type === "embed") next.url = allowedEmbedUrl(next.url);
    else if (next.url) next.url = next.type === "citation" || next.type === "source" ? safeHttpsUrl(next.url) : allowedEmbedUrl(next.url);
    if (next.href && !/^https:\/\//i.test(next.href)) next.href = "";
    if (next.src) next.src = safeMediaRef(next.src);
    if (next.preview_src) next.preview_src = safeMediaRef(next.preview_src);
    if (next.screenshot) next.screenshot = safeMediaRef(next.screenshot);
    if (next.poster) next.poster = safeMediaRef(next.poster);
    if (next.outlet) next.outlet = plainField(next.outlet, 200);
    if (next.title) next.title = plainField(next.title, 400);
    if (next.published) next.published = plainField(next.published, 80);
    if (next.alt) next.alt = plainField(next.alt, 300);
    if (next.caption) next.caption = plainField(next.caption, 500);
    if (next.credit) next.credit = plainField(next.credit, 300);
    delete next.file;
    if (Array.isArray(next.items)) next.items = next.items.map((item) => scrubHtml(typeof item === "string" ? item : item?.html || ""));
    return next;
  });
  return clean;
}

function emptyDoc(partial = {}) {
  const headline = partial.headline || "";
  return {
    slug: partial.slug || slugify(headline) || "draft",
    headline,
    dek: partial.dek || "",
    status: partial.status || "reported claim",
    article_published: partial.article_published || "",
    updated: "",
    hero_v: partial.hero_v || "ed1",
    hero: partial.hero || { src: "", alt: "", caption: "" },
    blocks: partial.blocks || [{ type: "p", html: "" }],
    citations: partial.citations || [],
    kind: "breaking",
    ...partial,
  };
}

async function listPublished() {
  if (process.env.CURSOR_APP_ID) return listPublishedFromSite();
  const root = await siteRoot();
  const dir = path.join(root, "newsroom");
  const { readdir } = await import("node:fs/promises");
  const names = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const ent of names) {
    if (!ent.isDirectory()) continue;
    const index = path.join(dir, ent.name, "index.html");
    if (!existsSync(index)) continue;
    const html = await readFile(index, "utf8");
    const h1 = html.match(/<h1 class="asis">(.*?)<\/h1>/s);
    const published = html.match(/article:published_time" content="([^"]+)"/);
    const rawTitle = h1 ? h1[1].replace(/<[^>]+>/g, "") : ent.name;
    out.push({
      slug: ent.name,
      headline: rawTitle
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">"),
      published: published ? published[1] : "",
      editable: existsSync(path.join(dir, ent.name, "article.json")),
      live: true,
    });
  }
  out.sort((a, b) => String(b.published).localeCompare(String(a.published)));
  return out;
}

async function listPublishedFromSite() {
  const res = await fetch("https://therubberduck.net/newsroom.html", { headers: { "user-agent": "trd-signal-desk" } });
  if (!res.ok) return [];
  const html = await res.text();
  const out = [];
  const re = /<a class="np[^"]*" href="newsroom\/([^"/]+)\/" aria-label="([^"]*)"/g;
  let m;
  while ((m = re.exec(html))) {
    out.push({
      slug: m[1],
      headline: m[2].replace(/, [A-Z][a-z]+ \d{1,2}, \d{4}$/, ""),
      published: "",
      editable: true,
      live: true,
    });
  }
  return out;
}

async function loadPublishedDoc(slug) {
  slug = safeSlug(slug);
  const root = await siteRoot();
  const articleJson = path.join(root, "newsroom", slug, "article.json");
  if (existsSync(articleJson)) {
    return JSON.parse(await readFile(articleJson, "utf8"));
  }
  const extracted = await runPython([builderScript(), "extract", slug, "--out", `/tmp/extract-${slug}.json`], { SIGNAL_SITE_ROOT: root }, root);
  return JSON.parse(await readFile(`/tmp/extract-${slug}.json`, "utf8"));
}

function githubToken() {
  return (process.env.GITHUB_TOKEN || "").trim();
}

function gitAuthEnv() {
  const token = githubToken();
  if (!token) return process.env;
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: "AUTHORIZATION: bearer " + token,
  };
}

async function ensurePillow() {
  try {
    await runCmd("python3", ["-c", "from PIL import Image"]);
  } catch {
    await runCmd("python3", ["-m", "pip", "install", "--quiet", "pillow"]);
  }
}

function builderScript() {
  return path.join(__dirname, "builder", "newsroom-editor.py");
}

let checkoutReadyAt = 0;

async function siteRoot() {
  if (existsSync(path.join(LOCAL_ROOT, "newsroom", "breaking.json")) && !process.env.CURSOR_APP_ID) {
    return LOCAL_ROOT;
  }
  await syncCheckout(false);
  return CHECKOUT;
}

async function syncCheckout(force = false) {
  const fresh = existsSync(path.join(CHECKOUT, ".git")) && Date.now() - checkoutReadyAt < 60000;
  if (!force && fresh) {
    return CHECKOUT;
  }
  const env = gitAuthEnv();
  if (!existsSync(path.join(CHECKOUT, ".git"))) {
    await rm(CHECKOUT, { recursive: true, force: true });
    await runCmd("git", ["clone", "--depth", "1", "--branch", "main", SITE_REPO, CHECKOUT], { env });
  } else {
    await runCmd("git", ["fetch", "origin", "main"], { cwd: CHECKOUT, env });
    await runCmd("git", ["checkout", "-B", "main", "origin/main"], { cwd: CHECKOUT, env });
    await runCmd("git", ["reset", "--hard", "origin/main"], { cwd: CHECKOUT, env });
  }
  checkoutReadyAt = Date.now();
  return CHECKOUT;
}

function runCmd(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd || LOCAL_ROOT, env: opts.env || process.env });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} timed out`));
    }, opts.timeoutMs || 180000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error((err || out || `${cmd} exited ${code}`).replace(/bearer [A-Za-z0-9._-]+/gi, "bearer [redacted]")));
    });
  });
}

function runPython(args, extraEnv = {}, cwd = LOCAL_ROOT) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, { cwd, env: { ...process.env, ...extraEnv } });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(err || out || `python exited ${code}`));
    });
  });
}

async function materializeMedia(doc, draftId) {
  const mediaDir = path.join("/tmp", "signal-media", draftId);
  await mkdir(mediaDir, { recursive: true });
  const rows = await sql("select id, filename, content_type, bytes from media where draft_id = $1", [draftId]);
  for (const row of rows) {
    const buf = Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes);
    await writeFile(path.join(mediaDir, row.filename), buf);
  }
  const rewrite = (src) => {
    if (!src) return src;
    const m = String(src).match(/\/api\/media\/([^/?#]+)/);
    if (!m) return src;
    const hit = rows.find((r) => r.id === m[1]);
    return hit ? hit.filename : src;
  };
  if (doc.hero?.src) doc.hero.src = rewrite(doc.hero.src);
  for (const block of doc.blocks || []) {
    if (block.src) block.src = rewrite(block.src);
    if (block.screenshot) block.screenshot = rewrite(block.screenshot);
    if (block.poster) block.poster = rewrite(block.poster);
  }
  return mediaDir;
}

async function jobStillOpen(jobId) {
  const rows = await sql("select state from publish_jobs where id = $1", [jobId]);
  return rows[0]?.state === "running" || rows[0]?.state === "queued";
}

async function publishDraft(draft, action, jobId) {
  if (!jobId) {
    jobId = randomUUID();
    await sql(
      "insert into publish_jobs (id, draft_id, action, state) values ($1, $2, $3, 'running')",
      [jobId, draft.id, action],
    );
  } else {
    await sql("update publish_jobs set state = 'running', updated_at = now() where id = $1", [jobId]);
  }
  try {
    if (process.env.CURSOR_APP_ID) await syncCheckout(true);
    const root = await siteRoot();
    await ensurePillow();
    if (!(await jobStillOpen(jobId))) throw new Error("publish cancelled");
    if (action === "unpublish") {
      const slug = safeSlug(draft.slug);
      await runPython([builderScript(), "unpublish", slug], { SIGNAL_SITE_ROOT: root }, root);
      await sql("update drafts set status = 'draft', updated_at = now() where id = $1", [draft.id]);
      if (!(await jobStillOpen(jobId))) throw new Error("publish cancelled");
      const pushed = await gitCommit(root, `Unpublish THE SIGNAL article ${draft.slug}`);
      await sql("update publish_jobs set state = 'done', detail = $2, updated_at = now() where id = $1", [jobId, JSON.stringify(pushed)]);
      return { slug: draft.slug, unpublished: true, ...pushed };
    }
    const doc = sanitizeDoc(typeof draft.doc === "string" ? JSON.parse(draft.doc) : draft.doc);
    const mediaDir = await materializeMedia(doc, draft.id);
    const tmp = `/tmp/signal-publish-${draft.id}.json`;
    await writeFile(tmp, JSON.stringify(doc, null, 2));
    const out = await runPython([builderScript(), "publish", tmp, "--media", mediaDir], { SIGNAL_SITE_ROOT: root }, root);
    const line = out.trim().split("\n").filter(Boolean).pop();
    if (!(await jobStillOpen(jobId))) throw new Error("publish cancelled");
    await sql("update drafts set status = 'published', slug = $2, doc = $3::jsonb, updated_at = now() where id = $1", [
      draft.id,
      doc.slug,
      JSON.stringify(doc),
    ]);
    const pushed = await gitCommit(root, `Publish THE SIGNAL article ${doc.slug}`);
    await sql("update publish_jobs set state = 'done', detail = $2, updated_at = now() where id = $1", [jobId, out.trim()]);
    return { ...JSON.parse(line), ...pushed };
  } catch (error) {
    await sql("update publish_jobs set state = 'error', detail = $2, updated_at = now() where id = $1 and state <> 'cancelled'", [
      jobId,
      String(error.message || error),
    ]);
    throw error;
  }
}

let publishChain = Promise.resolve();

function withPublishLock(fn) {
  const run = publishChain.then(fn, fn);
  publishChain = run.catch(() => {});
  return run;
}

async function cancelOpenJobs(reason) {
  await sql(
    "update publish_jobs set state = 'cancelled', detail = $1, updated_at = now() where state in ('queued', 'running')",
    [reason],
  );
}

async function runOpenJob(draftId) {
  return withPublishLock(async () => {
    const jobs = await sql(
      "select id, action, state from publish_jobs where draft_id = $1 order by created_at desc limit 1",
      [draftId],
    );
    const job = jobs[0];
    if (!job || job.state === "done" || job.state === "error" || job.state === "cancelled") return job || null;
    const drafts = await sql("select * from drafts where id = $1", [draftId]);
    if (!drafts[0]) return job;
    try {
      await publishDraft(drafts[0], job.action, job.id);
    } catch (error) {
      console.error("publish failed", error.message || error);
    }
    const again = await sql("select state, detail from publish_jobs where id = $1", [job.id]);
    return again[0] || job;
  });
}

async function gitCommit(root, message) {
  const live = Boolean(process.env.CURSOR_APP_ID) || process.env.SIGNAL_GIT_PUBLISH === "1";
  if (!live) return { pushed: false, reason: "local publish only" };
  if (!githubToken()) throw new Error("GITHUB_TOKEN is required to publish to main");
  const env = gitAuthEnv();
  await runCmd("git", ["config", "user.name", "The Rubber Duck"], { cwd: root, env });
  await runCmd("git", ["config", "user.email", "noreply@therubberduck.net"], { cwd: root, env });
  await runCmd("git", ["add", "-A", "newsroom", "newsroom.html", "sitemaps", "llms.txt", "llms-full.txt", "sitemap.xml", "assets/search/site-index.json", "assets/search/site-index.v.json", "sw.js"], { cwd: root, env });
  const status = await runCmd("git", ["status", "--porcelain"], { cwd: root, env });
  if (!status.trim()) return { pushed: false, reason: "nothing to commit" };
  await runCmd("git", ["commit", "-m", message], { cwd: root, env });
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await runCmd("git", ["push", "origin", "HEAD:main"], { cwd: root, env });
      const sha = (await runCmd("git", ["rev-parse", "HEAD"], { cwd: root, env })).trim();
      return { pushed: true, sha };
    } catch (error) {
      if (attempt === 5) throw error;
      await runCmd("git", ["fetch", "origin", "main"], { cwd: root, env });
      await runCmd("git", ["pull", "--rebase", "origin", "main"], { cwd: root, env });
    }
  }
}

async function serveStatic(req, res, url) {
  let rel = url.pathname === "/" ? "/index.html" : url.pathname;
  if (rel === "/edit" || rel.startsWith("/edit/")) rel = "/index.html";
  const file = path.normalize(path.join(PUBLIC, rel));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, "forbidden");
  if (existsSync(file) && path.extname(file)) {
    const ext = path.extname(file);
    return send(res, 200, await readFile(file), { "content-type": MIME[ext] || "application/octet-stream" });
  }
  // Site assets for the live template preview.
  const root = await siteRoot();
  const siteFile = path.normalize(path.join(root, url.pathname));
  if ((siteFile === root || siteFile.startsWith(root + path.sep)) && existsSync(siteFile) && !siteFile.includes("signal-desk")) {
    const ext = path.extname(siteFile);
    return send(res, 200, await readFile(siteFile), { "content-type": MIME[ext] || "application/octet-stream" });
  }
  send(res, 404, "not found");
}

async function handleApi(req, res, url) {
  const auth = await authorized(req);
  if (url.pathname === "/api/health") return json(res, 200, { ok: true, github: Boolean(githubToken()) });
  if (url.pathname === "/api/session" && req.method === "GET") {
    return json(res, 200, { signedIn: auth.ok, via: auth.via || null });
  }
  if (!auth.ok) return json(res, 401, { error: "sign in required" });

  if (url.pathname === "/api/drafts" && req.method === "GET") {
    const drafts = await sql("select id, slug, status, doc, created_at, updated_at from drafts order by updated_at desc");
    let published = [];
    try {
      published = await listPublished();
    } catch {
      published = [];
    }
    return json(res, 200, {
      drafts: drafts.map((d) => {
        const doc = typeof d.doc === "string" ? JSON.parse(d.doc) : d.doc;
        return { id: d.id, slug: d.slug, status: d.status, headline: doc.headline || d.slug, updated_at: d.updated_at };
      }),
      published,
    });
  }

  if (url.pathname === "/api/drafts" && req.method === "POST") {
    const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8") || "{}");
    const count = await sql("select count(*)::int as n from drafts");
    if ((count[0]?.n || 0) >= 100) return json(res, 413, { error: "too many drafts" });
    const id = randomUUID();
    const doc = sanitizeDoc(body.doc || body);
    const slug = doc.slug;
    await sql(
      `insert into drafts (id, slug, status, doc) values ($1, $2, 'draft', $3::jsonb)`,
      [id, slug, JSON.stringify(doc)],
    );
    return json(res, 200, { id, slug, editor: `/edit/${id}`, doc });
  }

  const draftMatch = url.pathname.match(/^\/api\/drafts\/([^/]+)$/);
  if (draftMatch && req.method === "GET") {
    const draftId = safeDraftId(draftMatch[1]);
    const rows = await sql("select * from drafts where id = $1", [draftId]);
    if (!rows[0]) return json(res, 404, { error: "not found" });
    const stored = typeof rows[0].doc === "string" ? JSON.parse(rows[0].doc) : rows[0].doc;
    const doc = sanitizeDoc(stored);
    if (JSON.stringify(stored) !== JSON.stringify(doc)) {
      await sql("update drafts set slug = $2, doc = $3::jsonb, updated_at = now() where id = $1", [draftId, doc.slug, JSON.stringify(doc)]);
    }
    return json(res, 200, { id: rows[0].id, slug: rows[0].slug, status: rows[0].status, doc });
  }
  if (draftMatch && req.method === "PUT") {
    const draftId = safeDraftId(draftMatch[1]);
    const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8") || "{}");
    const doc = sanitizeDoc(body.doc || body);
    await sql("update drafts set slug = $2, doc = $3::jsonb, status = 'draft', updated_at = now() where id = $1", [
      draftId,
      doc.slug,
      JSON.stringify(doc),
    ]);
    return json(res, 200, { ok: true, id: draftMatch[1], saved: true });
  }

  const openPub = url.pathname.match(/^\/api\/published\/([^/]+)$/);
  if (openPub && (req.method === "GET" || req.method === "POST")) {
    const slug = safeSlug(decodeURIComponent(openPub[1]));
    const doc = sanitizeDoc(await loadPublishedDoc(slug));
    const existing = await sql("select id from drafts where slug = $1 order by updated_at desc limit 1", [slug]);
    if (req.method === "GET") {
      return json(res, 200, { id: existing[0]?.id || null, slug, status: "published", doc });
    }
    const id = existing[0]?.id || randomUUID();
    await sql(
      `insert into drafts (id, slug, status, doc) values ($1, $2, 'published', $3::jsonb)
       on conflict (id) do update set doc = excluded.doc, status = 'published', updated_at = now()`,
      [id, slug, JSON.stringify(doc)],
    );
    return json(res, 200, { id, slug, status: "published", doc, editor: `/edit/${id}` });
  }

  if (url.pathname === "/api/upload" && req.method === "POST") {
    const draftId = safeDraftId(url.searchParams.get("draft") || "");
    const draft = await sql("select id from drafts where id = $1", [draftId]);
    if (!draft[0]) return json(res, 404, { error: "not found" });
    const bytes = await readBody(req, 12 * 1024 * 1024);
    const contentType = sniffUpload(bytes, req.headers["content-type"]);
    if (!contentType) return json(res, 415, { error: "only photos and videos can be uploaded" });
    const usage = await sql(
      "select count(*)::int as n, coalesce(sum(octet_length(bytes)), 0)::bigint as bytes from media where draft_id = $1",
      [draftId],
    );
    if ((usage[0]?.n || 0) >= 40) return json(res, 413, { error: "too many files on this draft" });
    if (Number(usage[0]?.bytes || 0) + bytes.length > 60 * 1024 * 1024) {
      return json(res, 413, { error: "this draft already holds as many uploads as it can" });
    }
    const total = await sql("select coalesce(sum(octet_length(bytes)), 0)::bigint as bytes from media");
    if (Number(total[0]?.bytes || 0) + bytes.length > 200 * 1024 * 1024) {
      return json(res, 413, { error: "the desk is holding as many uploads as it can" });
    }
    const ext = ALLOWED_UPLOADS.get(contentType);
    const filename = `upload-${randomUUID()}.${ext}`;
    const id = randomUUID();
    await sql(
      "insert into media (id, draft_id, filename, content_type, bytes) values ($1, $2, $3, $4, $5)",
      [id, draftId, filename, contentType, bytes],
    );
    return json(res, 200, { id, url: `/api/media/${id}`, filename });
  }

  const mediaMatch = url.pathname.match(/^\/api\/media\/([^/]+)$/);
  if (mediaMatch && req.method === "GET") {
    const rows = await sql("select content_type, bytes from media where id = $1", [safeDraftId(mediaMatch[1])]);
    if (!rows[0]) return send(res, 404, "missing");
    const buf = Buffer.isBuffer(rows[0].bytes) ? rows[0].bytes : Buffer.from(rows[0].bytes);
    const type = ALLOWED_UPLOADS.has(rows[0].content_type) ? rows[0].content_type : "application/octet-stream";
    return send(res, 200, buf, {
      "content-type": type,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cache-Control": "private, max-age=60",
    });
  }

  const pubMatch = url.pathname.match(/^\/api\/drafts\/([^/]+)\/publish$/);
  if (pubMatch && req.method === "POST") {
    const rows = await sql("select * from drafts where id = $1", [safeDraftId(pubMatch[1])]);
    if (!rows[0]) return json(res, 404, { error: "not found" });
    const open = await sql(
      "select id from publish_jobs where draft_id = $1 and state in ('queued', 'running') order by created_at desc limit 1",
      [rows[0].id],
    );
    if (!open[0]) {
      await sql(
        "insert into publish_jobs (id, draft_id, action, state) values ($1, $2, 'publish', 'queued')",
        [randomUUID(), rows[0].id],
      );
    }
    // Finish the publish on this request, and keep writing so the host does not
    // drop a silent connection. A background task started after a 202 was being
    // frozen, which left the job stuck in running.
    res.writeHead(200, {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    });
    res.write(JSON.stringify({ pending: true, id: rows[0].id }) + "\n");
    const beat = setInterval(() => {
      if (!res.writableEnded) res.write(JSON.stringify({ pending: true }) + "\n");
    }, 4000);
    try {
      const job = await runOpenJob(rows[0].id);
      clearInterval(beat);
      const drafts = await sql("select status, slug from drafts where id = $1", [rows[0].id]);
      res.end(JSON.stringify({
        pending: false,
        state: job?.state || "error",
        status: drafts[0]?.status || "",
        slug: drafts[0]?.slug || rows[0].slug,
        error: job?.state === "done" ? "" : "publish failed",
      }) + "\n");
    } catch (error) {
      clearInterval(beat);
      res.end(JSON.stringify({ pending: false, state: "error", error: "publish failed" }) + "\n");
    }
    return;
  }
  const pubStatus = url.pathname.match(/^\/api\/drafts\/([^/]+)\/publish-status$/);
  if (pubStatus && req.method === "GET") {
    const draftId = safeDraftId(pubStatus[1]);
    const drafts = await sql("select status, slug from drafts where id = $1", [draftId]);
    if (!drafts[0]) return json(res, 404, { error: "not found" });
    let jobs = await sql("select state, detail from publish_jobs where draft_id = $1 order by created_at desc limit 1", [draftId]);
    if (jobs[0]?.state === "queued") jobs = [await runOpenJob(draftId)];
    return json(res, 200, {
      state: jobs[0]?.state || "idle",
      status: drafts[0].status,
      slug: drafts[0].slug,
      detail: jobs[0]?.state === "error" || jobs[0]?.state === "cancelled" ? "publish failed" : "",
    });
  }
  const unpubMatch = url.pathname.match(/^\/api\/drafts\/([^/]+)\/unpublish$/);
  if (unpubMatch && req.method === "POST") {
    const rows = await sql("select * from drafts where id = $1", [safeDraftId(unpubMatch[1])]);
    if (!rows[0]) return json(res, 404, { error: "not found" });
    const result = await publishDraft(rows[0], "unpublish");
    return json(res, 200, result);
  }

  if (url.pathname === "/api/preview" && req.method === "POST") {
    const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8") || "{}");
    const tmp = `/tmp/signal-preview-${randomUUID()}.json`;
    await writeFile(tmp, JSON.stringify(sanitizeDoc(body.doc || body)));
    const html = await runPython([path.join(__dirname, "builder", "newsroom-editor.py"), "render", tmp, "--preview"], {}, __dirname);
    return send(res, 200, html, { "content-type": "text/html; charset=utf-8" });
  }

  json(res, 404, { error: "not found" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (url.pathname.startsWith("/assets/") || url.pathname === "/favicon.ico" || url.pathname.startsWith("/favicon")) {
      return await serveStatic(req, res, url);
    }
    if (url.pathname.startsWith("/newsroom/")) {
      const auth = await authorized(req);
      if (!auth.ok) return send(res, 401, "sign in required", { "content-type": "text/plain; charset=utf-8" });
      return await serveStatic(req, res, url);
    }
    const auth = await authorized(req);
    if (!auth.ok && url.pathname !== "/health") {
      return send(res, 401, "sign in required", { "content-type": "text/plain; charset=utf-8" });
    }
    return await serveStatic(req, res, url);
  } catch (error) {
    const status = error.status || 500;
    const message = status >= 500 ? "request failed" : String(error.message || "request failed");
    json(res, status, { error: message });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`THE SIGNAL desk on http://127.0.0.1:${PORT}`);
  cancelOpenJobs("cancelled because the desk restarted before publish finished").catch((error) => {
    console.error("could not cancel unfinished publish jobs", error.message || error);
  });
});
