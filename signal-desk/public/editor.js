const STATUSES = ["reported claim", "what was said", "what changed", "verified", "watch", "what the records show"];
const state = { view: "list", draftId: null, doc: null, dirty: false, message: "" };

const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");

async function api(path, opts = {}) {
  const res = await fetch(path, { credentials: "same-origin", ...opts });
  if (res.status === 401) {
    app.innerHTML = `<div class="wrap"><h1>THE SIGNAL desk</h1><p>Sign in is required. Only the site owner can open this editor.</p></div>`;
    throw new Error("unauthorized");
  }
  const type = res.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "request failed");
    return data;
  }
  if (!res.ok) throw new Error("request failed");
  return res;
}

function setMsg(text) {
  state.message = text;
  const el = $(".status");
  if (el) el.textContent = text;
}

function bar(extra = "") {
  return `<div class="desk-bar">
    <strong>THE SIGNAL DESK</strong>
    <button type="button" data-act="list">Articles</button>
    ${extra}
    <div class="status">${escapeHtml(state.message || "")}</div>
  </div>`;
}

async function showList() {
  state.view = "list";
  const data = await api("/api/drafts");
  const drafts = data.drafts.filter((d) => d.status !== "published").map((d) => `<button class="list-card" data-open="${escapeHtml(d.id)}"><b>${escapeHtml(decodeHtml(d.headline || d.slug))}</b><small>draft · ${escapeHtml(d.slug)}</small></button>`).join("") || `<p class="hint">No drafts yet.</p>`;
  const pubs = data.published.map((d) => `<button class="list-card" data-live="${escapeHtml(d.slug)}"><b>${escapeHtml(decodeHtml(d.headline))}</b><small>published · ${escapeHtml(d.slug)}</small></button>`).join("");
  app.innerHTML = `${bar(`<button type="button" class="primary" data-act="new">New draft</button>`)}
    <div class="wrap"><h1>Drafts</h1>${drafts}<h1>Published</h1>${pubs}</div>`;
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

function decodeHtml(s) {
  return decodeEntities(s);
}

function mediaUrl(src) {
  if (!src) return "";
  const raw = String(src);
  if (/^\/api\/media\/[0-9a-f-]{36}$/i.test(raw)) return raw;
  if (/^\/newsroom\/[a-z0-9-]+\/(?:cite\/)?[A-Za-z0-9._-]+$/.test(raw)) return raw;
  if (raw.includes("..") || raw.startsWith("/") || raw.includes("\\")) return "";
  const slug = state.doc?.slug;
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "";
  return `/newsroom/${slug}/${raw.replace(/^\.\//, "")}`;
}

function sanitizeHtml(raw) {
  const allowed = new Set(["p", "br", "strong", "b", "em", "i", "a", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td"]);
  const src = String(raw || "");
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
      const href = decodeEntities((m[2].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i) || [])[2]
        || (m[2].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i) || [])[3]
        || (m[2].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i) || [])[4]
        || "");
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

function youtubeId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : "";
}

