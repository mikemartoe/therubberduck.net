/* World History Map UI. Reading is public. Submitting uses Exchange membership. */
(function () {
  'use strict';

  var SAMPLE = [
    { id: 'sample-kenya-nairobi-market', country: 'kenya', countryName: 'Kenya', title: 'Sample: Saturday market stories in Nairobi', story: 'Sample entry. A writer remembers weekend markets where elders traded family news along with fruit and cloth. This sample shows a Sourced label and a numbered source list.', originalLanguage: 'English', label: 'sourced', sample: true, author: 'Anonymous contributor', sources: [{ n: 1, citation: 'Sample source: community oral history notes, Nairobi, 1998.', url: '' }, { n: 2, citation: 'Sample source: local market association leaflet, 2004.', url: '' }], counters: [] },
    { id: 'sample-kenya-family-radio', country: 'kenya', countryName: 'Kenya', title: 'Sample: The evening radio in our kitchen', story: 'Sample entry. This is a Personal account of gathering around a kitchen radio for the evening news and music. It is the writer’s own account.', originalLanguage: 'Swahili', label: 'personal', sample: true, author: 'Anonymous contributor', sources: [], counters: [] },
    { id: 'sample-kenya-road-dates', country: 'kenya', countryName: 'Kenya', title: 'Sample: When the old road was paved', story: 'Sample entry. One account dates the paving of a village road to the late 1970s. Other accounts disagree, so this sample uses the Disputed label.', originalLanguage: 'English', label: 'disputed', sample: true, author: 'Anonymous contributor', sources: [], counters: [{ id: 'sample-kenya-road-counter', title: 'Sample: A later date for the village road', country: 'kenya', label: 'personal', sample: true }] },
    { id: 'sample-kenya-road-counter', country: 'kenya', countryName: 'Kenya', title: 'Sample: A later date for the village road', story: 'Sample entry. A counter-account says the same village road was paved later, after a harvest season remembered by neighbors.', originalLanguage: 'English', label: 'personal', sample: true, author: 'Anonymous contributor', sources: [], counters: [] },
    { id: 'sample-japan-festival-lanterns', country: 'japan', countryName: 'Japan', title: 'Sample: Lanterns on the summer street', story: 'Sample entry. A Personal account of neighbors hanging paper lanterns before a summer festival, and the walk home after the drums stopped.', originalLanguage: 'Japanese', label: 'personal', sample: true, author: 'Anonymous contributor', sources: [], counters: [] },
    { id: 'sample-mexico-plaza-band', country: 'mexico', countryName: 'Mexico', title: 'Sample: Sunday band in the plaza', story: 'Sample entry. A Sourced sample about a town plaza band, with a numbered source list for the reader.', originalLanguage: 'Spanish', label: 'sourced', sample: true, author: 'Anonymous contributor', sources: [{ n: 1, citation: 'Sample source: town cultural calendar, 1986.', url: '' }], counters: [] }
  ];

  var LABEL = { sourced: 'Sourced', personal: 'Personal account', disputed: 'Disputed' };
  var REASONS = [
    ['wrong_or_misleading', 'Wrong or misleading'],
    ['hateful_or_abusive', 'Hateful or abusive'],
    ['personal_information', 'Personal information'],
    ['spam', 'Spam'],
    ['other', 'Other']
  ];

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function countries() { return window.TRD_WORLD_COUNTRIES || []; }

  function apiGet(path) {
    if (!window.TrdSwapApi) return Promise.resolve({ _ok: false });
    return TrdSwapApi.get(path).catch(function () { return { _ok: false }; });
  }

  function apiPost(path, body) {
    if (!window.TrdSwapApi) return Promise.resolve({ _ok: false, error: 'offline' });
    return TrdSwapApi.post(path, body).catch(function () { return { _ok: false, error: 'offline' }; });
  }

  function samplesFor(slug, label) {
    return SAMPLE.filter(function (e) {
      return (!slug || e.country === slug) && (!label || e.label === label);
    });
  }

  function badge(entry) {
    return (entry.sample ? '<span class="wh-sample">Sample</span>' : '') +
      '<span class="rx-badge">' + esc(LABEL[entry.label] || entry.label) + '</span>';
  }

  function entryCard(entry) {
    var href = '/swap-shop/barter/world/story/?id=' + encodeURIComponent(entry.id);
    return '<article class="rx-card wh-entry">' + badge(entry) +
      '<h3><a href="' + href + '">' + esc(entry.title) + '</a></h3>' +
      '<p class="wh-meta">' + esc(entry.author || 'Anonymous contributor') + ' · ' + esc(entry.originalLanguage || '') + '</p>' +
      '<p>' + esc((entry.story || '').slice(0, 220)) + ((entry.story || '').length > 220 ? '…' : '') + '</p></article>';
  }

  function renderSources(entry) {
    if (entry.label !== 'sourced') return '';
    var items = (entry.sources || []).map(function (s) {
      var cite = esc(s.citation);
      if (s.url) cite += ' <a href="' + esc(s.url) + '" rel="nofollow noopener" target="_blank">' + esc(s.url) + '</a>';
      return '<li>' + cite + '</li>';
    }).join('');
    return '<h2>Sources</h2><ol class="wh-sources">' + (items || '<li>No sources listed.</li>') + '</ol>';
  }

  function renderPersonal(entry) {
    if (entry.label !== 'personal') return '';
    return '<p class="rx-note">Personal account: this is the writer’s own account.</p>';
  }

  function renderDisputed(entry) {
    if (entry.label !== 'disputed') return '';
    var links = (entry.counters || []).map(function (c) {
      return '<li><a href="/swap-shop/barter/world/story/?id=' + encodeURIComponent(c.id) + '">' + esc(c.title) + '</a></li>';
    }).join('');
    return '<div class="wh-disagree"><h3>Other accounts disagree</h3>' +
      (links ? '<ul>' + links + '</ul>' : '<p>No counter-accounts are linked yet.</p>') + '</div>';
  }

  function reportForm(entry) {
    return '<form class="rx-form wh-report" id="wh-report-form">' +
      '<h2>Report this entry</h2>' +
      '<label>Reason<select class="rx-select" name="reason" required>' +
      REASONS.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') +
      '</select></label>' +
      '<label>Details (optional)<textarea class="rx-field" name="detail" maxlength="400"></textarea></label>' +
      '<button class="rx-btn" type="submit">Send report</button>' +
      '<p class="rx-note" id="wh-report-note" hidden></p></form>';
  }

  function bindReport(entry) {
    var form = document.getElementById('wh-report-form');
    if (!form) return;
    form.onsubmit = function (ev) {
      ev.preventDefault();
      apiPost('/api/swap/world/reports', {
        entryId: entry.id,
        reason: form.reason.value,
        detail: form.detail.value
      }).then(function (res) {
        var note = document.getElementById('wh-report-note');
        note.hidden = false;
        note.textContent = res._ok ? 'Report sent to the private moderator queue.' : (res.error || 'Could not send report.');
      });
    };
  }

  function loadMap() {
    var wrap = document.getElementById('wh-map');
    if (!wrap) return;
    fetch('/assets/swap-shop/barter/world-map.svg?v=1').then(function (r) { return r.text(); }).then(function (svg) {
      wrap.innerHTML = svg;
    }).catch(function () {
      wrap.innerHTML = '<p class="rx-muted">Map could not load. Use country search.</p>';
    });
  }

  function bindSearch() {
    var input = document.getElementById('wh-country-q');
    var box = document.getElementById('wh-suggest');
    var list = document.getElementById('wh-country-list');
    if (list) {
      list.innerHTML = countries().map(function (c) {
        return '<a href="/swap-shop/barter/history/' + esc(c.slug) + '/">' + esc(c.name) + '</a>';
      }).join('');
    }
    if (!input || !box) return;
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      if (!q) { box.hidden = true; box.innerHTML = ''; return; }
      var hits = countries().filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0 || c.slug.indexOf(q) >= 0; }).slice(0, 12);
      box.hidden = hits.length === 0;
      box.innerHTML = hits.map(function (c) {
        return '<a href="/swap-shop/barter/history/' + esc(c.slug) + '/">' + esc(c.name) + '</a>';
      }).join('');
    });
    var lang = document.getElementById('wh-lang');
    if (lang) lang.addEventListener('change', function () {
      var note = document.getElementById('wh-lang-note');
      if (note) note.textContent = 'Language switcher is a stub. Pages stay in English for now.';
    });
  }

  function loadCountry() {
    var root = document.getElementById('wh-country');
    if (!root) return;
    var slug = root.getAttribute('data-slug');
    var params = new URLSearchParams(location.search);
    var label = params.get('label') || '';
    document.querySelectorAll('#wh-filters [data-label]').forEach(function (a) {
      a.setAttribute('aria-pressed', (a.getAttribute('data-label') || '') === label ? 'true' : 'false');
    });
    apiGet('/api/swap/world/entries?country=' + encodeURIComponent(slug) + (label ? '&label=' + encodeURIComponent(label) : '')).then(function (res) {
      var entries = res._ok && res.entries ? res.entries : samplesFor(slug, label);
      root.innerHTML = entries.map(entryCard).join('') || '<p class="rx-muted">No approved histories yet for this filter.</p>';
    });
  }

  function setStoryMeta(entry) {
    document.title = entry.title + ' | ' + (entry.countryName || 'World') + ' | The Exchange';
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', (entry.story || '').slice(0, 155));
    var canon = location.origin + '/swap-shop/barter/world/story/?id=' + encodeURIComponent(entry.id);
    var link = document.querySelector('link[rel="canonical"]');
    if (link) link.setAttribute('href', canon);
    var ld = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: entry.title,
          description: (entry.story || '').slice(0, 180),
          inLanguage: entry.originalLanguage || 'en',
          author: { '@type': 'Person', name: entry.author || 'Anonymous contributor' },
          isPartOf: { '@type': 'CollectionPage', name: (entry.countryName || '') + ' histories' }
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'The Exchange', item: location.origin + '/swap-shop/barter/' },
            { '@type': 'ListItem', position: 2, name: 'World', item: location.origin + '/swap-shop/barter/world/' },
            { '@type': 'ListItem', position: 3, name: entry.countryName || entry.country, item: location.origin + '/swap-shop/barter/history/' + entry.country + '/' },
            { '@type': 'ListItem', position: 4, name: entry.title, item: canon }
          ]
        }
      ]
    };
    var script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);
    var crumb = document.getElementById('wh-crumb-country');
    if (crumb) crumb.innerHTML = '<a href="/swap-shop/barter/history/' + esc(entry.country) + '/">' + esc(entry.countryName || entry.country) + '</a> › Entry';
  }

  function loadStory() {
    var root = document.getElementById('wh-story');
    if (!root) return;
    var id = new URLSearchParams(location.search).get('id') || '';
    function show(entry) {
      if (!entry) { root.innerHTML = '<p class="rx-muted">This history is not available.</p>'; return; }
      setStoryMeta(entry);
      root.innerHTML = '<article class="rx-card wh-story">' + badge(entry) +
        '<h1>' + esc(entry.title) + '</h1>' +
        '<p class="wh-meta">' + esc(entry.author || 'Anonymous contributor') + ' · Original language: ' + esc(entry.originalLanguage || '') + '</p>' +
        '<p>' + esc(entry.story) + '</p>' +
        renderPersonal(entry) + renderSources(entry) + renderDisputed(entry) +
        reportForm(entry) + '</article>';
      bindReport(entry);
    }
    apiGet('/api/swap/world/entries/' + encodeURIComponent(id)).then(function (res) {
      if (res._ok && res.entry) show(res.entry);
      else show(SAMPLE.filter(function (e) { return e.id === id; })[0]);
    });
  }

  function countryOptions(selected) {
    return countries().map(function (c) {
      return '<option value="' + esc(c.slug) + '"' + (c.slug === selected ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
  }

  function loadSubmit() {
    var root = document.getElementById('wh-submit');
    if (!root) return;
    var selected = new URLSearchParams(location.search).get('country') || '';
    function form(member, mine) {
      if (!member) {
        root.innerHTML = '<section class="rx-card"><p>Sign in with your Exchange passkey to share a history. Reading does not need an account.</p>' +
          '<a class="rx-btn primary" href="/swap-shop/barter/signin/?next=' + encodeURIComponent(location.pathname + location.search) + '">Sign in</a></section>';
        return;
      }
      root.innerHTML = '<form class="rx-form rx-card" id="wh-submit-form">' +
        '<label>Country<select class="rx-select" name="country" required>' + countryOptions(selected) + '</select></label>' +
        '<label>Title<input class="rx-field" name="title" maxlength="140" required></label>' +
        '<label>Story<textarea class="rx-field" name="story" rows="8" required></textarea></label>' +
        '<label>Original language<input class="rx-field" name="originalLanguage" maxlength="40" required placeholder="English, Swahili, Spanish…"></label>' +
        '<label>Claim label<select class="rx-select" name="label" required>' +
        '<option value="sourced">Sourced</option><option value="personal">Personal account</option><option value="disputed">Disputed</option></select></label>' +
        '<label>Sources (one per line, required for Sourced)<textarea class="rx-field" name="sources" rows="4" placeholder="Citation or URL"></textarea></label>' +
        '<label class="rx-check"><input type="checkbox" name="showHandle"> Show my handle on this entry</label>' +
        '<label class="rx-check"><input type="checkbox" name="rules" required> I have read the community rules: share histories in good faith, no personal information, no hate, no spam. Moderators may send an entry back or reject it.</label>' +
        '<button class="rx-btn primary" type="submit">Send to moderator queue</button>' +
        '<p class="rx-note" id="wh-submit-note" hidden></p></form>' +
        '<section class="rx-card"><h2>Your submissions</h2>' +
        ((mine || []).map(function (e) {
          return '<p>' + badge(e) + ' ' + esc(e.title) + ' · ' + esc(e.status) + (e.adminNote ? ' · ' + esc(e.adminNote) : '') + '</p>';
        }).join('') || '<p class="rx-muted">No submissions yet.</p>') + '</section>';
      document.getElementById('wh-submit-form').onsubmit = function (ev) {
        ev.preventDefault();
        var f = ev.target;
        var sources = String(f.sources.value || '').split('\n').map(function (line) { return line.trim(); }).filter(Boolean).map(function (citation) {
          return { citation: citation, url: /^https?:\/\//i.test(citation) ? citation : '' };
        });
        apiPost('/api/swap/world/entries', {
          country: f.country.value,
          title: f.title.value,
          story: f.story.value,
          originalLanguage: f.originalLanguage.value,
          label: f.label.value,
          sources: sources,
          showHandle: !!f.showHandle.checked,
          rulesAccepted: !!f.rules.checked
        }).then(function (res) {
          var note = document.getElementById('wh-submit-note');
          note.hidden = false;
          note.textContent = res._ok ? 'Sent to the moderator queue.' : (res.error || 'Could not submit.');
        });
      };
    }
    var ready = window.TrdSwapSession ? TrdSwapSession.ready() : Promise.resolve(null);
    ready.then(function (member) {
      if (!member) { form(null); return; }
      apiGet('/api/swap/world/mine').then(function (res) { form(member, res.entries || []); });
    });
  }

  function loadModerate() {
    var root = document.getElementById('wh-moderate');
    if (!root) return;
    Promise.all([
      apiGet('/api/swap/world/admin/queue?status=pending'),
      apiGet('/api/swap/world/admin/reports')
    ]).then(function (pair) {
      var queue = pair[0];
      var reports = pair[1];
      if (!queue._ok) {
        root.innerHTML = '<section class="rx-card"><p>Owner admin rights are checked on the server.</p>' +
          '<a class="rx-btn primary" href="/swap-shop/barter/signin/?next=/swap-shop/barter/world/moderate/">Owner sign-in</a></section>';
        return;
      }
      root.innerHTML = '<section><h2>Submission queue</h2>' +
        ((queue.entries || []).map(function (e) {
          return '<article class="rx-card" data-id="' + esc(e.id) + '">' + badge(e) +
            '<h3>' + esc(e.title) + '</h3><p class="wh-meta">' + esc(e.countryName) + ' · @' + esc(e.handle || '') + '</p>' +
            '<p>' + esc(e.story) + '</p>' +
            '<label class="rx-form">Note<textarea class="rx-field" data-note></textarea></label>' +
            '<div class="rx-toolbar"><button class="rx-btn primary" data-act="approve" type="button">Approve</button>' +
            '<button class="rx-btn" data-act="send_back" type="button">Send back</button>' +
            '<button class="rx-btn" data-act="reject" type="button">Reject</button></div>' +
            '<p class="rx-note" data-err hidden></p></article>';
        }).join('') || '<p class="rx-muted">No pending submissions.</p>') +
        '</section><section><h2>Private report queue</h2>' +
        ((reports.reports || []).map(function (r) {
          return '<article class="rx-card" data-rid="' + esc(r.id) + '"><p><b>' + esc(r.reason) + '</b> · entry ' + esc(r.entry_id) + '</p>' +
            '<p>' + esc(r.detail || '') + '</p><p class="wh-meta">' + esc(r.status) + '</p>' +
            '<div class="rx-toolbar"><button class="rx-btn" data-ract="resolve" type="button">Resolve</button>' +
            '<button class="rx-btn" data-ract="dismiss" type="button">Dismiss</button></div></article>';
        }).join('') || '<p class="rx-muted">No reports.</p>') +
        '</section><section class="rx-card"><h2>Suspend a handle</h2>' +
        '<form class="rx-form" id="wh-suspend"><label>Handle<input class="rx-field" name="handle" required></label>' +
        '<label>Reason<input class="rx-field" name="reason"></label>' +
        '<button class="rx-btn" type="submit">Suspend from World</button></form>' +
        '<p class="rx-note" id="wh-suspend-note" hidden></p></section>';

      root.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.onclick = function () {
          var card = btn.closest('[data-id]');
          apiPost('/api/swap/world/admin/moderate', {
            id: card.getAttribute('data-id'),
            action: btn.getAttribute('data-act'),
            note: card.querySelector('[data-note]').value
          }).then(function (res) {
            if (!res._ok) {
              var err = card.querySelector('[data-err]');
              err.hidden = false;
              err.textContent = res.error || 'Failed';
              return;
            }
            loadModerate();
          });
        };
      });
      root.querySelectorAll('[data-ract]').forEach(function (btn) {
        btn.onclick = function () {
          var card = btn.closest('[data-rid]');
          apiPost('/api/swap/world/admin/reports', { id: card.getAttribute('data-rid'), action: btn.getAttribute('data-ract') }).then(loadModerate);
        };
      });
      var sus = document.getElementById('wh-suspend');
      if (sus) sus.onsubmit = function (ev) {
        ev.preventDefault();
        apiPost('/api/swap/world/admin/suspend', { handle: sus.handle.value, reason: sus.reason.value }).then(function (res) {
          var note = document.getElementById('wh-suspend-note');
          note.hidden = false;
          note.textContent = res._ok ? 'Handle suspended from World submissions.' : (res.error || 'Failed');
        });
      };
    });
  }

  loadMap();
  bindSearch();
  loadCountry();
  loadStory();
  loadSubmit();
  loadModerate();
})();
