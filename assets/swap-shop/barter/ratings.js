/* Seller, Buyer, and Barter ratings plus admin-monitored reviews. */
(function (root) {
  'use strict';

  var ROLES = ['seller', 'buyer', 'barter'];
  var STATUSES = ['pending', 'approved', 'flagged', 'rejected'];

  function clampStars(n) {
    var v = Math.round(Number(n) || 0);
    if (v < 1) return 0;
    if (v > 5) return 5;
    return v;
  }

  function emptyRole() {
    return { stars: 0, count: 0, deals: 0 };
  }

  function publicReviews(reviews) {
    return (reviews || []).filter(function (r) { return r && r.status === 'approved'; });
  }

  function aggregate(handle, reviews, seed) {
    var out = {
      handle: handle,
      overall: 0,
      overallCount: 0,
      seller: emptyRole(),
      buyer: emptyRole(),
      barter: emptyRole()
    };
    if (seed && seed.ratings) {
      ROLES.forEach(function (role) {
        var src = seed.ratings[role] || {};
        out[role].stars = Number(src.stars) || 0;
        out[role].count = Number(src.count) || 0;
        out[role].deals = Number(src.deals) || Number(src.count) || 0;
      });
    }
    publicReviews(reviews).forEach(function (r) {
      if (r.seeded || r.to !== handle || ROLES.indexOf(r.role) < 0) return;
      var bucket = out[r.role];
      var total = bucket.stars * bucket.count + clampStars(r.stars);
      bucket.count += 1;
      bucket.deals += 1;
      bucket.stars = bucket.count ? Math.round((total / bucket.count) * 10) / 10 : 0;
    });
    var weighted = 0;
    var n = 0;
    ROLES.forEach(function (role) {
      weighted += out[role].stars * out[role].count;
      n += out[role].count;
    });
    out.overallCount = n;
    out.overall = n ? Math.round((weighted / n) * 10) / 10 : 0;
    return out;
  }

  function roleLabel(role) {
    if (role === 'seller') return 'Seller';
    if (role === 'buyer') return 'Buyer';
    return 'Barter';
  }

  function dealRoles(listing, actorHandle) {
    var owner = listing.handle;
    var other = actorHandle && actorHandle !== owner ? actorHandle : 'previewduck';
    if (listing.kind === 'sale') {
      return { mode: 'sale', roles: (function () {
        var map = {};
        map[owner] = 'seller';
        map[other] = 'buyer';
        return map;
      })(), participants: [owner, other] };
    }
    var barter = {};
    barter[owner] = 'barter';
    barter[other] = 'barter';
    return { mode: 'barter', roles: barter, participants: [owner, other] };
  }

  function validateReview(review) {
    var errors = [];
    if (!review || !review.dealId) errors.push('A completed deal is required');
    if (!review || !review.from || !review.to) errors.push('Both members are required');
    if (!review || ROLES.indexOf(review.role) < 0) errors.push('Choose Seller, Buyer, or Barter');
    if (!review || clampStars(review.stars) < 1) errors.push('A star rating is required');
    if (!review || !String(review.text || '').trim()) errors.push('A written review is required');
    if (review && String(review.text || '').trim().length < 8) errors.push('Write at least a short review');
    return errors;
  }

  function reviewFor(reviews, dealId, from) {
    return (reviews || []).filter(function (r) { return r.dealId === dealId && r.from === from; })[0] || null;
  }

  function pendingFor(handle, deals, reviews) {
    return (deals || []).filter(function (d) {
      if (!d || (d.state !== 'awaiting_reviews' && d.state !== 'completed')) return false;
      if ((d.participants || []).indexOf(handle) < 0) return false;
      return !reviewFor(reviews, d.id, handle);
    });
  }

  function bothReviewed(deal, reviews) {
    return (deal.participants || []).every(function (h) { return !!reviewFor(reviews, deal.id, h); });
  }

  function closeDealIfReady(deal, reviews) {
    if (deal && bothReviewed(deal, reviews)) deal.state = 'closed';
    return deal;
  }

  function goodStanding(handle, deals, reviews) {
    return pendingFor(handle, deals, reviews).length === 0;
  }

  function moderate(review, action, note) {
    var next = action === 'approve' ? 'approved' : action === 'hold' ? 'flagged' : action === 'reject' ? 'rejected' : '';
    if (!review || STATUSES.indexOf(next) < 0) return { ok: false, error: 'Unknown moderation action' };
    if ((next === 'flagged' || next === 'rejected') && !String(note || '').trim()) {
      return { ok: false, error: 'A moderation reason is required to hold or reject' };
    }
    review.status = next;
    review.adminNote = String(note || '').trim();
    review.moderatedAt = new Date().toISOString();
    return { ok: true, review: review };
  }

  function summaryText(agg) {
    if (!agg) return 'No ratings yet';
    return agg.overall.toFixed(1) + ' overall · Seller ' + agg.seller.stars.toFixed(1) + ' (' + agg.seller.deals + ') · Buyer ' +
      agg.buyer.stars.toFixed(1) + ' (' + agg.buyer.deals + ') · Barter ' + agg.barter.stars.toFixed(1) + ' (' + agg.barter.deals + ')';
  }

  var api = {
    ROLES: ROLES,
    STATUSES: STATUSES,
    clampStars: clampStars,
    publicReviews: publicReviews,
    aggregate: aggregate,
    roleLabel: roleLabel,
    dealRoles: dealRoles,
    validateReview: validateReview,
    reviewFor: reviewFor,
    pendingFor: pendingFor,
    bothReviewed: bothReviewed,
    closeDealIfReady: closeDealIfReady,
    goodStanding: goodStanding,
    moderate: moderate,
    summaryText: summaryText
  };
  root.TrdSwapRatings = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