function embedPlayer(url) {
  const raw = String(url || "");
  const yt = youtubeId(raw);
  if (yt && /(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(raw)) {
    return `<iframe src="https://www.youtube-nocookie.com/embed/${escapeHtml(yt)}" title="YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  }
  if (/^https:\/\/(?:www\.)?archive\.org\/embed\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+$/i.test(raw)) {
    return `<iframe src="${escapeHtml(raw)}" title="Internet Archive video" allowfullscreen loading="lazy"></iframe>`;
  }
  return "";
}

function blockInner(block) {
  const t = block.type || "p";
  if (t === "p") return `<p class="editable" contenteditable="true" data-field="html">${sanitizeHtml(block.html || "")}</p>`;
  if (t === "h2" || t === "h3") return `<${t} class="editable" contenteditable="true" data-field="html">${sanitizeHtml(block.html || block.text || "")}</${t}>`;
  if (t === "quote") return `<blockquote class="editable" contenteditable="true" data-field="html">${sanitizeHtml(block.html || block.text || "")}</blockquote>`;
  if (t === "ul" || t === "ol") {
    const items = (block.items || [""]).map((it) => `<li class="editable" contenteditable="true">${sanitizeHtml(typeof it === "string" ? it : (it.html || ""))}</li>`).join("");
    return `<${t}>${items}</${t}>`;
  }
  if (t === "image" || t === "map" || t === "citation") {
    const src = mediaUrl(block.src || (block.screenshot ? (String(block.screenshot).includes("/") ? block.screenshot : "cite/" + block.screenshot) : ""));
    const klass = t === "map" ? "sig-map" : "ds-fig";
    return `<figure class="${klass}">${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt || "")}">` : `<p class="hint">Add a picture from the phone.</p>`}
      <figcaption class="editable" contenteditable="true" data-field="caption">${sanitizeHtml(block.caption_html || escapeHtml(decodeEntities(block.caption || "")))}</figcaption></figure>
      <div class="meta-row"><label>alt text</label><input data-field="alt" value="${escapeHtml(decodeEntities(block.alt || ""))}"><label>credit</label><input data-field="credit" value="${escapeHtml(decodeEntities(block.credit || ""))}"></div>`;
  }
  if (t === "video") {
    return `<figure class="ds-fig">${block.src ? `<video controls playsinline src="${escapeHtml(mediaUrl(block.src))}"></video>` : `<p class="hint">Add a video from the phone.</p>`}
      <figcaption class="editable" contenteditable="true" data-field="caption">${escapeHtml(decodeEntities(block.caption || ""))}</figcaption></figure>
      <div class="meta-row"><label>credit</label><input data-field="credit" value="${escapeHtml(decodeEntities(block.credit || ""))}"></div>`;
  }
  if (t === "embed") {
    const player = embedPlayer(block.url || "");
    return `<figure class="ds-fig sig-embed">${player || `<blockquote>${escapeHtml(block.caption || block.url || "embed")}</blockquote>`}
      <figcaption class="editable" contenteditable="true" data-field="caption">${escapeHtml(decodeEntities(block.caption || ""))}</figcaption></figure>
      <div class="meta-row"><label>link</label><input data-field="url" value="${escapeHtml(decodeEntities(block.url || ""))}"></div>`;
  }
  if (t === "table" || /^\s*<table[\s>]/i.test(block.html || "")) {
    return `<div class="ds-table-wrap editable" contenteditable="true" data-field="html">${sanitizeHtml(block.html || "")}</div>`;
  }
  return `<p class="editable" contenteditable="true" data-field="html">${sanitizeHtml(block.html || "")}</p>`;
}

function renderEditor() {
  const doc = state.doc;
  const heroSrc = mediaUrl(doc.hero?.preview_src || doc.hero?.src || "");
  const blocks = (doc.blocks || []).map((block, i) => `<div class="block" data-i="${i}" draggable="true">
      <div class="block-tools">
        <button type="button" data-move="-1">Up</button>
        <button type="button" data-move="1">Down</button>
        <button type="button" data-del="1">Delete</button>
      </div>
      ${blockInner(block)}
      <div class="insert-row"><button type="button" data-insert="${i + 1}">Insert below</button></div>
    </div>`).join("");
  app.innerHTML = `${bar(`
      <button type="button" data-act="save">Save</button>
      <button type="button" data-act="preview">Preview</button>
      <button type="button" class="primary" data-act="publish">Publish</button>
      ${state.doc && state.view === "edit" ? `<button type="button" data-act="unpublish">Unpublish</button>` : ""}
    `)}
    <main class="nr-room"><div class="nr-wrap"><article class="sheet">
      <p class="ear"><span>Breaking</span><span>${escapeHtml(doc.status || "reported claim")}</span></p>
      <p class="mast">THE SIGNAL</p>
      <h1 class="asis editable" contenteditable="true" id="headline">${escapeHtml(decodeEntities(doc.headline || ""))}</h1>
      <p class="byline">By The Rubber Duck™ · @TheRubberDuck79</p>
      <div class="story nodrop">
        <figure class="ds-hero hero-edit">${heroSrc ? `<img src="${escapeHtml(heroSrc)}" alt="${escapeHtml(doc.hero?.alt || "")}">` : `<p class="hint">Hero / share image</p>`}
          <figcaption>${escapeHtml(decodeEntities(doc.hero?.caption || "THE SIGNAL. graphic: The Rubber Duck newsroom."))}</figcaption></figure>
        <div class="meta-row">
          <label>hero / share image</label>
          <input type="file" accept="image/*" data-hero="1">
          <label>dek / summary</label>
          <textarea id="dek" rows="4">${escapeHtml(decodeEntities(doc.dek || ""))}</textarea>
          <label>status</label>
          <select id="status">${STATUSES.map((s) => `<option ${s === doc.status ? "selected" : ""}>${s}</option>`).join("")}</select>
          <label>slug</label>
          <input id="slug" value="${escapeHtml(doc.slug || "")}">
        </div>
        <p class="ds-dek" id="dek-live">${escapeHtml(decodeEntities(doc.dek || ""))}</p>
        <div class="insert-row"><button type="button" data-insert="0">Insert at top</button></div>
        <div id="blocks">${blocks}</div>
      </div>
    </article></div></main>
    <div class="insert-panel">
      <div class="insert-row">
        <button type="button" data-add="p">Paragraph</button>
        <button type="button" data-add="h2">Heading</button>
        <button type="button" data-add="quote">Quote</button>
        <button type="button" data-add="ul">List</button>
        <button type="button" data-add="image">Image</button>
        <button type="button" data-add="video">Video</button>
        <button type="button" data-add="embed">Embed</button>
        <button type="button" data-fmt="bold">Bold</button>
        <button type="button" data-fmt="italic">Italic</button>
        <button type="button" data-fmt="link">Link</button>
      </div>
    </div>`;
}

function collect() {
  const doc = state.doc;
  doc.headline = $("#headline")?.innerText || "";
  doc.dek = $("#dek")?.value || "";
  doc.status = $("#status")?.value || doc.status;
  doc.slug = $("#slug")?.value || doc.slug;
  document.querySelectorAll("#blocks .block").forEach((el) => {
    const i = Number(el.dataset.i);
    const block = doc.blocks[i];
    if (!block) return;
    const htmlEl = el.querySelector("[data-field=html]");
    if (htmlEl) block.html = htmlEl.innerHTML;
    const cap = el.querySelector("[data-field=caption]");
    if (cap) { block.caption = cap.innerText; block.caption_html = cap.innerHTML; }
    el.querySelectorAll("input[data-field]").forEach((inp) => { block[inp.dataset.field] = inp.value; });
    if (block.type === "ul" || block.type === "ol") {
      block.items = [...el.querySelectorAll("li")].map((li) => li.innerHTML);
    }
  });
  state.dirty = true;
}

async function openDraft(id) {
  const data = await api(`/api/drafts/${id}`);
  state.draftId = id;
  state.doc = data.doc;
  state.view = "edit";
  history.replaceState({}, "", `/edit/${id}`);
  renderEditor();
}

async function save() {
  collect();
  await api(`/api/drafts/${state.draftId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: state.doc }) });
  state.dirty = false;
  setMsg("Saved as a draft. Not live.");
}

