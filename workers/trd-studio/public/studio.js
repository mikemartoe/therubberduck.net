(function () {
  const $ = (id) => document.getElementById(id);
  const state = {
    path: '',
    edits: [],
    movies: [],
    movieEdits: {},
    movieIndex: 0,
    uploads: [],
    selected: { text: '', html: '' },
  };

  function setStatus(text) { $('status').textContent = text; }

  async function api(path, body) {
    return window.studioLogin.api(path, body);
  }

  async function boot() {
    try {
      const session = await fetch('/api/studio/session', { credentials: 'same-origin' }).then((r) => r.json());
      if (!session.signedIn) {
        $('login').hidden = false;
        $('setupBox').hidden = !session.setupOpen;
        return;
      }
      $('app').hidden = false;
      await openPage('videos.html');
    } catch (err) {
      $('login').hidden = false;
      $('loginMsg').textContent = err.message;
    }
  }

  $('loginBtn').onclick = async () => {
    $('loginMsg').textContent = 'Waiting for passkey…';
    try {
      await window.studioLogin.login();
      location.reload();
    } catch (err) {
      $('loginMsg').textContent = err.message;
    }
  };
  $('setupBtn').onclick = async () => {
    $('loginMsg').textContent = 'Create the passkey on this device…';
    try {
      await window.studioLogin.register($('setupSecret').value);
      location.reload();
    } catch (err) {
      $('loginMsg').textContent = err.message;
    }
  };

  async function openPage(path) {
    state.path = path;
    state.edits = [];
    setStatus('Loading ' + path + '…');
    $('stage').src = '/api/studio/preview?path=' + encodeURIComponent(path);
    setStatus('Editing ' + path + '. Tap text, a picture, or a movie card.');
  }

  let searchTimer;
  $('pageSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const q = $('pageSearch').value.trim();
      const box = $('pageResults');
      if (!q) { box.hidden = true; return; }
      const data = await api('/api/studio/pages?q=' + encodeURIComponent(q));
      box.innerHTML = '';
      (data.pages || []).forEach((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = p;
        b.onclick = () => { box.hidden = true; openPage(p); };
        box.appendChild(b);
      });
      box.hidden = false;
    }, 200);
  });

  async function loadMovies() {
    const data = await api('/api/studio/movies');
    state.movies = data.movies || [];
  }

  function movieById(id) {
    return state.movies.find((m) => m.id === id);
  }

  function showMovie(index) {
    if (!state.movies.length) return;
    state.movieIndex = (index + state.movies.length) % state.movies.length;
    const movie = state.movies[state.movieIndex];
    const draft = state.movieEdits[movie.id] || {};
    $('movieCount').textContent = 'Movie ' + (state.movieIndex + 1) + ' of ' + state.movies.length;
    $('movieTitle').value = draft.t != null ? draft.t : movie.t;
    $('movieDesc').value = draft.desc != null ? draft.desc : movie.desc;
    $('movieThumb').src = draft.th || movie.th || '';
    $('movieSheet').hidden = false;
  }

  function rememberMovie() {
    const movie = state.movies[state.movieIndex];
    if (!movie) return;
    state.movieEdits[movie.id] = {
      id: movie.id,
      t: $('movieTitle').value,
      desc: $('movieDesc').value,
      th: (state.movieEdits[movie.id] && state.movieEdits[movie.id].th) || movie.th,
    };
  }

  async function openMovies(id) {
    if (!state.movies.length) await loadMovies();
    const idx = id ? Math.max(0, state.movies.findIndex((m) => m.id === id)) : 0;
    showMovie(idx);
  }

  $('openMovies').onclick = () => openMovies();
  $('openMoviesDock').onclick = () => openMovies();
  $('movieClose').onclick = () => { rememberMovie(); $('movieSheet').hidden = true; };
  $('moviePrev').onclick = () => { rememberMovie(); showMovie(state.movieIndex - 1); };
  $('movieNext').onclick = () => { rememberMovie(); showMovie(state.movieIndex + 1); };
  $('moviePrevTop').onclick = () => { rememberMovie(); showMovie(state.movieIndex - 1); };
  $('movieNextTop').onclick = () => { rememberMovie(); showMovie(state.movieIndex + 1); };
  $('moviePoster').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    const base64 = btoa(s);
    const dest = 'images/studio/' + Date.now() + '-' + file.name.replace(/[^a-zA-Z0-9._-]/g, '');
    state.uploads.push({ path: dest, base64 });
    rememberMovie();
    const movie = state.movies[state.movieIndex];
    state.movieEdits[movie.id].th = '/' + dest;
    $('movieThumb').src = URL.createObjectURL(file);
  };

  window.addEventListener('message', (ev) => {
    const msg = ev.data || {};
    if (msg.source !== 'trd-studio') return;
    if (msg.type === 'movie') openMovies(msg.id);
    if (msg.type === 'text') state.edits.push({ kind: 'text', original: msg.original, next: msg.next, before: msg.before, after: msg.after });
    if (msg.type === 'attr') state.edits.push({ kind: 'attr', attr: msg.attr, original: msg.original, next: msg.next, hint: msg.hint });
    if (msg.type === 'select') state.selected = { text: msg.text || '', html: msg.html || '' };
    if (msg.type === 'image') {
      const next = prompt('New image address, or leave blank to keep the current one', msg.src);
      if (next && next !== msg.src) {
        state.edits.push({ kind: 'attr', attr: 'src', original: msg.src, next: next, hint: '' });
        setStatus('Image change ready. Preview, then Publish.');
      }
    }
    if (msg.type === 'ready') setStatus('Editing ' + state.path + '. Tap a movie card to change its title and description.');
  });

  function draftBody() {
    rememberMovieSafe();
    return {
      path: state.path,
      edits: state.edits,
      movies: Object.values(state.movieEdits),
      uploads: state.uploads,
    };
  }
  function rememberMovieSafe() {
    if (!$('movieSheet').hidden) rememberMovie();
  }

  async function preview() {
    setStatus('Checking changes…');
    const draft = await api('/api/studio/draft', draftBody());
    $('diffBox').textContent = (draft.diffs || []).join('\n\n') || 'No changes yet.';
    $('guardBox').textContent = draft.ok ? 'Looks safe to publish.' : (draft.errors || []).join(' ');
    $('confirmPublish').disabled = !draft.ok;
    $('diffSheet').hidden = false;
  }

  async function publish() {
    $('diffSheet').hidden = true;
    setStatus('Publishing…');
    try {
      const result = await api('/api/studio/publish', draftBody());
      setStatus('Published. Waiting for the live site…');
      const needle = (state.edits[0] && state.edits[0].next) || (Object.values(state.movieEdits)[0] && Object.values(state.movieEdits)[0].t) || '';
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 4000));
        const live = await api('/api/studio/live?path=' + encodeURIComponent(state.path) + '&q=' + encodeURIComponent(needle));
        if (live.live) {
          setStatus('Live on the site.');
          state.edits = [];
          state.movieEdits = {};
          state.uploads = [];
          return;
        }
        setStatus('Published. Still waiting for the live site…');
      }
      setStatus('Published. The live site can take a minute to catch up.');
    } catch (err) {
      setStatus(err.message);
    }
  }

  $('moviePreview').onclick = preview;
  $('previewBtn').onclick = preview;
  $('previewDock').onclick = preview;
  $('diffClose').onclick = () => { $('diffSheet').hidden = true; };
  $('publishBtn').onclick = preview;
  $('publishDock').onclick = preview;
  $('confirmPublish').onclick = publish;

  $('undoBtn').onclick = async () => {
    if (!confirm('Restore the previous published version of this page?')) return;
    setStatus('Restoring…');
    try {
      await api('/api/studio/undo', { path: state.path });
      setStatus('Previous version restored. Waiting for the live site…');
      openPage(state.path);
    } catch (err) {
      setStatus(err.message);
    }
  };

  function bossPayload() {
    return {
      question: $('bossQ').value,
      pageUrl: 'https://therubberduck.net/' + state.path,
      path: state.path,
      selectedText: state.selected.text,
      selectedHtml: state.selected.html,
    };
  }
  function openBoss() { $('bossSheet').hidden = false; }
  $('bossBtn').onclick = openBoss;
  $('bossDock').onclick = openBoss;
  $('bossClose').onclick = () => { $('bossSheet').hidden = true; };
  $('bossSend').onclick = async () => {
    $('bossMsg').textContent = 'Sending…';
    try {
      await api('/api/studio/boss', bossPayload());
      $('bossMsg').textContent = 'Sent. Boss Bot will answer in your chat app.';
    } catch (err) {
      $('bossMsg').textContent = err.message + ' You can copy the note instead.';
    }
  };
  $('bossCopy').onclick = async () => {
    const p = bossPayload();
    const text = [
      'Boss Bot, studio question',
      'Page: ' + p.pageUrl,
      'Selected text: ' + p.selectedText,
      'Selected HTML: ' + p.selectedHtml,
      'Question: ' + p.question,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    $('bossMsg').textContent = 'Copied. Paste it to Boss Bot.';
  };

  boot();
})();
