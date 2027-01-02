(() => {
  "use strict";

  const STAGE_W = 3840;
  const STAGE_H = 2160;
  const MOVE_THRESHOLD = 9;     // px before a press becomes a pan (blocks tap)
  const LONG_PRESS_MS = 450;    // ms press longer than this blocks tap
  const PAN_COOLDOWN_MS = 320;  // ms after pan/wheel before taps are allowed
  const PINCH_COOLDOWN_MS = 350;// ms after pinch ends before taps are allowed
  const HOVER_DELAY_MS = 380;   // desktop hover delay before previewing card

  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function el(tag, cls, html, style) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    if (style) Object.assign(n.style, style);
    return n;
  }

  let DATA = null;
  const viewport = document.getElementById("viewport");
  const stage = document.getElementById("stage");
  const card = document.getElementById("info-card");
  const cardKicker = document.getElementById("card-kicker");
  const cardTitle = document.getElementById("card-title");
  const cardSummary = document.getElementById("card-summary");
  const cardConnection = document.getElementById("card-connection");
  const cardRelations = document.getElementById("card-relations");
  const cardLinks = document.getElementById("card-links");
  card.inert = true;
  const btnCopy = document.getElementById("btn-copy-link");
  const btnClose = document.getElementById("btn-close-card");
  const zoomReadout = document.getElementById("zoom-readout");
  const hintPill = document.getElementById("hint-pill");

  // Zoom / Pan state
  let scale = 1;
  let fitScale = 1;
  let tx = 0;
  let ty = 0;
  let minScale = 0.08;
  let maxScale = 2.0;

  // Card state
  let openItemId = null;
  let cardPinned = false;
  let hoverTimer = null;
  let closeHoverTimer = null;
  let lastTriggerEl = null;
  let suppressCardClickUntil = 0;

  // Gesture state
  const pointers = new Map();
  let gestureWasMultiTouch = false;
  let singleDown = null; // { id, startX, startY, lastX, lastY, startTime, moved, pointerType }
  let pinchStart = null; // { dist, midX, midY, scale, tx, ty }
  let cooldownUntil = 0;
  const stats = { tapsAccepted: 0, tapsRejectedMove: 0, tapsRejectedMulti: 0, tapsRejectedLong: 0, tapsRejectedCooldown: 0 };

  function hideHint() {
    if (hintPill && !hintPill.classList.contains("is-hidden")) {
      hintPill.classList.add("is-hidden");
    }
  }

  function applyTransform() {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const sw = STAGE_W * scale;
    const sh = STAGE_H * scale;
    const marginX = Math.min(vw * 0.65, 260);
    const marginY = Math.min(vh * 0.65, 200);

    if (sw <= vw) {
      tx = (vw - sw) / 2;
    } else {
      tx = Math.min(marginX, Math.max(vw - sw - marginX, tx));
    }
    if (sh <= vh) {
      ty = (vh - sh) / 2;
    } else {
      ty = Math.min(marginY, Math.max(vh - sh - marginY, ty));
    }

    stage.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(5)})`;
    const pct = Math.round((scale / fitScale) * 100);
    zoomReadout.textContent = pct + "%";
  }

  function computeFit() {
    const vw = viewport.clientWidth || window.innerWidth;
    const vh = viewport.clientHeight || window.innerHeight;
    fitScale = Math.min(vw / STAGE_W, vh / STAGE_H);
    minScale = fitScale * 0.9;
    maxScale = Math.max(1.8, fitScale * 9);
  }

  function resetView() {
    computeFit();
    scale = fitScale;
    tx = (viewport.clientWidth - STAGE_W * scale) / 2;
    ty = (viewport.clientHeight - STAGE_H * scale) / 2;
    applyTransform();
  }

  function zoomAt(newScale, cx, cy) {
    const clamped = Math.min(maxScale, Math.max(minScale, newScale));
    const ratio = clamped / scale;
    tx = cx - (cx - tx) * ratio;
    ty = cy - (cy - ty) * ratio;
    scale = clamped;
    applyTransform();
  }

  function makeInteractive(node, itemId) {
    if (!node || !DATA.items[itemId]) return node;
    node.dataset.itemId = itemId;
    node.setAttribute("tabindex", "0");
    node.setAttribute("role", "button");
    node.setAttribute("aria-haspopup", "dialog");
    node.setAttribute("aria-controls", "info-card");
    node.setAttribute("aria-label", DATA.items[itemId].title + " — open sources");
    return node;
  }

  function displayDate(s) {
    return String(s ?? "").replace(/[A-Z]+/g, w => w.length > 1 ? w[0] + w.slice(1).toLowerCase() : w);
  }

  function renderStage(d) {
    stage.innerHTML = "";
    document.getElementById("signal-status").textContent = "status as of " + displayDate(d.status_as_of);
    const add = (...a) => { const n = el(...a); stage.appendChild(n); return n; };

    add("div", "topbar");
    add("img", "abs seal", null).src = d.seal;
    add("img", "abs logo", null).src = d.logo;
    makeInteractive(add("div", "abs cond kicker", esc(d.kicker)), "header-kicker");
    makeInteractive(add("div", "abs cond headline", esc(d.headline)), "header-headline");
    makeInteractive(add("div", "abs subtitle", esc(d.subtitle)), "header-subtitle");
    add("div", "rule header");
    add("div", "rule thin sections");
    add("div", "abs cond colhead left", esc(d.columns.left));
    add("div", "abs cond colhead mid", esc(d.columns.middle));
    makeInteractive(add("div", "abs colnote", esc(d.columns.middle_note)), "col-middle-note");
    add("div", "abs cond colhead right", esc(d.columns.right));

    // Left column: PIAB / Nunes
    const o = d.oversight;
    add("div", "panel piab");
    add("div", "goldbar");
    const np = add("img", "photo nunes-photo"); np.src = o.photo; np.alt = o.name;
    makeInteractive(np, "nunes-chair");
    np.setAttribute("tabindex", "-1");
    np.setAttribute("aria-hidden", "true");
    np.removeAttribute("aria-label");
    makeInteractive(add("div", "abs cond piab-org", o.org_lines.map(esc).join("<br>")), "piab-org");
    makeInteractive(add("div", "abs piab-name", esc(o.name)), "nunes-chair");
    const nrole = makeInteractive(add("div", "abs piab-role", esc(o.role)), "nunes-chair");
    nrole.setAttribute("tabindex", "-1");
    nrole.setAttribute("aria-hidden", "true");
    add("div", "innerdiv piab-div1");
    makeInteractive(add("div", "abs piab-blurb", esc(o.blurb)), "piab-blurb");
    add("div", "innerdiv piab-div2");
    makeInteractive(add("div", "abs piab-note", esc(o.note)), "piab-note");

    // Left column: Mission & Safeguards
    const m = add("div", "panel mission");
    m.appendChild(el("h2", null, esc(d.mission.title)));
    const mu = el("ul", "bullets");
    d.mission.bullets.forEach((b, i) => {
      mu.appendChild(makeInteractive(el("li", null, esc(b)), "mission-" + (i + 1)));
    });
    m.appendChild(mu);

    // Middle column: Featured Post
    const postData = d.featured_post || d.latest_update;
    if (postData) {
      const p = add("div", "post" + (d.featured_post ? "" : " update"));
      if (postData.photo) { const av = el("img", "avatar"); av.src = postData.photo; av.alt = postData.author; p.appendChild(av); }
      if (!d.featured_post && postData.label) p.appendChild(el("div", "label", esc(postData.label)));
      p.appendChild(el("div", "author", esc(postData.author)));
      if (postData.handle) p.appendChild(el("div", "handle", esc(postData.handle)));
      p.appendChild(el("div", "text", esc(postData.text)));
      if (postData.retruths || postData.likes) {
        p.appendChild(el("div", "stats", "<b>" + esc(postData.retruths) + "</b> ReTruths&nbsp;&nbsp;&nbsp;<b>" + esc(postData.likes) + "</b> Likes"));
      }
      if (postData.date) p.appendChild(el("div", "date", esc(postData.date)));
      makeInteractive(p, "featured-post");
    }

    // Connectors & People
    const c1 = d.connectors && d.connectors.down;
    if (c1) makeInteractive(add("div", "connector conn1", '<span class="arrow down"></span>' + esc(c1)), "conn-down");
    person(d.counsel, "scharf", "counsel-scharf");
    const c2 = d.connectors && d.connectors.up;
    if (c2) makeInteractive(add("div", "connector conn2", '<span class="arrow up"></span>' + esc(c2)), "conn-up");
    person(d.chair, "chair", "chair-solomon");

    function person(p, cls, itemId) {
      if (!p) return;
      const n = add("div", "person " + cls + (p.sub ? " has-sub" : ""));
      if (p.photo) { const im = el("img"); im.src = p.photo; im.alt = p.name; n.appendChild(im); }
      const role = el("div", "role", esc(p.role));
      n.appendChild(role);
      const name = el("div", "name", esc(p.name));
      n.appendChild(name);
      requestAnimationFrame(() => { name.style.left = (p.name_left || (role.offsetLeft + role.offsetWidth + 36)) + "px"; });
      if (p.sub) n.appendChild(el("div", "sub", esc(p.sub)));
      n.appendChild(el("div", "desc", esc(p.description)));
      makeInteractive(n, itemId);
    }

    // Mandatory review process
    const rp = d.review_process;
    add("div", "proc-title", esc(rp.title));
    const boxIds = ["review-7days", "review-10days"];
    rp.boxes.forEach((b, i) => {
      const box = add("div", "days " + (i === 0 ? "a" : "b"));
      box.appendChild(el("div", "big", esc(b.days)));
      box.appendChild(el("div", "lbl", esc(b.label)));
      box.appendChild(el("div", "txt", esc(b.text)));
      makeInteractive(box, boxIds[i] || ("review-" + i));
    });
    makeInteractive(add("div", "outcome", "<b>" + esc(rp.outcome_label) + "</b> " + esc(rp.outcome)), "review-outcome");

    // Right column: Agencies
    const agencyIds = [
      "agency-war", "agency-justice", "agency-state", "agency-treasury",
      "agency-dhs", "agency-hhs", "agency-odni", "agency-cia", "agency-cos"
    ];
    const ag = add("div", "panel agencies");
    ag.appendChild(el("h2", null, esc(d.agencies.title)));
    const au = el("ul", "bullets");
    d.agencies.items.forEach((b, i) => {
      au.appendChild(makeInteractive(el("li", null, esc(b)), agencyIds[i]));
    });
    ag.appendChild(au);

    // Right column: Records under review
    const recIds = [
      "rec-weaponization", "rec-crossfire", "rec-foreign-interference",
      "rec-election-security", "rec-covid", "rec-waste-fraud", "rec-classified-fp"
    ];
    const rc = add("div", "panel records");
    rc.appendChild(el("h2", null, esc(d.records.title)));
    rc.appendChild(el("div", "sub", esc(d.records.subtitle)));
    const ru = el("ul", "bullets");
    d.records.items.forEach((b, i) => {
      const item = typeof b === "string" ? { text: b } : b;
      const tag = item.status ? ' <span class="tag ' + esc(item.status.toLowerCase()) + '">' + esc(item.status.toUpperCase()) + "</span>" : "";
      ru.appendChild(makeInteractive(el("li", null, esc(item.text) + tag), item.id || recIds[i]));
    });
    rc.appendChild(ru);

    // Timeline
    add("div", "rule timeline");
    add("div", "tl-title cond", esc(d.timeline_title || "TIMELINE"));
    makeInteractive(add("div", "tl-status", "STATUS AS OF " + esc(d.status_as_of)), "tl-status");
    add("div", "tl-line");
    const tlItems = d.timeline;
    const tlIds = ["tl-2026-05-12", "tl-2026-12-08", "tl-2026-12-19", "tl-2026-12-31", "tl-2027-01-28"];
    const x0 = 112, step = tlItems.length > 1 ? (3056 - 112) / Math.max(tlItems.length - 1, 1) : 0;
    const check = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="#0E1E2D" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    tlItems.forEach((t, i) => {
      const cx = x0 + step * i;
      const txPos = cx - 10;
      const state = t.state || "past";
      let dotCls = "tl-dot";
      if (state === "met") dotCls += " met";
      else if (state === "upcoming") dotCls += " upcoming";
      else if (t.accent === "mint" || state === "new") dotCls += " mint";
      add("div", dotCls, state === "met" ? check : null, { left: cx + "px" });
      const dateCls = "tl-date" + ((t.accent === "mint" || state === "upcoming" || state === "new") ? " mint" : "");
      const date = add("div", dateCls, esc(t.date), { left: txPos + "px" });
      if (state === "new") {
        const badge = add("div", "newbadge", "NEW");
        requestAnimationFrame(() => { badge.style.left = (txPos + date.offsetWidth + 8) + "px"; });
      }
      add("div", "tl-name", esc(t.title), { left: txPos + "px" });
      add("div", "tl-desc", esc(t.description), { left: (txPos + 1) + "px" });
      const tlId = t.id || tlIds[i];
      if (tlId && DATA.items[tlId]) {
        makeInteractive(add("div", "tl-hitbox", null, { left: (txPos - 14) + "px" }), tlId);
      }
    });

    // Footer & interactive source chips
    add("div", "rule thin footer-rule");
    add("div", "src-label", esc(d.sources_label || "SOURCES"));
    const srcWrap = add("div", "sources");
    const footerIds = ["src-wh-transparency", "src-memo", "src-piab", "src-trump-posts"];
    const srcChips = Array.isArray(d.source_links)
      ? d.source_links
      : String(d.sources || "").split(" • ").map((text, i) => ({ id: footerIds[i], text }));
    srcChips.forEach((sc, idx) => {
      if (idx > 0) srcWrap.appendChild(el("span", "src-sep", " • "));
      srcWrap.appendChild(makeInteractive(el("span", "src-chip", esc(sc.text)), sc.id));
    });
    add("div", "foot-left", esc(d.footer_left));
    add("div", "foot-right", esc(d.footer_right));
    buildList(d);
    document.body.dataset.ready = "1";
  }

  // === HIGHLIGHTING & CARD ===
  function clearHighlights() {
    stage.querySelectorAll(".is-active, .is-related").forEach(n => {
      n.classList.remove("is-active", "is-related");
    });
  }

  function openCard(itemId, { pin = true, triggerEl = null, updateHash = true, moveFocus = false } = {}) {
    const item = DATA.items[itemId];
    if (!item) return;

    openItemId = itemId;
    cardPinned = pin;
    if (triggerEl) lastTriggerEl = triggerEl;
    hideHint();

    clearHighlights();
    stage.querySelectorAll(`[data-item-id="${CSS.escape(itemId)}"]`).forEach(n => n.classList.add("is-active"));
    (item.relations || []).forEach(relId => {
      stage.querySelectorAll(`[data-item-id="${CSS.escape(relId)}"]`).forEach(n => n.classList.add("is-related"));
    });

    // Smart dock side on desktop: if the active element is on the right half of the viewport, dock card left!
    if (window.innerWidth > 640) {
      const target = triggerEl || stage.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`);
      if (target) {
        const rect = target.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        card.classList.toggle("dock-left", centerX > window.innerWidth * 0.55);
      } else {
        card.classList.remove("dock-left");
      }
    }

    cardKicker.textContent = item.category || "gttf";
    cardTitle.textContent = itemId === "tl-status" ? "status as of " + displayDate(DATA.status_as_of) : item.title;
    cardSummary.textContent = item.summary;
    cardConnection.textContent = item.connection;

    cardRelations.innerHTML = "";
    (item.relations || []).forEach(relId => {
      const rel = DATA.items[relId];
      if (!rel) return;
      const chip = el("button", "rel-chip", esc(rel.title));
      chip.type = "button";
      chip.addEventListener("click", e => {
        e.stopPropagation();
        openCard(relId, { pin: true });
      });
      cardRelations.appendChild(chip);
    });

    cardLinks.innerHTML = "";
    (item.links || []).forEach(lk => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.className = "source-link";
      a.href = lk.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      if (lk.screenshot || lk.image) a.dataset.screenshot = lk.screenshot || lk.image;
      const badge = el("span", "src-badge type-" + esc(lk.type || "gov"), esc((lk.type || "gov").toUpperCase()));
      const txt = el("span", "src-link-text");
      txt.appendChild(el("span", null, esc(lk.label)));
      if (lk.note) txt.appendChild(el("span", "src-link-note", esc(lk.note)));
      a.appendChild(badge);
      a.appendChild(txt);
      li.appendChild(a);
      cardLinks.appendChild(li);
    });

    btnCopy.textContent = "copy link";
    card.classList.add("is-open");
    card.setAttribute("aria-hidden", "false");
    card.inert = false;
    cardHoverLock = false;
    if (pin) { cancelHover(); triActive = false; }
    if (moveFocus) {
      if (triggerEl) lastTriggerEl = triggerEl;
      requestAnimationFrame(() => btnClose.focus({ preventScroll: true }));
    }

    if (updateHash && pin) {
      const newHash = "#item=" + encodeURIComponent(itemId);
      if (location.hash !== newHash) history.replaceState(null, "", newHash);
    }
  }

  function closeCard({ updateHash = true, restoreFocus = false } = {}) {
    if (!openItemId) return;
    const focusWasInside = card.contains(document.activeElement);
    openItemId = null;
    cardPinned = false;
    clearHighlights();
    card.classList.remove("is-open");
    card.setAttribute("aria-hidden", "true");
    closeShareMenu();
    card.inert = true;
    if ((restoreFocus || focusWasInside) && lastTriggerEl && document.contains(lastTriggerEl)) {
      lastTriggerEl.focus({ preventScroll: true });
    }
    if (updateHash && location.hash.startsWith("#item=")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  // === POINTER / GESTURE HANDLING ===
  let hoverTransit = false;
  let hoverTarget = undefined;
  function cancelHover() {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    if (closeHoverTimer) { clearTimeout(closeHoverTimer); closeHoverTimer = null; }
    hoverTransit = false;
    hoverTarget = undefined;
  }

  function getTwoPointers() {
    const arr = [...pointers.values()];
    return [arr[0], arr[1]];
  }

  function localPoint(e) {
    const r = viewport.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  viewport.addEventListener("pointerdown", e => {
    // Only handle primary mouse button or touch/pen
    if (e.pointerType === "mouse" && e.button !== 0) return;
    cancelHover();
    try { viewport.setPointerCapture?.(e.pointerId); } catch {}
    pointers.set(e.pointerId, localPoint(e));

    if (pointers.size >= 2) {
      gestureWasMultiTouch = true;
      singleDown = null;
      viewport.classList.add("is-panning");
      const [p1, p2] = getTwoPointers();
      pinchStart = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
        scale,
        tx,
        ty,
      };
      hideHint();
      return;
    }

    gestureWasMultiTouch = false;
    pinchStart = null;
    singleDown = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: performance.now(),
      moved: false,
      pointerType: e.pointerType,
      target: e.target,
    };
  });

  viewport.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, localPoint(e));

    if (pointers.size >= 2 && pinchStart) {
      const [p1, p2] = getTwoPointers();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const nextScale = Math.min(maxScale, Math.max(minScale, pinchStart.scale * (dist / pinchStart.dist)));
      const ratio = nextScale / pinchStart.scale;
      tx = midX - (pinchStart.midX - pinchStart.tx) * ratio;
      ty = midY - (pinchStart.midY - pinchStart.ty) * ratio;
      scale = nextScale;
      applyTransform();
      return;
    }

    if (singleDown && singleDown.id === e.pointerId && !gestureWasMultiTouch) {
      const totalDist = Math.hypot(e.clientX - singleDown.startX, e.clientY - singleDown.startY);
      if (!singleDown.moved && totalDist > MOVE_THRESHOLD) {
        singleDown.moved = true;
        viewport.classList.add("is-panning");
        hideHint();
      }
      if (singleDown.moved) {
        tx += e.clientX - singleDown.lastX;
        ty += e.clientY - singleDown.lastY;
        applyTransform();
      }
      singleDown.lastX = e.clientX;
      singleDown.lastY = e.clientY;
    }
  });

  function finishPointer(e, isCancel) {
    pointers.delete(e.pointerId);
    const now = performance.now();

    if (gestureWasMultiTouch) {
      if (pointers.size < 2) pinchStart = null;
      if (pointers.size === 0) {
        viewport.classList.remove("is-panning");
        cooldownUntil = now + PINCH_COOLDOWN_MS;
        stats.tapsRejectedMulti++;
        gestureWasMultiTouch = false;
      }
      return;
    }

    if (singleDown && singleDown.id === e.pointerId) {
      const d = singleDown;
      singleDown = null;
      viewport.classList.remove("is-panning");

      if (isCancel) return;
      if (d.moved) {
        cooldownUntil = now + PAN_COOLDOWN_MS;
        stats.tapsRejectedMove++;
        return;
      }
      const elapsed = now - d.startTime;
      if (elapsed >= LONG_PRESS_MS) {
        stats.tapsRejectedLong++;
        return;
      }
      if (now < cooldownUntil) {
        stats.tapsRejectedCooldown++;
        return;
      }

      // Clean single tap!
      const hit = (e.target && e.target.closest ? e.target.closest("[data-item-id]") : null)
               || (d.target && d.target.closest ? d.target.closest("[data-item-id]") : null);
      if (hit && hit.dataset.itemId) {
        stats.tapsAccepted++;
        openCard(hit.dataset.itemId, { pin: true, triggerEl: hit });
        // The browser sends a click after pointerup. The new card may now cover
        // this point, so that same tap must not activate anything inside it.
        suppressCardClickUntil = performance.now() + 400;
      } else {
        closeCard();
      }
    }
  }

  viewport.addEventListener("pointerup", e => finishPointer(e, false));

  window.addEventListener("click", e => {
    // Keyboard activation (detail 0) and later, deliberate clicks still work.
    if (e.detail !== 0 && performance.now() < suppressCardClickUntil &&
        e.target instanceof Node && card.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  viewport.addEventListener("pointercancel", e => finishPointer(e, true));

  // Wheel / trackpad zoom
  viewport.addEventListener("wheel", e => {
    e.preventDefault();
    cancelHover();
    hideHint();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const p = localPoint(e);
    zoomAt(scale * factor, p.x, p.y);
    cooldownUntil = performance.now() + PAN_COOLDOWN_MS;
  }, { passive: false });

  // Desktop hover preview (mouse only).
  // While the pointer travels from a line toward its preview card, the card stays open
  // and other lines crossed on the way are ignored. After a bounded pause, the preview
  // follows the line under the pointer, or closes if the pointer is on empty space.
  let triAnchor = null;
  let triActive = false;
  let lastMouse = null;
  let cardHoverLock = false;
  let bestCardDist = Infinity;
  let hoverDeadline = 0;
  let mouseOutside = false;
  const HOVER_GRACE_MS = 700;

  function cardRect() { return card.getBoundingClientRect(); }
  function sign(p1, p2, p3) { return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y); }
  function inTriangle(p, a, b, c) {
    const d1 = sign(p, a, b), d2 = sign(p, b, c), d3 = sign(p, c, a);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }
  function headingToCard(p) {
    if (!triActive || !triAnchor || !openItemId || cardPinned) return false;
    const r = cardRect();
    const corners = [
      { x: r.left - 6, y: r.top - 6 }, { x: r.right + 6, y: r.top - 6 },
      { x: r.left - 6, y: r.bottom + 6 }, { x: r.right + 6, y: r.bottom + 6 },
    ];
    for (let i = 0; i < corners.length; i++) {
      for (let j = i + 1; j < corners.length; j++) {
        if (inTriangle(p, triAnchor, corners[i], corners[j])) return true;
      }
    }
    return false;
  }

  function distanceToCard(p) {
    const r = cardRect();
    const dx = Math.max(r.left - p.x, 0, p.x - r.right);
    const dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
    return Math.hypot(dx, dy);
  }

  function stageItem(n) {
    if (!(n instanceof Element) || !stage.contains(n)) return null;
    return n.closest("[data-item-id]");
  }

  function setHoverSettle(delay) {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    if (closeHoverTimer) clearTimeout(closeHoverTimer);
    hoverDeadline = performance.now() + delay;
    closeHoverTimer = setTimeout(settleHover, delay);
  }

  function settleHover() {
    closeHoverTimer = null;
    if (cardPinned) { cancelHover(); triActive = false; return; }
    if (pointers.size > 0) { cancelHover(); triActive = false; return; }
    const wait = cooldownUntil - performance.now();
    if (wait > 0) { setHoverSettle(wait + 20); return; }

    hoverTransit = false;
    hoverTarget = undefined;
    triActive = false;
    const n = lastMouse && !mouseOutside ? document.elementFromPoint(lastMouse.x, lastMouse.y) : null;
    if (n && openItemId && card.contains(n)) {
      cardHoverLock = true;
      return;
    }
    const hit = stageItem(n);
    if (hit) {
      if (hit.dataset.itemId !== openItemId) {
        openCard(hit.dataset.itemId, { pin: false, triggerEl: hit, updateHash: false });
      }
    } else if (openItemId) {
      closeCard({ updateHash: false });
    }
  }

  function updateMouseHover(e) {
    if (e.pointerType !== "mouse" || !DATA) return;
    const previous = lastMouse;
    const moved = !previous || previous.x !== e.clientX || previous.y !== e.clientY;
    lastMouse = { x: e.clientX, y: e.clientY };
    mouseOutside = false;
    if (cardPinned || pointers.size > 0) return;

    const at = document.elementFromPoint(e.clientX, e.clientY);
    if (openItemId && at && card.contains(at)) {
      if (hoverTransit || closeHoverTimer || hoverTimer) cancelHover();
      triActive = false;
      cardHoverLock = true;
      return;
    }

    const hit = stageItem(at);
    const id = hit ? hit.dataset.itemId : null;

    if (openItemId && id === openItemId) {
      if (hoverTransit || closeHoverTimer || hoverTimer) cancelHover();
      triActive = false;
      return;
    }

    if (!openItemId && !hit) {
      if (hoverTransit || closeHoverTimer || hoverTimer) cancelHover();
      triActive = false;
      return;
    }

    if (!hoverTransit) {
      // Ignore synthetic boundary events that occur when a card opens or closes
      // under a stationary pointer, unless the pointer is entering a new line.
      if (e.type === "pointerout" && !moved) return;
      hoverTransit = true;
      hoverTarget = id;
      if (!openItemId) {
        triActive = false;
        setHoverSettle(HOVER_DELAY_MS);
      } else {
        triAnchor = previous || lastMouse;
        triActive = true;
        bestCardDist = distanceToCard(triAnchor);
        const toward = headingToCard(lastMouse);
        setHoverSettle(toward ? HOVER_GRACE_MS : (hit ? HOVER_DELAY_MS : 220));
      }
      return;
    }

    const changed = id !== hoverTarget;
    hoverTarget = id;

    if (!openItemId) {
      if (changed || !closeHoverTimer) setHoverSettle(HOVER_DELAY_MS);
      return;
    }

    if (!closeHoverTimer) setHoverSettle(HOVER_GRACE_MS);

    const dist = distanceToCard(lastMouse);
    if (headingToCard(lastMouse) && dist <= bestCardDist - 4) {
      bestCardDist = dist;
      setHoverSettle(HOVER_GRACE_MS);
      return;
    }

    if (changed) {
      // A neighboring line that is not on a path closer to the card should switch
      // after the usual hover delay.
      if (hit && distanceToCard(lastMouse) > distanceToCard(triAnchor) - 4) {
        setHoverSettle(HOVER_DELAY_MS);
      } else if (!headingToCard(lastMouse)) {
        setHoverSettle(hit ? HOVER_DELAY_MS : 220);
      }
    }
  }

  document.addEventListener("pointerover", updateMouseHover);
  document.addEventListener("pointermove", updateMouseHover);

  document.addEventListener("pointerout", e => {
    if (e.pointerType !== "mouse" || e.relatedTarget) return;
    mouseOutside = true;
    if (cardPinned) return;
    if (openItemId) {
      hoverTransit = true;
      hoverTarget = null;
      triActive = false;
      setHoverSettle(300);
    } else {
      cancelHover();
    }
  });

  card.addEventListener("pointerenter", e => {
    if (e.pointerType !== "mouse" && cardPinned) return;
    if (e.pointerType === "mouse") {
      triActive = false;
      cardHoverLock = true;
      cancelHover();
    }
  });
  card.addEventListener("pointerleave", e => {
    if (e.pointerType === "mouse" && !cardPinned && openItemId) {
      if (!closeHoverTimer) setHoverSettle(300);
    }
  });

  // Keyboard support
  stage.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      const hit = e.target.closest && e.target.closest("[data-item-id]");
      if (hit && hit.dataset.itemId) {
        e.preventDefault();
        openCard(hit.dataset.itemId, { pin: true, triggerEl: hit, moveFocus: true });
      }
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && closeTopSourceViewer()) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" && openItemId) {
      e.preventDefault();
      closeCard({ restoreFocus: true });
    }
  });

  // Toolbar controls
  document.getElementById("btn-zoom-in").addEventListener("click", () => {
    hideHint();
    zoomAt(scale * 1.3, viewport.clientWidth / 2, viewport.clientHeight / 2);
  });
  document.getElementById("btn-zoom-out").addEventListener("click", () => {
    hideHint();
    zoomAt(scale / 1.3, viewport.clientWidth / 2, viewport.clientHeight / 2);
  });
  document.getElementById("btn-reset").addEventListener("click", () => {
    hideHint();
    resetView();
  });

  btnClose.addEventListener("click", () => closeCard());

  btnCopy.addEventListener("click", async () => {
    if (!openItemId) return;
    const url = location.origin && location.origin !== "null"
      ? location.origin + location.pathname + "#item=" + encodeURIComponent(openItemId)
      : location.href.split("#")[0] + "#item=" + encodeURIComponent(openItemId);
    try {
      await navigator.clipboard.writeText(url);
      btnCopy.textContent = "copied!";
      setTimeout(() => { btnCopy.textContent = "copy link"; }, 1600);
    } catch {
      btnCopy.textContent = "link in url";
      setTimeout(() => { btnCopy.textContent = "copy link"; }, 1600);
    }
  });

  function relayoutView() {
    const wasFit = Math.abs(scale - fitScale) < 0.01;
    computeFit();
    if (wasFit) {
      resetView();
    } else {
      scale = Math.min(maxScale, Math.max(minScale, scale));
      applyTransform();
    }
  }
  window.addEventListener("resize", relayoutView);

  // Measure controls added by the site, and fit the page to the visible browser area.
  (() => {
    const root = document.documentElement;
    const bar = document.getElementById("signal-bar");
    let previous = "";
    let observedApp = null;
    const resized = typeof ResizeObserver === "function" ? new ResizeObserver(() => syncLayout()) : null;
    function syncLayout() {
      const app = document.querySelector("body > .trd-appnav");
      const appH = app ? Math.ceil(app.getBoundingClientRect().height) : 0;
      root.style.setProperty("--app-nav-h", appH + "px");
      if (app) root.style.setProperty("--header-safe-top", "0px");
      else root.style.removeProperty("--header-safe-top");
      if (app !== observedApp && resized) {
        if (observedApp) resized.unobserve(observedApp);
        if (app) resized.observe(app);
        observedApp = app;
      }
      const vv = window.visualViewport;
      let covered = 0;
      if (vv && Math.abs(vv.scale - 1) < 0.01) {
        const diff = window.innerHeight - vv.height - vv.offsetTop;
        if (diff > 1) covered = Math.ceil(diff);
      }
      root.style.setProperty("--browser-bottom", covered + "px");
      const now = [viewport.clientWidth, viewport.clientHeight, viewport.getBoundingClientRect().top].join(",");
      if (previous && now !== previous && DATA && document.body.dataset.ready === "1") relayoutView();
      previous = now;
    }
    if (resized) {
      resized.observe(viewport);
      resized.observe(bar);
    }
    new MutationObserver(syncLayout).observe(document.body, { childList: true });
    window.addEventListener("resize", syncLayout);
    window.addEventListener("load", syncLayout);
    window.addEventListener("pageshow", syncLayout);
    document.addEventListener("DOMContentLoaded", syncLayout);
    document.addEventListener("trdfloat:page", syncLayout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncLayout);
      window.visualViewport.addEventListener("scroll", syncLayout);
    }
    syncLayout();
  })();

  window.addEventListener("hashchange", () => {
    const m = location.hash.match(/^#item=(.+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (DATA && DATA.items[id]) openCard(id, { pin: true, updateHash: false });
    }
  });

  // Debug handle for automated gesture tests
  window.__GTTF_DEBUG__ = {
    getState: () => ({ scale, fitScale, tx, ty, openItemId, cardPinned, cooldownUntil, stats: { ...stats } }),
    openCard: (id) => openCard(id, { pin: true }),
    closeCard: () => closeCard(),
    zoomAt: (s, x, y) => zoomAt(s, x, y),
    resetView: () => resetView(),
  };


  // === PHONE SECTIONS, LIST VIEW, SHARE ===
  const SECTIONS = {
    header:    { x: 0,    y: 0,    w: 3840, h: 320 },
    oversight: { x: 60,   y: 325,  w: 1050, h: 1370 },
    chain:     { x: 1100, y: 325,  w: 1630, h: 1370 },
    agencies:  { x: 2700, y: 325,  w: 1080, h: 1370 },
    timeline:  { x: 0,    y: 1690, w: 3840, h: 470 },
  };
  let currentSection = null;

  function zoomToSection(name) {
    const sec = SECTIONS[name];
    if (!sec) return;
    computeFit();
    const vw = viewport.clientWidth, vh = viewport.clientHeight;
    const pad = 12;
    let s = (vw - pad * 2) / sec.w;
    // wide sections (header, timeline) span the full graphic: zoom in to a readable size and start at the left
    if (window.innerWidth <= 720) s = Math.max(s, fitScale * 3.3);
    s = Math.min(maxScale, Math.max(minScale, s));
    scale = s;
    tx = sec.w * s > vw - pad * 2 ? pad - sec.x * s : pad - sec.x * s + (vw - pad * 2 - sec.w * s) / 2;
    const secH = sec.h * s;
    ty = secH < vh ? (vh - secH) / 2 - sec.y * s : pad - sec.y * s;
    applyTransform();
    currentSection = name;
    document.querySelectorAll("#section-nav [data-section]").forEach(b => {
      b.setAttribute("aria-pressed", b.dataset.section === name ? "true" : "false");
    });
    hideHint();
  }

  function showWholeGraphic() {
    resetView();
    currentSection = null;
    document.querySelectorAll("#section-nav [data-section]").forEach(b => b.setAttribute("aria-pressed", "false"));
  }

  const LIST_GROUPS = [
    ["header", "header", ["header-kicker", "header-headline", "header-subtitle"]],
    ["oversight", "intelligence oversight & mission", ["piab-org", "nunes-chair", "piab-blurb", "piab-note", "mission-1", "mission-2", "mission-3", "mission-4"]],
    ["chain", "chain of authority & reporting", ["col-middle-note", "featured-post", "conn-down", "counsel-scharf", "conn-up", "chair-solomon", "review-7days", "review-10days", "review-outcome"]],
    ["agencies", "agencies & review priorities", ["agency-war", "agency-justice", "agency-state", "agency-treasury", "agency-dhs", "agency-hhs", "agency-odni", "agency-cia", "agency-cos", "rec-weaponization", "rec-crossfire", "rec-foreign-interference", "rec-election-security", "rec-covid", "rec-waste-fraud", "rec-classified-fp"]],
    ["timeline", "timeline & sources", ["tl-status", "tl-2026-05-12", "tl-2026-12-08", "tl-2026-12-19", "tl-2026-12-31", "tl-2027-01-28", "src-wh-transparency", "src-memo", "src-piab", "src-trump-posts"]],
  ];

  function buildList(d) {
    const list = document.getElementById("list-view");
    if (!list) return;
    list.innerHTML = "";
    const intro = el("p", "list-intro", "every line of the graphic, in plain text. tap any line to open its source card.");
    list.appendChild(intro);
    const placed = new Set();
    for (const [, label, ids] of LIST_GROUPS) {
      const h = el("h2", "list-group", esc(label));
      list.appendChild(h);
      for (const id of ids) {
        const it = d.items[id];
        if (!it) continue;
        placed.add(id);
        list.appendChild(listRow(id, it));
      }
    }
    const rest = Object.keys(d.items).filter(id => !placed.has(id));
    if (rest.length) {
      list.appendChild(el("h2", "list-group", "more"));
      rest.forEach(id => list.appendChild(listRow(id, d.items[id])));
    }
  }

  function listRow(id, it) {
    const b = el("button", "list-row");
    b.type = "button";
    b.dataset.listItem = id;
    b.setAttribute("aria-haspopup", "dialog");
    b.setAttribute("aria-controls", "info-card");
    b.appendChild(el("span", "list-row-title", esc(it.title)));
    b.appendChild(el("span", "list-row-sum", esc(it.summary)));
    const n = (it.links || []).length;
    b.appendChild(el("span", "list-row-count", n + (n === 1 ? " source" : " sources")));
    return b;
  }

  let listOpen = false;
  function setListView(on) {
    listOpen = on;
    const list = document.getElementById("list-view");
    const btn = document.getElementById("btn-list-view");
    list.hidden = !on;
    document.body.classList.toggle("list-open", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = on ? "graphic view" : "list view";
    if (on) list.scrollTop = 0;
  }

  document.getElementById("list-view").addEventListener("click", e => {
    const row = e.target.closest("[data-list-item]");
    if (!row) return;
    openCard(row.dataset.listItem, { pin: true, triggerEl: row, moveFocus: e.detail === 0 });
  });
  document.getElementById("btn-list-view").addEventListener("click", () => setListView(!listOpen));
  document.getElementById("section-nav").addEventListener("click", e => {
    const b = e.target.closest("[data-section]");
    if (!b) return;
    if (listOpen) setListView(false);
    if (b.dataset.section === "all") showWholeGraphic();
    else zoomToSection(b.dataset.section);
  });

  // Pan a keyboard-focused line into view when zoomed in
  function panToElement(node) {
    if (!node || listOpen) return;
    const vr = viewport.getBoundingClientRect();
    const r = node.getBoundingClientRect();
    const margin = 24;
    const visible = r.left >= vr.left + margin && r.right <= vr.right - margin && r.top >= vr.top + margin && r.bottom <= vr.bottom - margin;
    if (visible) return;
    const cx = (r.left + r.right) / 2 - vr.left;
    const cy = (r.top + r.bottom) / 2 - vr.top;
    tx += vr.width / 2 - cx;
    // leave room for the phone card at the bottom: aim a bit above center
    ty += vr.height * (window.innerWidth <= 720 ? 0.32 : 0.5) - cy;
    applyTransform();
  }
  stage.addEventListener("focusin", e => {
    const hit = e.target.closest && e.target.closest("[data-item-id]");
    if (!hit) return;
    if (!hit.matches(":focus-visible")) return;
    panToElement(hit);
  });

  // Share
  const btnShare = document.getElementById("btn-share");
  const shareMenu = document.getElementById("share-menu");
  function shareUrl() { return "https://therubberduck.net/gttf/"; }
  function closeShareMenu() {
    if (shareMenu && !shareMenu.hidden) {
      shareMenu.hidden = true;
      btnShare.setAttribute("aria-expanded", "false");
    }
  }
  function openShareMenu() {
    const u = encodeURIComponent(shareUrl());
    const t = encodeURIComponent(document.title);
    document.getElementById("share-facebook").href = "https://www.facebook.com/sharer/sharer.php?u=" + u;
    document.getElementById("share-x").href = "https://x.com/intent/post?url=" + u + "&text=" + t;
    shareMenu.hidden = false;
    btnShare.setAttribute("aria-expanded", "true");
    document.getElementById("share-facebook").focus({ preventScroll: true });
  }
  btnShare.addEventListener("click", async e => {
    e.stopPropagation();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: document.title, url: shareUrl() });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    if (shareMenu.hidden) openShareMenu(); else closeShareMenu();
  });
  document.getElementById("share-copy").addEventListener("click", async () => {
    const btn = document.getElementById("share-copy");
    try {
      await navigator.clipboard.writeText(shareUrl());
      btn.textContent = "copied!";
    } catch {
      btn.textContent = "copy from the address bar";
    }
    setTimeout(() => { btn.textContent = "copy link"; closeShareMenu(); }, 1400);
  });
  document.addEventListener("click", e => {
    if (!shareMenu.hidden && !shareMenu.contains(e.target) && e.target !== btnShare) closeShareMenu();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !shareMenu.hidden) { closeShareMenu(); btnShare.focus(); }
  });

  async function init() {
    if (location.protocol === "file:") {
      DATA = window.GTTF_DATA;
    } else {
      try {
        const res = await fetch("data.json", { cache: "no-cache" });
        if (!res.ok) throw new Error("data.json: " + res.status);
        DATA = await res.json();
      } catch (err) {
        if (!window.GTTF_DATA) throw err;
        DATA = window.GTTF_DATA;
      }
    }
    // Keep the zoom controls in the bar on wider screens; place them below the bar on phones.
    const toolbar = document.getElementById("toolbar");
    const bar = document.getElementById("signal-bar");
    const narrow = window.matchMedia("(max-width: 720px)");
    const placeToolbar = () => {
      if (narrow.matches) document.body.insertBefore(toolbar, document.getElementById("hint-pill"));
      else bar.appendChild(toolbar);
    };
    placeToolbar();
    narrow.addEventListener("change", placeToolbar);
    renderStage(DATA);
    resetView();
    if (window.matchMedia("(max-width: 720px)").matches && !location.hash.startsWith("#item=")) {
      zoomToSection("oversight");
    }

    const m = location.hash.match(/^#item=(.+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (DATA.items[id]) openCard(id, { pin: true, updateHash: false });
    }
  }

  init();

  // Source viewer: outbound card links open a floating window. The anchor still
  // has target=_blank, so the source opens in a new tab when script does not run.
  const sourceWindows = [];
  let sourceZ = 1400;
  const TASK_FORCE_NOTE_THROUGH = "jan 28, 2027";
  const STACK_NOTE = "stack and organize multiple sources with THE SIGNAL delivery — coming soon, limited time through " + TASK_FORCE_NOTE_THROUGH + " unless the task force is extended.";
  const LAYOUT_KEY = "gttf-source-layout";
  const SOURCE_VIEW = (window.GTTF_SOURCE_VIEW && window.GTTF_SOURCE_VIEW.urls) || {};
  const EXT_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  // THE SIGNAL delivery is not built yet. Wire this to the real subscription check
  // when it exists. It must stay false until then, and it must not read the URL.
  function isSignalSubscriber() {
    return false;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }
  function viewOf(url) {
    return SOURCE_VIEW[url] || { mode: "excerpt", host: hostOf(url), title: "", excerpt: "", embed: "", videos: [] };
  }
  function phoneViewer() { return window.innerWidth < 700; }
  function bringSourceFront(win) {
    sourceZ += 1;
    win.style.zIndex = String(sourceZ);
  }
  function closeTopSourceViewer() {
    if (!sourceWindows.length) return false;
    const top = sourceWindows.slice().sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0];
    top.remove();
    sourceWindows.splice(sourceWindows.indexOf(top), 1);
    return true;
  }
  function clampViewer(win, left, top, width, height) {
    const phone = phoneViewer();
    const minW = phone ? Math.round(window.innerWidth * 0.5) : 280;
    const minH = phone ? Math.round(window.innerHeight * 0.35) : 220;
    width = Math.max(minW, Math.min(window.innerWidth, width));
    height = Math.max(minH, Math.min(window.innerHeight, height));
    left = Math.max(0, Math.min(window.innerWidth - 48, left));
    top = Math.max(0, Math.min(window.innerHeight - 48, top));
    win.style.left = left + "px";
    win.style.top = top + "px";
    win.style.width = width + "px";
    win.style.height = height + "px";
  }
  function clearViewerBody(win) {
    const body = win.querySelector(".src-viewer-body");
    body.querySelectorAll("iframe, .src-reader").forEach(node => node.remove());
    const panel = win.querySelector(".src-viewer-fallback");
    if (panel) panel.hidden = true;
    return body;
  }
  function addViewerFrame(win, src, title) {
    const frame = document.createElement("iframe");
    frame.title = title || "source";
    frame.referrerPolicy = "no-referrer";
    frame.src = src;
    win.querySelector(".src-viewer-body").appendChild(frame);
    return frame;
  }
  function videoNode(video) {
    if (video.embed) {
      const frame = document.createElement("iframe");
      frame.src = video.embed;
      frame.title = video.title || "video";
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "no-referrer";
      return frame;
    }
    const player = document.createElement("video");
    player.controls = true;
    player.playsInline = true;
    player.preload = "metadata";
    if (video.poster) player.poster = video.poster;
    if (video.src) player.src = video.src;
    return player;
  }
  function showReader(win, url, info, copyLabel) {
    const body = clearViewerBody(win);
    const reader = document.createElement("div");
    reader.className = "src-reader";
    if (copyLabel) {
      const label = document.createElement("p");
      label.className = "src-reader-copy";
      label.textContent = copyLabel;
      reader.appendChild(label);
    }
    const heading = document.createElement("h2");
    heading.textContent = info.title || hostOf(url) || "source";
    reader.appendChild(heading);
    if (info.excerpt) {
      const excerpt = document.createElement("p");
      excerpt.textContent = info.excerpt;
      reader.appendChild(excerpt);
    }
    if (info.embed && info.mode === "embed") {
      const frame = document.createElement("iframe");
      frame.className = "src-reader-embed";
      frame.title = info.title || "post";
      frame.referrerPolicy = "no-referrer";
      frame.src = info.embed;
      reader.appendChild(frame);
    }
    const videos = info.videos || [];
    if (videos.length) {
      const stage = document.createElement("div");
      stage.className = "src-reader-video";
      stage.appendChild(videoNode(videos[0]));
      reader.appendChild(stage);
      if (videos.length > 1) {
        const list = document.createElement("div");
        list.className = "src-reader-switch";
        videos.forEach((video, index) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = video.title || ("video " + (index + 1));
          btn.addEventListener("click", () => {
            stage.replaceChildren(videoNode(video));
          });
          list.appendChild(btn);
        });
        reader.appendChild(list);
      }
    }
    body.appendChild(reader);
  }
  function fillSourceWindow(win, url, title) {
    const info = viewOf(url);
    const label = title || info.title || hostOf(url) || "source";
    const token = String(Date.now()) + Math.random();
    win.dataset.url = url;
    win.dataset.fill = token;
    win.querySelector(".src-viewer-title").textContent = label;
    win.querySelector(".src-viewer-title").title = hostOf(url);
    const ext = win.querySelector(".src-viewer-ext");
    ext.href = url;
    clearViewerBody(win);
    if (info.mode === "pdf") {
      addViewerFrame(win, "pdf-view.html?u=" + encodeURIComponent(url), label);
      return;
    }
    if (info.mode === "embed" && info.embed) {
      if (info.excerpt) showReader(win, url, info, "");
      else addViewerFrame(win, info.embed, label);
      return;
    }
    if (info.mode === "direct") {
      addViewerFrame(win, url, label);
      return;
    }
    if (info.mode === "worker") {
      const viewUrl = "/api/gttf-view?u=" + encodeURIComponent(url);
      fetch(viewUrl, { headers: { Accept: "text/html" } }).then(res => {
        if (win.dataset.fill !== token) return;
        if (!res.ok) throw new Error("copy unavailable");
        addViewerFrame(win, viewUrl, label);
      }).catch(() => {
        if (win.dataset.fill !== token) return;
        showReader(win, url, info, "");
      });
      return;
    }
    const copy = info.mode === "file" ? "" : "";
    showReader(win, url, info, copy);
  }


  function showStackNote(win) {
    let note = win.querySelector(".src-viewer-note");
    if (!note) {
      note = document.createElement("span");
      note.className = "src-viewer-note";
      win.querySelector(".src-viewer-bar").appendChild(note);
    }
    note.textContent = STACK_NOTE;
  }

  function saveSubscriberLayout() {
    if (!isSignalSubscriber()) return;
    const layout = sourceWindows.map(win => ({
      url: win.dataset.url || "",
      title: win.querySelector(".src-viewer-title").textContent,
      left: win.offsetLeft,
      top: win.offsetTop,
      width: win.offsetWidth,
      height: win.offsetHeight,
      minimized: win.classList.contains("is-min")
    }));
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch {}
  }

  function ensureSourceTray() {
    let tray = document.getElementById("src-tray");
    if (tray) return tray;
    tray = document.createElement("div");
    tray.id = "src-tray";
    tray.innerHTML = '<button type="button" data-tray="cascade">cascade</button>'
      + '<button type="button" data-tray="tile">tile</button>'
      + '<button type="button" data-tray="close-all">close all</button>'
      + '<div class="src-tray-chips"></div>';
    document.body.appendChild(tray);
    tray.addEventListener("click", e => {
      const chip = e.target.closest("[data-front]");
      if (chip) {
        const win = sourceWindows[Number(chip.dataset.front)];
        if (!win) return;
        win.classList.remove("is-min");
        win.hidden = false;
        bringSourceFront(win);
        renderSourceTray();
        saveSubscriberLayout();
        return;
      }
      const action = e.target.closest("[data-tray]")?.dataset.tray;
      if (action === "cascade") cascadeSourceWindows();
      if (action === "tile") tileSourceWindows();
      if (action === "close-all") closeAllSourceWindows();
    });
    return tray;
  }

  function renderSourceTray() {
    if (!isSignalSubscriber()) {
      document.getElementById("src-tray")?.remove();
      return;
    }
    const tray = ensureSourceTray();
    tray.hidden = sourceWindows.length === 0;
    const chips = tray.querySelector(".src-tray-chips");
    chips.innerHTML = "";
    sourceWindows.forEach((win, i) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.front = String(i);
      chip.textContent = win.querySelector(".src-viewer-title").textContent;
      chips.appendChild(chip);
    });
  }

  function cascadeSourceWindows() {
    sourceWindows.forEach((win, i) => {
      win.classList.remove("is-min", "is-max");
      win.hidden = false;
      const width = Math.min(720, window.innerWidth - 48);
      const height = Math.min(520, window.innerHeight - 80);
      clampViewer(win, 24 + i * 28, 36 + i * 28, width, height);
      bringSourceFront(win);
    });
    renderSourceTray();
    saveSubscriberLayout();
  }

  function tileSourceWindows() {
    const n = sourceWindows.length || 1;
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const width = Math.floor(window.innerWidth / cols);
    const height = Math.floor((window.innerHeight - 56) / rows);
    sourceWindows.forEach((win, i) => {
      win.classList.remove("is-min", "is-max");
      win.hidden = false;
      clampViewer(win, (i % cols) * width, 48 + Math.floor(i / cols) * height, width - 8, height - 8);
    });
    renderSourceTray();
    saveSubscriberLayout();
  }

  function closeAllSourceWindows() {
    sourceWindows.splice(0).forEach(win => win.remove());
    renderSourceTray();
    saveSubscriberLayout();
  }

  function openSourceViewer(url, title, shot) {
    if (!isSignalSubscriber() && sourceWindows.length) {
      const win = sourceWindows[0];
      fillSourceWindow(win, url, title, shot);
      showStackNote(win);
      bringSourceFront(win);
      return;
    }
    const win = document.createElement("div");
    win.className = "src-viewer";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", title || "source");
    const phone = phoneViewer();
    const width = phone ? Math.round(window.innerWidth * 0.92) : Math.min(760, window.innerWidth - 48);
    const height = phone ? Math.round(window.innerHeight * 0.70) : Math.min(560, window.innerHeight - 48);
    const left = Math.round((window.innerWidth - width) / 2) + sourceWindows.length * 18;
    const top = Math.round((window.innerHeight - height) / 2) + sourceWindows.length * 18;
    win.innerHTML = '<div class="src-viewer-bar"><span class="src-viewer-title"></span>'
      + '<a class="src-viewer-ext" target="_blank" rel="noopener noreferrer" title="open the original" aria-label="open the original">' + EXT_ICON + '</a>'
      + '<button type="button" class="src-viewer-max" aria-label="Maximize">□</button>'
      + '<button type="button" class="src-viewer-close" aria-label="Close">×</button></div>'
      + '<div class="src-viewer-body"></div>';
    ["n","s","e","w","ne","nw","se","sw"].forEach(edge => {
      const handle = document.createElement("div");
      handle.className = "src-viewer-handle " + edge;
      handle.dataset.edge = edge;
      win.appendChild(handle);
    });
    document.body.appendChild(win);
    sourceWindows.push(win);
    clampViewer(win, left, top, width, height);
    bringSourceFront(win);
    fillSourceWindow(win, url, title, shot);
    win.querySelector(".src-viewer-close").addEventListener("click", () => {
      win.remove();
      sourceWindows.splice(sourceWindows.indexOf(win), 1);
      renderSourceTray();
      saveSubscriberLayout();
    });
    if (isSignalSubscriber()) {
      const min = document.createElement("button");
      min.type = "button";
      min.className = "src-viewer-min";
      min.textContent = "minimize";
      min.addEventListener("click", () => {
        win.classList.add("is-min");
        win.hidden = true;
        renderSourceTray();
        saveSubscriberLayout();
      });
      win.querySelector(".src-viewer-bar").insertBefore(min, win.querySelector(".src-viewer-max"));
    }
    let restore = null;
    const toggleMax = () => {
      if (win.classList.contains("is-max")) {
        win.classList.remove("is-max");
        if (restore) clampViewer(win, restore.left, restore.top, restore.width, restore.height);
      } else {
        restore = { left: win.offsetLeft, top: win.offsetTop, width: win.offsetWidth, height: win.offsetHeight };
        win.classList.add("is-max");
        clampViewer(win, 0, 0, window.innerWidth, window.innerHeight);
      }
    };
    win.querySelector(".src-viewer-max").addEventListener("click", toggleMax);
    win.addEventListener("pointerdown", () => bringSourceFront(win));

    bindViewerChrome(win, toggleMax);
    renderSourceTray();
    saveSubscriberLayout();
  }

  function bindViewerChrome(win, toggleMax) {
    const bar = win.querySelector(".src-viewer-bar");
    const pointers = new Map();
    let drag = null;
    let pinch = null;
    let lastTap = 0;

    function local(e) { return { x: e.clientX, y: e.clientY }; }

    bar.addEventListener("pointerdown", e => {
      if (e.target.closest("button, a")) return;
      bar.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, left: win.offsetLeft, top: win.offsetTop };
        const now = performance.now();
        if (phoneViewer() && now - lastTap < 320) toggleMax();
        lastTap = now;
      } else if (pointers.size === 2) {
        drag = null;
        const pts = [...pointers.values()];
        pinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          width: win.offsetWidth,
          height: win.offsetHeight,
          left: win.offsetLeft,
          top: win.offsetTop
        };
      }
      e.preventDefault();
      e.stopPropagation();
    });
    bar.addEventListener("pointermove", e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, local(e));
      if (pinch && pointers.size >= 2) {
        const pts = [...pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const ratio = dist / pinch.dist;
        const width = pinch.width * ratio;
        const height = pinch.height * ratio;
        clampViewer(win, pinch.left - (width - pinch.width) / 2, pinch.top - (height - pinch.height) / 2, width, height);
        return;
      }
      if (drag && pointers.size === 1) {
        clampViewer(win, drag.left + (e.clientX - drag.x), drag.top + (e.clientY - drag.y), win.offsetWidth, win.offsetHeight);
      }
    });
    function endBar(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) drag = null;
    }
    bar.addEventListener("pointerup", endBar);
    bar.addEventListener("pointercancel", endBar);

    // Pinch on the window frame, not inside the iframe, resizes the viewer.
    const framePointers = new Map();
    let framePinch = null;
    win.addEventListener("pointerdown", e => {
      if (e.target.closest("iframe, button, a, video, .src-reader, .src-viewer-bar")) return;
      if (!e.target.closest(".src-viewer-handle") && e.target !== win && !e.target.classList.contains("src-viewer-body")) return;
      framePointers.set(e.pointerId, local(e));
      if (framePointers.size === 2) {
        const pts = [...framePointers.values()];
        framePinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          width: win.offsetWidth,
          height: win.offsetHeight,
          left: win.offsetLeft,
          top: win.offsetTop
        };
      }
    });
    win.addEventListener("pointermove", e => {
      if (!framePointers.has(e.pointerId)) return;
      framePointers.set(e.pointerId, local(e));
      if (!framePinch || framePointers.size < 2) return;
      const pts = [...framePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const ratio = dist / framePinch.dist;
      const width = framePinch.width * ratio;
      const height = framePinch.height * ratio;
      clampViewer(win, framePinch.left - (width - framePinch.width) / 2, framePinch.top - (height - framePinch.height) / 2, width, height);
    });
    win.addEventListener("pointerup", e => {
      framePointers.delete(e.pointerId);
      if (framePointers.size < 2) framePinch = null;
    });

    win.querySelectorAll(".src-viewer-handle").forEach(handle => {
      handle.addEventListener("pointerdown", e => {
        if (phoneViewer()) return;
        e.preventDefault();
        e.stopPropagation();
        handle.setPointerCapture?.(e.pointerId);
        const edge = handle.dataset.edge;
        const start = { x: e.clientX, y: e.clientY, left: win.offsetLeft, top: win.offsetTop, width: win.offsetWidth, height: win.offsetHeight };
        const move = ev => {
          let { left, top, width, height } = start;
          const dx = ev.clientX - start.x;
          const dy = ev.clientY - start.y;
          if (edge.includes("e")) width = start.width + dx;
          if (edge.includes("s")) height = start.height + dy;
          if (edge.includes("w")) { width = start.width - dx; left = start.left + dx; }
          if (edge.includes("n")) { height = start.height - dy; top = start.top + dy; }
          clampViewer(win, left, top, width, height);
        };
        const up = () => {
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", up);
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
      });
    });
  }

  cardLinks.addEventListener("click", e => {
    const link = e.target.closest("a.source-link");
    if (!link) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const badge = link.querySelector(".src-badge")?.textContent.trim() || "";
    const label = link.querySelector(".src-link-text")?.textContent.trim() || link.textContent.trim();
    const title = badge ? badge + " · " + label : label;
    openSourceViewer(link.href, title, link.dataset.screenshot || "");
  });
})();