async function uploadFile(file, draftId) {
  const res = await fetch(`/api/upload?draft=${encodeURIComponent(draftId)}&name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: { "content-type": file.type || "application/octet-stream" },
    body: file,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "upload failed");
  return data;
}

function insertBlock(at, type) {
  collect();
  const block = { type, html: "", caption: "", items: type === "ul" ? [""] : undefined };
  state.doc.blocks.splice(at, 0, block);
  renderEditor();
}

app.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) return;
  try {
    if (btn.dataset.act === "list") return showList();
    if (btn.dataset.act === "new") {
      const created = await api("/api/drafts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ headline: "", slug: "new-draft", blocks: [{ type: "p", html: "" }] }) });
      return openDraft(created.id);
    }
    if (btn.dataset.open) return openDraft(btn.dataset.open);
    if (btn.dataset.live) {
      const opened = await api(`/api/published/${btn.dataset.live}`, { method: "POST" });
      return openDraft(opened.id);
    }
    if (btn.dataset.act === "save") return save();
    if (btn.dataset.act === "preview") {
      collect();
      const res = await api("/api/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: state.doc }) });
      const html = await res.text();
      const w = window.open("", "signal-preview");
      w.document.write(html);
      w.document.close();
      return;
    }
    if (btn.dataset.act === "publish") {
      await save();
      setMsg("Publishing…");
      const startedRes = await fetch(`/api/drafts/${state.draftId}/publish`, { method: "POST", credentials: "same-origin" });
      if (startedRes.status === 401) throw new Error("unauthorized");
      const startedText = await startedRes.text();
      let result = {};
      for (const line of startedText.trim().split("\n")) {
        if (line.trim()) result = JSON.parse(line);
      }
      if (result.pending || (result.state !== "done" && result.status !== "published")) {
        for (let i = 0; i < 90; i++) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          result = await api(`/api/drafts/${state.draftId}/publish-status`);
          if (result.state === "done" || result.status === "published") break;
          if (result.state === "error" || result.state === "cancelled") throw new Error("publish failed");
        }
      }
      if (result.state !== "done" && result.status !== "published") throw new Error("publish failed");
      setMsg("Published at /newsroom/" + (result.slug || state.doc.slug) + "/");
      return;
    }
    if (btn.dataset.act === "unpublish") {
      if (!confirm("Unpublish this article?")) return;
      await api(`/api/drafts/${state.draftId}/unpublish`, { method: "POST" });
      setMsg("Unpublished.");
      return showList();
    }
    if (btn.dataset.move) {
      collect();
      const i = Number(btn.closest(".block").dataset.i);
      const j = i + Number(btn.dataset.move);
      if (j < 0 || j >= state.doc.blocks.length) return;
      const tmp = state.doc.blocks[i];
      state.doc.blocks[i] = state.doc.blocks[j];
      state.doc.blocks[j] = tmp;
      renderEditor();
      return;
    }
    if (btn.dataset.del) {
      collect();
      const i = Number(btn.closest(".block").dataset.i);
      state.doc.blocks.splice(i, 1);
      renderEditor();
      return;
    }
    if (btn.dataset.insert) {
      const type = prompt("Insert: paragraph, heading, quote, list, image, video, embed", "paragraph") || "paragraph";
      const map = { paragraph: "p", heading: "h2", quote: "quote", list: "ul", image: "image", video: "video", embed: "embed" };
      insertBlock(Number(btn.dataset.insert), map[type] || "p");
      return;
    }
    if (btn.dataset.add) {
      collect();
      insertBlock(state.doc.blocks.length, btn.dataset.add);
      return;
    }
    if (btn.dataset.fmt === "bold") document.execCommand("bold");
    if (btn.dataset.fmt === "italic") document.execCommand("italic");
    if (btn.dataset.fmt === "link") {
      const url = prompt("Link URL");
      if (url) document.execCommand("createLink", false, url);
    }
  } catch (err) {
    setMsg(err.message || String(err));
  }
});

app.addEventListener("change", async (ev) => {
  const input = ev.target;
  if (input.matches("input[type=file][data-hero]")) {
    const file = input.files[0];
    if (!file) return;
    const up = await uploadFile(file, state.draftId);
    state.doc.hero = state.doc.hero || {};
    state.doc.hero.src = up.url;
    state.doc.hero.preview_src = up.url;
    renderEditor();
    return;
  }
});

app.addEventListener("click", async (ev) => {
  const blockEl = ev.target.closest(".block");
  if (!blockEl || ev.target.closest("button")) return;
  const block = state.doc?.blocks?.[Number(blockEl.dataset.i)];
  if (!block) return;
  if ((block.type === "image" || block.type === "video" || block.type === "citation" || block.type === "map") && !block.src && ev.target.tagName !== "INPUT") {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = block.type === "video" ? "video/*" : "image/*";
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      const up = await uploadFile(file, state.draftId);
      block.src = up.url;
      renderEditor();
    };
    picker.click();
  }
});

let dragFrom = null;
app.addEventListener("dragstart", (ev) => {
  const block = ev.target.closest(".block");
  if (block) dragFrom = Number(block.dataset.i);
});
app.addEventListener("dragover", (ev) => { if (ev.target.closest(".block")) ev.preventDefault(); });
app.addEventListener("drop", (ev) => {
  const block = ev.target.closest(".block");
  if (!block || dragFrom == null) return;
  ev.preventDefault();
  collect();
  const to = Number(block.dataset.i);
  const [moved] = state.doc.blocks.splice(dragFrom, 1);
  state.doc.blocks.splice(to, 0, moved);
  dragFrom = null;
  renderEditor();
});

async function boot() {
  const m = location.pathname.match(/^\/edit\/([^/]+)/);
  if (m) return openDraft(m[1]);
  const live = new URLSearchParams(location.search).get("article");
  if (live) {
    const opened = await api(`/api/published/${live}`, { method: "POST" });
    return openDraft(opened.id);
  }
  return showList();
}

boot().catch((err) => setMsg(err.message));
