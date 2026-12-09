/* BookNest e-library demo — all front end, no backend.
   Data: window.LIBRARY (library-data.js, built by tools/build_library.py)
   User activity is kept in localStorage (key below). */
'use strict';
const LIB = window.LIBRARY || [];
const CATS = ['All', 'Literature', 'Science', 'Business', 'History', 'Self-Help'];
const CAT_COLORS = { Literature: ['#3a7bd5', '#00d2ff'], Science: ['#134e5e', '#71b280'], Business: ['#8e0e00', '#e2532d'], History: ['#5a3f37', '#b08d57'], 'Self-Help': ['#ee9ca7', '#f6b26b'] };
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WPM_READ = 230, WPM_LISTEN = 150;

/* =====================================================================
   1. Prepare books: flat paragraph list per book (gi = global index)
   ===================================================================== */
LIB.forEach((b, bi) => {
  b.bi = bi; b.flat = []; b.words = 0;
  b.chapters.forEach((ch, ci) => {
    ch.ci = ci; ch.start = b.flat.length; ch.words = 0;
    ch.sections.forEach((s, si) => {
      s.start = b.flat.length;
      s.paras.forEach((p, pi) => {
        const w = p.text.split(/\s+/).length;
        b.flat.push({ ci, si, pi, page: p.page, text: p.text, w, cw: ch.words });
        ch.words += w; b.words += w;
      });
    });
    ch.end = b.flat.length - 1;
  });
});
const byId = id => LIB.find(b => b.id === id);
const fmtTime = sec => { sec = Math.max(0, Math.round(sec)); return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

/* =====================================================================
   2. Saved user state (localStorage) with sample activity
   ===================================================================== */
const KEY = 'booknest:v2';
function giAt(id, ci, frac) { const b = byId(id); const ch = b.chapters[ci]; return Math.round(ch.start + (ch.end - ch.start) * frac); }
function seedState() {
  const now = Date.now(), h = 3600e3;
  return {
    fav: ['habits', 'pg1661', 'pg2680'],
    visits: { habits: 7, pg1661: 5, pg11: 4, pg132: 3, pg2680: 2 },
    read: {
      habits: { gi: giAt('habits', 3, .5), at: now - 2 * h },
      pg1661: { gi: giAt('pg1661', 1, .3), at: now - 20 * h },
      pg11: { gi: giAt('pg11', 5, .1), at: now - 50 * h },
    },
    listen: {
      pg21: { gi: giAt('pg21', 0, .4), at: now - 3 * h },
      pg11: { gi: giAt('pg11', 0, .6), at: now - 26 * h },
      pg2680: { gi: giAt('pg2680', 1, .2), at: now - 70 * h },
    },
    saved: [{ id: 's1', b: 'habits', gi: giAt('habits', 3, .3), at: now - 5 * h }],
    comments: [{ id: 'c1', b: 'pg132', gi: byId('pg132').chapters[2].start + 17, note: 'Great line for business strategy too.', at: now - 30 * h }],
    notifs: [
      { id: 'n1', icon: '📚', text: '8 classic books were added to your library', at: now - 1 * h, read: false, view: 'discover' },
      { id: 'n2', icon: '🎧', text: 'New: press ▶ on any chapter to listen to it', at: now - 4 * h, read: false },
      { id: 'n3', icon: '🔥', text: 'You read 3 days in a row. Keep the streak going!', at: now - 26 * h, read: true, view: 'mybooks' },
    ],
    searches: [],
    settings: { dark: false, fontSize: 17, font: 'serif', rate: 1, voice: '', highlight: true },
  };
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || seedState(); } catch { S = seedState(); }
S = Object.assign(seedState(), S);  // fill any missing keys
S.settings = Object.assign(seedState().settings, S.settings);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
function notify(icon, text, extra = {}) {
  S.notifs.unshift({ id: 'n' + Date.now() + Math.random(), icon, text, at: Date.now(), read: false, ...extra });
  S.notifs = S.notifs.slice(0, 30); save(); renderBell();
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200);
}

/* =====================================================================
   3. Search index (inverted index over every book, chapter, section, passage)
   ===================================================================== */
const STOP = new Set('a an the and or of to in on for is it its be are was were i you your my me we our how what why do does did with that this at by as from into not no can will he she his her they them their there then than so if but all any had has have been which who whom upon unto thou thy thee'.split(' '));
function stem(w) {
  w = w.toLowerCase().replace(/[’']s$/, '').replace(/[’']/g, '');
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('es') && /(ch|sh|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) w = w.slice(0, -1);
  if (w.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss)$/.test(w)) w = w.slice(0, -1);
  return w;
}
const tokens = s => (s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+(?:['’][a-z]+)?/g) || []);
const terms = s => tokens(s).filter(t => !STOP.has(t)).map(stem);

// related words: lets a reader search by idea, not only exact words
const RELATED = {
  smok: ['bad', 'habit', 'cigarette'], quit: ['break', 'stop'], gym: ['exercise', 'workout'], workout: ['exercise'],
  weight: ['lose', 'diet', 'eat'], motivation: ['willpower'], willpower: ['motivation'], fail: ['mistake', 'slip'],
  mistake: ['slip', 'fail', 'error'], start: ['begin'], begin: ['start'], small: ['little', 'tiny'], tiny: ['small'],
  trigger: ['reminder', 'cue'], cue: ['reminder', 'trigger'], identity: ['believe', 'person'],
  detective: ['holmes', 'watson', 'mystery', 'crime'], mystery: ['holmes', 'crime', 'case'], crime: ['murder', 'thief', 'robbery'],
  murder: ['kill', 'death', 'crime'], police: ['inspector', 'lestrade'], war: ['battle', 'army', 'soldier', 'enemy'],
  battle: ['war', 'fight', 'army'], strategy: ['plan', 'stratagem', 'tactic'], enemy: ['foe', 'opponent'],
  leader: ['general', 'prince', 'king', 'ruler'], leadership: ['general', 'prince', 'ruler'], king: ['prince', 'ruler', 'queen'],
  power: ['prince', 'state', 'rule'], evolution: ['natural', 'selection', 'species', 'variation'], animal: ['species', 'creature', 'beast'],
  bird: ['pigeon', 'finch', 'fowl'], dog: ['hound', 'dogs'], money: ['wealth', 'gold', 'coin', 'rich'], rich: ['wealth', 'money', 'gold'],
  death: ['die', 'dead', 'mortal'], die: ['death', 'dead'], happy: ['happiness', 'joy', 'content'], anger: ['angry', 'wrath', 'passion'],
  calm: ['tranquil', 'peace', 'quiet'], virtue: ['moral', 'good'], moral: ['virtue', 'lesson'], lesson: ['moral'],
  cat: ['cheshire', 'dinah'], rabbit: ['hare'], queen: ['king', 'hearts'], dream: ['sleep', 'wonderland'],
  print: ['printer', 'press', 'newspaper'], business: ['trade', 'shop', 'money'], work: ['labour', 'industry', 'job'],
  fox: ['cunning', 'crafty'], lion: ['beast', 'king'], wolf: ['wolves', 'lamb'],
};
function expand(qt) {
  const out = new Map(qt.map(t => [t, 1]));
  qt.forEach(t => (RELATED[t] || []).forEach(r => { r = stem(r); if (!out.has(r)) out.set(r, .35); }));
  return out;
}

const DOCS = [];          // {type, bi, ci, si, gi, text}
const POST = new Map();   // term -> [docIdx, tf, docIdx, tf, ...]
let VOCAB = [], AVGLEN = 1;
const DLEN = [];
(function buildIndex() {
  const t0 = performance.now();
  LIB.forEach(b => {
    DOCS.push({ type: 'book', bi: b.bi, text: `${b.title} ${b.author} ${b.categories.join(' ')} ${b.tags.join(' ')}` });
    b.chapters.forEach(ch => {
      DOCS.push({ type: 'chapter', bi: b.bi, ci: ch.ci, gi: ch.start, text: ch.title });
      ch.sections.forEach((s, si) => {
        if (s.title !== 'Introduction') DOCS.push({ type: 'section', bi: b.bi, ci: ch.ci, si, gi: s.start, text: s.title });
      });
    });
    b.flat.forEach((p, gi) => DOCS.push({ type: 'text', bi: b.bi, ci: p.ci, si: p.si, gi, text: p.text }));
  });
  let total = 0;
  DOCS.forEach((d, i) => {
    const tf = new Map();
    for (const t of terms(d.text)) tf.set(t, (tf.get(t) || 0) + 1);
    let len = 0;
    tf.forEach((n, t) => { len += n; let p = POST.get(t); if (!p) POST.set(t, p = []); p.push(i, n); });
    DLEN[i] = len || 1; total += len;
  });
  AVGLEN = total / DOCS.length;
  VOCAB = [...POST.keys()].sort();
  console.log(`Indexed ${DOCS.length} items, ${VOCAB.length} words in ${Math.round(performance.now() - t0)} ms`);
})();

function vocabWithPrefix(p) {   // binary search in sorted vocabulary
  let lo = 0, hi = VOCAB.length;
  while (lo < hi) { const m = (lo + hi) >> 1; VOCAB[m] < p ? lo = m + 1 : hi = m; }
  const out = [];
  for (let i = lo; i < VOCAB.length && VOCAB[i].startsWith(p) && out.length < 40; i++) out.push(VOCAB[i]);
  return out;
}

function bookAllowed(b, f) {
  if (f.book != null && b.bi !== f.book) return false;
  if (f.cat !== 'All' && !b.categories.includes(f.cat)) return false;
  const y = b.year;
  switch (f.year) {
    case 'ancient': return y != null && y < 1000;
    case 'early': return y != null && y >= 1000 && y < 1800;
    case '1800s': return y != null && y >= 1800 && y < 1900;
    case 'modern': return y == null || y >= 1900;
  }
  return true;
}

function search(q, f) {
  const res = { book: [], chapter: [], section: [], text: [] };
  const qt = terms(q), phrase = q.trim().toLowerCase();
  if (!qt.length) return res;
  const allowed = LIB.map(b => bookAllowed(b, f));
  const score = new Float64Array(DOCS.length), hits = new Uint16Array(DOCS.length);
  const N = DOCS.length, k1 = 1.2, B = .75;
  const weights = expand(qt);
  [...weights].forEach(([t, w]) => {
    const bit = qt.indexOf(t);
    // typed words also match longer forms (natur -> nature, natural); related words match exactly
    const forms = (w === 1 && t.length >= 4) ? vocabWithPrefix(t) : (POST.has(t) ? [t] : []);
    for (const v of forms) {
      const post = POST.get(v), df = post.length / 2;
      const idf = Math.log(1 + (N - df + .5) / (df + .5)) * (v === t ? 1 : .75);
      for (let i = 0; i < post.length; i += 2) {
        const d = post[i], tf = post[i + 1];
        if (!allowed[DOCS[d].bi]) continue;
        score[d] += w * idf * tf * (k1 + 1) / (tf + k1 * (1 - B + B * DLEN[d] / AVGLEN));
        if (bit >= 0 && w === 1) hits[d] |= 1 << Math.min(bit, 15);
      }
    }
  });
  const need = Math.min(qt.length, 16);
  const cand = [];
  for (let d = 0; d < N; d++) {
    if (!score[d]) continue;
    const doc = DOCS[d];
    if (f.scope !== 'all' && f.scope !== doc.type) continue;
    let s = score[d];
    let matched = 0; for (let x = hits[d]; x; x &= x - 1) matched++;
    if (!matched) continue;                                         // related words only boost, never match alone
    if (doc.type !== 'text' && matched < Math.ceil(need / 2)) continue; // titles must contain most of the words
    s *= .25 + .75 * (matched / need);              // reward docs containing all words
    if (doc.type !== 'text') s *= 1.8;              // titles are strong signals
    cand.push({ d, s, doc, matched });
  }
  if (phrase.length > 3) cand.forEach(c => { if (c.doc.text.toLowerCase().includes(phrase)) c.s *= 2.5; });
  // only keep weak matches if there are few strong ones
  cand.sort((a, b) => b.s - a.s);
  cand.forEach(c => res[c.doc.type].push(c));
  return res;
}

function hlRegex(q) {
  const qs = [...expand(terms(q)).keys()].filter(t => t.length > 1);
  if (!qs.length) return null;
  return new RegExp(`\\b(${qs.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[a-z’']*`, 'gi');
}
function highlight(text, q) {
  const re = q && hlRegex(q);
  return re ? esc(text).replace(re, m => `<mark>${m}</mark>`) : esc(text);
}
function snippet(text, q, len = 280) {
  if (text.length <= len) return highlight(text, q);
  const low = text.toLowerCase();
  let at = low.indexOf(q.trim().toLowerCase());
  if (at < 0) { const re = hlRegex(q); const m = re && re.exec(text); at = m ? m.index : 0; }
  let start = Math.max(0, at - 90);
  if (start) start = text.indexOf(' ', start) + 1;
  const cut = text.slice(start, start + len);
  return (start ? '… ' : '') + highlight(cut.slice(0, cut.lastIndexOf(' ')), q) + ' …';
}

/* =====================================================================
   4. UI state + small render helpers
   ===================================================================== */
const UI = { view: 'home', cat: 'All', year: 'all', scope: 'all', book: null, q: '', limit: 10, chLimit: 9 };
const filters = () => ({ cat: UI.cat, year: UI.year, scope: UI.scope, book: UI.book });

function coverHTML(b, { big = false, star = true, trend = false, prog = null } = {}) {
  const light = b.id === 'habits';
  const bg = light ? 'linear-gradient(160deg,#fff,#efefef 60%,#e2e2e2)' : `linear-gradient(155deg,${b.cover[0]},${b.cover[1]})`;
  const title = light ? 'TRANSFORM <b>YOUR</b> HABITS' : esc(b.title);
  return `<div class="cover ${big ? 'big' : ''} ${light ? 'light' : ''}" style="background:${bg}" data-act="book" data-b="${b.bi}" title="${esc(b.title)}">
    ${star ? `<button class="star ${S.fav.includes(b.id) ? 'on' : ''}" data-act="fav" data-b="${b.bi}" title="Favorite">★</button>` : ''}
    ${trend ? '<span class="trend">🔥 Trending</span>' : ''}
    <div class="ct">${title}</div><div class="cl"></div>
    <div class="ca">${esc(b.author)}</div><div class="shade"></div><div class="cy">${esc(b.yearLabel)}</div>
    ${prog != null ? `<div class="prog" style="width:${prog}%"></div>` : ''}
  </div>`;
}
function miniHTML(b) {
  const light = b.id === 'habits';
  const bg = light ? '#fff' : `linear-gradient(155deg,${b.cover[0]},${b.cover[1]})`;
  return `<div class="mini ${light ? 'light' : ''}" style="background:${bg}">${esc(b.title.slice(0, 34))}</div>`;
}
const readPct = b => S.read[b.id] ? Math.round((S.read[b.id].gi + 1) / b.flat.length * 100) : 0;
function chapterListenTimes(b, gi) {
  const p = b.flat[gi], ch = b.chapters[p.ci];
  return { done: p.cw / WPM_LISTEN * 60, total: ch.words / WPM_LISTEN * 60, ch };
}
const trending = () => Object.entries(S.visits).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0]);
const visibleBooks = () => LIB.filter(b => bookAllowed(b, { cat: UI.cat, year: UI.year, book: null }));

/* =====================================================================
   5. Views
   ===================================================================== */
const view = $('#view');
function go(v) {
  UI.view = v;
  if (v !== 'search') { UI.q = ''; $('#q').value = ''; }
  $$('#side button').forEach(b => b.classList.toggle('on', b.dataset.view === (v === 'search' ? '' : v)));
  render();
  window.scrollTo({ top: 0 });
}
function render() {
  $('#clearQ').hidden = !$('#q').value;
  renderChips();
  if (UI.q.trim()) return renderSearch();
  ({ home: renderHome, discover: renderDiscover, categories: renderCategories, mybooks: renderMyBooks, favorites: renderFavorites, settings: renderSettings }[UI.view] || renderHome)();
}

function renderChips() {
  const ex = ['Sherlock Holmes', 'rabbit hole', 'natural selection', 'never miss twice', 'the fox and the grapes', 'know the enemy', 'moral perfection', 'death', 'identity'];
  const rec = S.searches.slice(0, 4);
  $('#chips').innerHTML = (UI.book != null ? `<span class="tag x" data-act="clearbook">Searching inside: ${esc(LIB[UI.book].title)} ✕</span>` : '') +
    (rec.length ? `<span>Recent:</span>${rec.map(t => `<button class="recent" data-act="try" data-q="${esc(t)}">${esc(t)}</button>`).join('')}` : '') +
    `<span>Try:</span>${ex.map(t => `<button data-act="try" data-q="${esc(t)}">${esc(t)}</button>`).join('')}`;
}

function renderHome() {
  const books = visibleBooks(), tr = trending();
  const lastByTime = obj => Object.entries(obj).filter(([id]) => byId(id) && books.includes(byId(id))).sort((a, b) => b[1].at - a[1].at).slice(0, 3);
  const most = Object.entries(S.visits).filter(([id]) => books.includes(byId(id))).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const favBook = byId(Object.entries(S.visits).sort((a, b) => b[1] - a[1])[0]?.[0]) || byId(S.fav[0]);
  const writer = favoriteWriter();
  view.innerHTML = `
    <h2>My Library <span class="muted" style="font-size:14px;font-weight:400">${UI.cat === 'All' ? '' : '· ' + UI.cat} ${books.length} books</span>
      <span class="sp"><button class="round" data-act="scroll" data-d="-1" title="Scroll left">‹</button><button class="round" data-act="scroll" data-d="1" title="Scroll right">›</button></span></h2>
    ${books.length ? `<div class="carousel" id="carousel">${books.map(b => coverHTML(b, { trend: tr.includes(b.id), prog: readPct(b) || null })).join('')}</div>`
      : `<div class="empty">No books match this category and year. <button class="btn ghost" data-act="resetfilters">Show all books</button></div>`}
    <div class="cols">
      <div><h3>Most Visited</h3>${most.map(([id, n]) => { const b = byId(id); return `
        <div class="row" data-act="book" data-b="${b.bi}">${miniHTML(b)}<div class="grow"><div class="tt">${esc(b.title)}</div><div class="st">${esc(b.author)} · ${n} visits</div></div>
        <button class="go" data-act="read" data-b="${b.bi}" title="Read">◎</button></div>`; }).join('') || '<div class="empty">Open a book to see it here.</div>'}</div>
      <div><h3>What I Listened To</h3>${lastByTime(S.listen).map(([id, st]) => { const b = byId(id); const t = chapterListenTimes(b, st.gi); return `
        <div class="row" data-act="book" data-b="${b.bi}">${miniHTML(b)}<div class="grow"><div class="tt">${esc(b.title)}</div>
        <div class="bar"><i style="width:${Math.round(t.done / t.total * 100)}%"></i></div><div class="times"><span>${fmtTime(t.done)}</span><span>${fmtTime(t.total)}</span></div></div>
        <button class="go solid" data-act="listen" data-b="${b.bi}" data-gi="${st.gi}" title="Resume listening">▶</button></div>`; }).join('') || '<div class="empty">Press ▶ in any book to listen.</div>'}</div>
      <div><h3>What I Read</h3>${lastByTime(S.read).map(([id, st]) => { const b = byId(id); const p = b.flat[st.gi]; return `
        <div class="row" data-act="read" data-b="${b.bi}" data-gi="${st.gi}">${miniHTML(b)}<div class="grow"><div class="tt">${esc(b.title)}</div>
        <div class="st">${esc(b.chapters[p.ci].title.slice(0, 40))} · ${readPct(b)}%</div><div class="bar"><i style="width:${readPct(b)}%"></i></div></div>
        <button class="go" title="Continue reading">◎</button></div>`; }).join('') || '<div class="empty">Books you read will show here.</div>'}</div>
      <div><h3>&nbsp;</h3>
        <div class="profile"><span class="avatar">S</span><div><b style="font-size:14px">Sophia Carter</b><div class="muted" style="font-size:12px">@sophiacarter · ${S.fav.length} favorites</div></div></div>
        <div class="tiles">
          <button class="tile" data-act="writer"><span class="muted">My Favorite Writer</span><b style="font-size:13px">${esc(writer || '—')}</b></button>
          <button class="tile" data-act="book" data-b="${favBook ? favBook.bi : 0}"><span class="muted">My Favorite Book</span><b style="font-size:13px;text-align:center">${esc(favBook ? favBook.title : '—')}</b></button>
          <button class="tile" data-act="savedlist"><span class="muted">Saved</span><b>${S.saved.length}</b></button>
          <button class="tile" data-act="commentlist"><span class="muted">Comment</span><b>${S.comments.length}</b></button>
        </div></div>
    </div>`;
}
function favoriteWriter() {
  const score = {};
  LIB.forEach(b => score[b.author] = (S.visits[b.id] || 0) + (S.fav.includes(b.id) ? 3 : 0));
  const top = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] ? top[0] : '';
}

function renderDiscover() {
  const sort = UI.sort || 'popular';
  const books = visibleBooks().slice().sort({
    popular: (a, b) => (S.visits[b.id] || 0) - (S.visits[a.id] || 0),
    title: (a, b) => a.title.localeCompare(b.title), author: (a, b) => a.author.localeCompare(b.author),
    year: (a, b) => (a.year ?? 3000) - (b.year ?? 3000), long: (a, b) => b.words - a.words,
  }[sort]);
  view.innerHTML = `<h2>Discover <span class="muted" style="font-size:14px;font-weight:400">${books.length} books${UI.cat !== 'All' ? ' in ' + UI.cat : ''}</span>
    <span class="sp"><select class="pill" id="sortSel" style="padding:8px 34px 8px 14px">
      ${[['popular', 'Most popular'], ['title', 'Title A–Z'], ['author', 'Author A–Z'], ['year', 'Oldest first'], ['long', 'Longest first']].map(([v, l]) => `<option value="${v}" ${v === sort ? 'selected' : ''}>${l}</option>`).join('')}
    </select></span></h2>
    ${books.length ? `<div class="shelfgrid">${books.map(b => `<div>${coverHTML(b, { prog: readPct(b) || null })}
      <div class="meta">${esc(b.title)}<small>${esc(b.author)} · ${esc(b.yearLabel)} · ${b.chapters.length} ch.</small></div></div>`).join('')}</div>`
      : `<div class="empty">No books match these filters. <button class="btn ghost" data-act="resetfilters">Clear filters</button></div>`}`;
  $('#sortSel').onchange = e => { UI.sort = e.target.value; render(); };
}

function renderCategories() {
  view.innerHTML = `<h2>Categories</h2><div class="catgrid">${CATS.slice(1).map(c => {
    const n = LIB.filter(b => b.categories.includes(c));
    const [a, z] = CAT_COLORS[c];
    return `<button class="catcard" style="background:linear-gradient(135deg,${a},${z})" data-act="cat" data-c="${c}" data-then="discover">
      <b>${c}</b><span>${n.length} book${n.length === 1 ? '' : 's'}<br>${n.map(b => esc(b.title)).join(' · ')}</span></button>`;
  }).join('')}</div>`;
}

function renderMyBooks() {
  const ids = [...new Set([...Object.keys(S.read), ...Object.keys(S.listen)])].filter(byId)
    .sort((a, b) => Math.max(S.read[b]?.at || 0, S.listen[b]?.at || 0) - Math.max(S.read[a]?.at || 0, S.listen[a]?.at || 0));
  view.innerHTML = `<h2>My Books <span class="muted" style="font-size:14px;font-weight:400">reading &amp; listening progress</span></h2>
    ${ids.map(id => {
      const b = byId(id), r = S.read[id], l = S.listen[id];
      return `<div class="row" style="cursor:default">${miniHTML(b)}<div class="grow"><div class="tt">${esc(b.title)}</div>
        <div class="st">${r ? `📖 ${readPct(b)}% read · ${esc(b.chapters[b.flat[r.gi].ci].title.slice(0, 50))} · ${ago(r.at)}` : '📖 not started'}</div>
        <div class="bar"><i style="width:${readPct(b)}%"></i></div>
        <div class="st" style="margin-top:6px">${l ? `🎧 listening: ${esc(b.chapters[b.flat[l.gi].ci].title.slice(0, 50))} · ${ago(l.at)}` : '🎧 not listened yet'}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
          <button class="btn" data-act="read" data-b="${b.bi}" ${r ? `data-gi="${r.gi}"` : ''}>${r ? 'Continue' : 'Start'}</button>
          <button class="btn ghost" data-act="listen" data-b="${b.bi}" ${l ? `data-gi="${l.gi}"` : ''}>▶ Listen</button>
          <button class="btn danger" data-act="resetprog" data-b="${b.bi}" title="Remove progress">✕</button></div></div>`;
    }).join('') || '<div class="empty">You have not started any book yet. Open one from Home or Discover.</div>'}`;
}

function savedListHTML() {
  return S.saved.map(s => { const b = byId(s.b); if (!b) return ''; const p = b.flat[s.gi]; return `<div class="listitem">${miniHTML(b)}<div class="grow">
    <div class="st muted" style="font-size:12px">${esc(b.title)} · ${esc(b.chapters[p.ci].title)} · p. ${p.page} · saved ${ago(s.at)}</div>
    <div class="q">${esc(p.text)}</div></div><div class="acts">
    <button class="go" data-act="read" data-b="${b.bi}" data-gi="${s.gi}" data-focus="1" title="Open">◎</button>
    <button class="go" data-act="unsave" data-id="${s.id}" title="Remove">✕</button></div></div>`; }).join('') || '<div class="empty">No saved passages yet. In the reader, hover a paragraph and press ★.</div>';
}
function commentListHTML() {
  return S.comments.map(c => { const b = byId(c.b); if (!b) return ''; const p = b.flat[c.gi]; return `<div class="listitem">${miniHTML(b)}<div class="grow">
    <div class="st muted" style="font-size:12px">${esc(b.title)} · ${esc(b.chapters[p.ci].title)} · ${ago(c.at)}</div>
    <div class="q">${esc(p.text)}</div><div class="c">💬 ${esc(c.note)}</div></div><div class="acts">
    <button class="go" data-act="read" data-b="${b.bi}" data-gi="${c.gi}" data-focus="1" title="Open">◎</button>
    <button class="go" data-act="editcomment" data-id="${c.id}" title="Edit">✎</button>
    <button class="go" data-act="delcomment" data-id="${c.id}" title="Delete">✕</button></div></div>`; }).join('') || '<div class="empty">No comments yet. In the reader, hover a paragraph and press 💬.</div>';
}
function renderFavorites() {
  const favs = S.fav.map(byId).filter(Boolean);
  view.innerHTML = `<h2>Favorite books <span class="muted" style="font-size:14px;font-weight:400">${favs.length}</span></h2>
    ${favs.length ? `<div class="carousel">${favs.map(b => coverHTML(b)).join('')}</div>` : '<div class="empty">Tap ★ on any cover to add it here.</div>'}
    <h2>Saved passages <span class="muted" style="font-size:14px;font-weight:400">${S.saved.length}</span></h2><div class="settings">${savedListHTML()}</div>
    <h2>My comments <span class="muted" style="font-size:14px;font-weight:400">${S.comments.length}</span></h2><div class="settings">${commentListHTML()}</div>`;
}

function renderSettings() {
  const st = S.settings;
  const voices = ('speechSynthesis' in window) ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : [];
  view.innerHTML = `<h2>Settings</h2><div class="settings">
    <div class="setrow"><div class="grow">Dark mode<small>Also the ☾ button at the top</small></div><button class="switch ${st.dark ? 'on' : ''}" data-act="toggle" data-k="dark"></button></div>
    <div class="setrow"><div class="grow">Reader text size<small id="fsLabel">${st.fontSize}px</small></div><input type="range" min="14" max="24" value="${st.fontSize}" id="fsRange"></div>
    <div class="setrow"><div class="grow">Reader font</div><select class="pill" id="fontSel"><option value="serif" ${st.font === 'serif' ? 'selected' : ''}>Serif (book style)</option><option value="sans" ${st.font === 'sans' ? 'selected' : ''}>Sans-serif</option></select></div>
    <div class="setrow"><div class="grow">Highlight search words in the reader</div><button class="switch ${st.highlight ? 'on' : ''}" data-act="toggle" data-k="highlight"></button></div>
    <div class="setrow"><div class="grow">Listening voice<small>${'speechSynthesis' in window ? 'Uses your browser\'s built-in text-to-speech' : 'Not supported in this browser'}</small></div>
      <select class="pill" id="voiceSel"><option value="">Default voice</option>${voices.map(v => `<option ${v.name === st.voice ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
    <div class="setrow"><div class="grow">Listening speed</div><select class="pill" id="rateSel">${['.8', '1', '1.25', '1.5', '2'].map(r => `<option value="${r}" ${+r === +st.rate ? 'selected' : ''}>${r}×</option>`).join('')}</select></div>
    <div class="setrow"><div class="grow">Search history<small>${S.searches.length} recent searches</small></div><button class="btn ghost" data-act="clearhistory">Clear</button></div>
    <div class="setrow"><div class="grow">Reset demo data<small>Restores the sample favorites, progress, saved passages, comments and notifications</small></div><button class="btn danger" data-act="resetall">Reset</button></div>
  </div>
  <h2>About this demo</h2><div class="settings" style="padding:16px 22px;font-size:14px;line-height:1.6">
    ${LIB.length} books · ${LIB.reduce((n, b) => n + b.chapters.length, 0)} chapters · ${LIB.reduce((n, b) => n + b.flat.length, 0).toLocaleString()} passages indexed for search.<br>
    ${LIB.map(b => `<span class="muted">${esc(b.title)}: ${esc(b.source)}</span>`).join('<br>')}</div>`;
  $('#fsRange').oninput = e => { st.fontSize = +e.target.value; $('#fsLabel').textContent = st.fontSize + 'px'; save(); applyReaderStyle(); };
  $('#fontSel').onchange = e => { st.font = e.target.value; save(); applyReaderStyle(); };
  $('#voiceSel').onchange = e => { st.voice = e.target.value; save(); toast('Voice saved'); };
  $('#rateSel').onchange = e => { st.rate = +e.target.value; $('#pRate').value = String(st.rate); save(); toast('Speed saved'); };
}

function renderSearch() {
  const q = UI.q, r = search(q, filters());
  const total = r.book.length + r.chapter.length + r.section.length + r.text.length;
  const top = r.text.length ? r.text[0].s : 1;
  const where = d => { const b = LIB[d.bi], ch = b.chapters[d.ci], sec = ch.sections[d.si]; return { b, ch, sec }; };
  const fTags = [UI.cat !== 'All' && `<span class="tag x" data-act="cat" data-c="All">${UI.cat} ✕</span>`,
    UI.year !== 'all' && `<span class="tag x" data-act="clearyear">${$('#yearSel').selectedOptions[0].text} ✕</span>`,
    UI.scope !== 'all' && `<span class="tag x" data-act="clearscope">${$('#scope').selectedOptions[0].text} ✕</span>`].filter(Boolean).join('');
  let h = `<div class="summary"><b>${total.toLocaleString()}</b> result${total === 1 ? '' : 's'} for “${esc(q)}” ${fTags}</div>`;
  if (!total) h += `<div class="empty" style="margin-top:16px">Nothing found${fTags ? ' with these filters' : ''}. Try another word, e.g. <i>reward</i>, <i>queen</i> or <i>battle</i>.
     ${fTags || UI.book != null ? '<br><br><button class="btn ghost" data-act="resetfilters">Search all books</button>' : ''}</div>`;
  if (r.book.length) h += `<h3>Books <small>${r.book.length}</small></h3><div class="grid">${r.book.map(({ doc }) => { const b = LIB[doc.bi]; return `
    <div class="card" data-act="book" data-b="${b.bi}">${miniHTML(b)}<div class="grow"><div class="tt">${highlight(b.title, q)}</div>
    <div class="st">${highlight(b.author, q)} · ${esc(b.yearLabel)} · ${b.categories.join(', ')}</div></div><button class="go solid">›</button></div>`; }).join('')}</div>`;
  if (r.chapter.length) h += `<h3>Chapter titles <small>${r.chapter.length}</small></h3><div class="grid">${r.chapter.slice(0, UI.chLimit).map(({ doc }) => { const { b, ch } = where(doc); return `
    <div class="card" data-act="read" data-b="${b.bi}" data-gi="${ch.start}" data-hl="1"><div class="ic">${ch.ci + 1}</div><div class="grow"><div class="tt">${highlight(ch.title, q)}</div>
    <div class="st">${esc(b.title)} · page ${ch.page}</div></div><button class="go">›</button></div>`; }).join('')}</div>`;
  if (r.section.length) h += `<h3>Section headings <small>${r.section.length}</small></h3><div class="grid">${r.section.slice(0, UI.chLimit).map(({ doc }) => { const { b, ch, sec } = where(doc); return `
    <div class="card" data-act="read" data-b="${b.bi}" data-gi="${sec.start}" data-hl="1"><div class="ic">§</div><div class="grow"><div class="tt">${highlight(sec.title, q)}</div>
    <div class="st">${esc(b.title)} · ${esc(ch.title.slice(0, 40))}</div></div><button class="go">›</button></div>`; }).join('')}</div>`;
  if (r.chapter.length > UI.chLimit || r.section.length > UI.chLimit) h += `<p><button class="more" data-act="morech">Show all chapter and section matches</button></p>`;
  if (r.text.length) {
    const perBook = {}; r.text.forEach(({ doc }) => perBook[doc.bi] = (perBook[doc.bi] || 0) + 1);
    h += `<h3>Inside the story <small>${r.text.length.toLocaleString()} passages · ${Object.entries(perBook).sort((a, b) => b[1] - a[1]).map(([bi, n]) => `${esc(LIB[bi].title)} (${n})`).join(', ')}</small></h3>`;
    h += r.text.slice(0, UI.limit).map(({ doc, s }) => { const { b, ch, sec } = where(doc); const p = b.flat[doc.gi]; return `
      <div class="hit" data-act="read" data-b="${b.bi}" data-gi="${doc.gi}" data-focus="1" data-hl="1">
        <div class="where">${miniHTML(b).replace('class="mini', 'style="width:20px;height:28px;font-size:0;padding:0" class="mini')}<b style="color:var(--ink)">${esc(b.title)}</b> › ${esc(ch.title)}${sec.title !== 'Introduction' ? ` › ${esc(sec.title)}` : ''} · p. ${p.page}
          <span class="score" title="Relevance"><i style="--w:${Math.max(6, Math.round(s / top * 100))}%"></i></span></div>
        <p>${snippet(doc.text, q)}</p></div>`; }).join('');
    if (r.text.length > UI.limit) h += `<button class="more" data-act="more">Show ${Math.min(10, r.text.length - UI.limit)} more passages</button>`;
  }
  view.innerHTML = h;
}

/* =====================================================================
   6. Notifications / user menu
   ===================================================================== */
function renderBell() { $('#bellDot').hidden = !S.notifs.some(n => !n.read); }
function openNotifs() {
  const pop = $('#notifPop');
  pop.innerHTML = `<h4>Notifications <button data-act="readall">Mark all read</button></h4>` +
    (S.notifs.map(n => `<div class="note ${n.read ? '' : 'unread'}" data-act="notif" data-id="${n.id}"><span class="ni">${n.icon}</span>
      <div>${esc(n.text)}<div class="when">${ago(n.at)}</div></div></div>`).join('') || '<div class="empty">No notifications</div>');
  pop.hidden = false; $('#userPop').hidden = true;
}
function openUserMenu() {
  const pop = $('#userPop'); const read = Object.keys(S.read).length;
  pop.innerHTML = `<div class="profile" style="box-shadow:none;padding:4px 6px"><span class="avatar">S</span><div><b>Sophia Carter</b><div class="muted" style="font-size:12px">@sophiacarter</div></div></div>
    <div class="tiles" style="margin:6px 0 10px">
      <div class="tile"><b>${read}</b><span class="muted">books started</span></div>
      <div class="tile"><b>${S.fav.length}</b><span class="muted">favorites</span></div></div>
    ${[['mybooks', '📖 My books'], ['favorites', '♡ Favorites & saved'], ['settings', '⚙ Settings']].map(([v, l]) => `<div class="note" data-act="view" data-v="${v}">${l}</div>`).join('')}
    <div class="note" data-act="resetall">↺ Reset demo data</div>`;
  pop.hidden = false; $('#notifPop').hidden = true;
}

/* =====================================================================
   7. Modals (book details, lists, comment editor)
   ===================================================================== */
function modal(html, onMount) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="ov"><div class="modal"><button class="round close" data-act="closemodal">✕</button>${html}</div></div>`;
  $('#ov').addEventListener('mousedown', e => { if (e.target.id === 'ov') closeModal(); });
  onMount && onMount();
}
const closeModal = () => $('#modalRoot').innerHTML = '';
const modalOpen = () => !!$('#ov');

function openBook(bi) {
  const b = LIB[bi], r = S.read[b.id], cur = r ? b.flat[r.gi].ci : -1;
  modal(`<div class="bookhead">${coverHTML(b, { big: true, star: false })}<div style="flex:1;min-width:0">
      <div>${b.categories.map(c => `<span class="tag x" data-act="cat" data-c="${c}" data-then="discover">${c}</span>`).join(' ')}</div>
      <h1>${esc(b.title)}</h1><div class="muted">${esc(b.author)} · ${esc(b.yearLabel)}</div>
      <div class="muted" style="font-size:13px;margin-top:10px;line-height:1.6">${b.chapters.length} chapters · ${b.pages} pages · ${b.flat.length.toLocaleString()} passages<br>
        ≈ ${Math.round(b.words / WPM_READ / 60 * 10) / 10} h to read · ≈ ${Math.round(b.words / WPM_LISTEN / 60 * 10) / 10} h to listen<br>
        ${S.visits[b.id] || 0} visits${r ? ` · ${readPct(b)}% read` : ''}<br><span style="font-size:12px">${esc(b.source)}</span></div>
      <div class="actions">
        <button class="btn" data-act="read" data-b="${bi}" ${r ? `data-gi="${r.gi}"` : ''}>${r ? 'Continue reading' : 'Start reading'}</button>
        <button class="btn ghost" data-act="listen" data-b="${bi}" ${S.listen[b.id] ? `data-gi="${S.listen[b.id].gi}"` : ''}>▶ ${S.listen[b.id] ? 'Resume' : 'Listen'}</button>
        <button class="btn ghost" data-act="fav" data-b="${bi}" id="favBtn">${S.fav.includes(b.id) ? '★ Favorite' : '☆ Add to favorites'}</button>
        <button class="btn ghost" data-act="searchin" data-b="${bi}">⌕ Search in this book</button>
      </div></div></div>
    <h3>Contents</h3><ul class="toc">${b.chapters.map(ch => `<li class="${ch.ci === cur ? 'cur' : ''}" data-act="read" data-b="${bi}" data-gi="${ch.start}"><em>${ch.ci + 1}</em>${esc(ch.title)}${ch.ci === cur ? ' <span class="tag">reading</span>' : ''}<i>p. ${ch.page} · ${Math.max(1, Math.round(ch.words / WPM_READ))} min</i></li>`).join('')}</ul>`);
}
function openWriters() {
  const authors = [...new Set(LIB.map(b => b.author))].map(a => ({ a, books: LIB.filter(b => b.author === a), score: LIB.filter(b => b.author === a).reduce((n, b) => n + (S.visits[b.id] || 0) + (S.fav.includes(b.id) ? 3 : 0), 0) })).sort((x, y) => y.score - x.score);
  modal(`<h2 style="margin-top:0">Writers</h2><p class="muted" style="font-size:13px;margin-top:-6px">Ranked by your visits and favorites. Your favorite writer: <b>${esc(favoriteWriter() || '—')}</b></p>` +
    authors.map(x => `<div class="listitem">${miniHTML(x.books[0])}<div class="grow"><b>${esc(x.a)}</b><div class="muted" style="font-size:13px">${x.books.map(b => esc(b.title)).join(', ')}</div></div>
    <div class="acts"><button class="btn ghost" data-act="try" data-q="${esc(x.a)}" data-scope="book">Books</button></div></div>`).join(''));
}
function openComment(bi, gi, editId) {
  const b = LIB[bi], p = b.flat[gi], existing = editId && S.comments.find(c => c.id === editId);
  modal(`<h2 style="margin-top:0">${existing ? 'Edit comment' : 'Add a comment'}</h2><div class="muted" style="font-size:13px">${esc(b.title)} · ${esc(b.chapters[p.ci].title)} · p. ${p.page}</div>
    <div class="quote">${esc(p.text.length > 400 ? p.text.slice(0, 400) + '…' : p.text)}</div>
    <textarea id="cText" placeholder="What do you think about this passage?">${existing ? esc(existing.note) : ''}</textarea>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-act="closemodal">Cancel</button><button class="btn" id="cSave">Save comment</button></div>`,
    () => {
      const ta = $('#cText'); ta.focus();
      $('#cSave').onclick = () => {
        const note = ta.value.trim(); if (!note) return toast('Write something first');
        if (existing) { existing.note = note; existing.at = Date.now(); }
        else { S.comments.unshift({ id: 'c' + Date.now(), b: b.id, gi, note, at: Date.now() }); notify('💬', `You commented on “${b.title}”`, { b: b.id, gi }); }
        save(); closeModal(); toast('Comment saved'); refreshAfterChange();
      };
    });
}

/* =====================================================================
   8. Reader
   ===================================================================== */
const R = { bi: null, ci: 0, q: '' };
function applyReaderStyle() {
  const body = $('#rBody');
  body.style.fontSize = S.settings.fontSize + 'px';
  body.style.fontFamily = S.settings.font === 'sans' ? '"Segoe UI",system-ui,sans-serif' : 'Georgia,serif';
}
function openReader(bi, gi = null, { focus = false, q = '', countVisit = true } = {}) {
  const b = LIB[bi];
  if (gi == null) gi = S.read[b.id] ? S.read[b.id].gi : 0;
  gi = Math.max(0, Math.min(gi, b.flat.length - 1));
  if (countVisit && R.bi !== bi) { S.visits[b.id] = (S.visits[b.id] || 0) + 1; save(); }
  R.bi = bi; R.q = S.settings.highlight ? q : '';
  closeModal();
  showChapter(b.flat[gi].ci, gi, focus);
  $('#reader').hidden = false;
  document.body.style.overflow = 'hidden';
}
function showChapter(ci, gi, focus) {
  const b = LIB[R.bi], ch = b.chapters[ci]; R.ci = ci;
  $('#rTop').textContent = `${b.title} · ${b.author} · Chapter ${ci + 1} of ${b.chapters.length}`;
  $('#rTitle').textContent = ch.title;
  $('#rToc').innerHTML = b.chapters.map(c => `<option value="${c.ci}" ${c.ci === ci ? 'selected' : ''}>${c.ci + 1}. ${esc(c.title.slice(0, 60))}</option>`).join('');
  $('#rPrev').disabled = ci === 0; $('#rNext').disabled = ci === b.chapters.length - 1;
  const savedSet = new Set(S.saved.filter(s => s.b === b.id).map(s => s.gi));
  let h = `<h2 style="font-family:'Segoe UI',sans-serif;margin:26px 0 4px">${esc(ch.title)}</h2><div class="muted" style="font:13px 'Segoe UI',sans-serif">≈ ${Math.max(1, Math.round(ch.words / WPM_READ))} min read · page ${ch.page}</div>`;
  ch.sections.forEach(s => {
    if (s.title !== 'Introduction') h += `<h4>${highlight(s.title, R.q)}</h4>`;
    s.paras.forEach((p, pi) => {
      const g = s.start + pi;
      const cm = S.comments.filter(c => c.b === b.id && c.gi === g);
      h += `<div class="p ${savedSet.has(g) ? 'saved' : ''}" data-gi="${g}"><span class="pg">p. ${p.page}</span>${R.q ? highlight(p.text, R.q) : esc(p.text)}
        <span class="pacts"><button data-act="psave" class="${savedSet.has(g) ? 'on' : ''}" title="Save passage">★</button><button data-act="pcomment" title="Comment">💬</button><button data-act="plisten" title="Listen from here">▶</button></span>
        ${cm.map(c => `<div class="cmt"><b>You:</b> ${esc(c.note)}</div>`).join('')}</div>`;
    });
  });
  h += `<div class="rfoot">${ci > 0 ? `<button class="btn ghost" data-act="rch" data-d="-1">‹ ${esc(b.chapters[ci - 1].title.slice(0, 36))}</button>` : '<span></span>'}
        ${ci < b.chapters.length - 1 ? `<button class="btn" data-act="rch" data-d="1">Next: ${esc(b.chapters[ci + 1].title.slice(0, 36))} ›</button>` : '<span class="muted">🎉 The end</span>'}</div>`;
  const body = $('#rBody'); body.innerHTML = h; applyReaderStyle();
  body.scrollTop = 0;
  if (gi != null && gi !== ch.start) {
    const el = body.querySelector(`[data-gi="${gi}"]`);
    if (el) { if (focus) el.classList.add('focus'); requestAnimationFrame(() => body.scrollTop = el.offsetTop - 140); }
  } else if (focus && gi != null) body.querySelector(`[data-gi="${gi}"]`)?.classList.add('focus');
  markSpeaking();
  saveReadProgress(gi ?? ch.start);
}
function saveReadProgress(gi) {
  const b = LIB[R.bi]; if (!b) return;
  S.read[b.id] = { gi, at: Date.now() }; save();
}
$('#rBody').addEventListener('scroll', () => {
  const body = $('#rBody');
  const pct = body.scrollTop / Math.max(1, body.scrollHeight - body.clientHeight);
  $('#rProg').style.width = Math.round(pct * 100) + '%';
  clearTimeout(R.t);
  R.t = setTimeout(() => {
    const top = body.getBoundingClientRect().top + 60;
    const el = [...body.querySelectorAll('.p')].find(p => p.getBoundingClientRect().bottom > top);
    if (el) saveReadProgress(+el.dataset.gi);
    const b = LIB[R.bi], ch = b.chapters[R.ci];
    if (pct > .98 && !R.doneNote?.[`${b.id}:${R.ci}`] && ch.words > 300) {
      R.doneNote = { ...R.doneNote, [`${b.id}:${R.ci}`]: 1 };
      notify('✅', `You finished “${ch.title}” in ${b.title}`, { b: b.id, gi: ch.end });
    }
  }, 300);
});
function closeReader() { $('#reader').hidden = true; document.body.style.overflow = ''; R.bi = null; refreshAfterChange(); }

/* =====================================================================
   9. Listening (browser text-to-speech)
   ===================================================================== */
const P = { bi: null, gi: 0, playing: false, token: 0 };
const ttsOK = 'speechSynthesis' in window;
if (ttsOK) speechSynthesis.onvoiceschanged = () => { if (UI.view === 'settings' && !UI.q) renderSettings(); };
function chunks(text) {  // keep utterances short: some browsers stop long ones
  const parts = text.match(/[^.!?;:]+[.!?;:]*["”’)]*\s*/g) || [text];
  const out = []; let cur = '';
  parts.forEach(s => { if ((cur + s).length > 220 && cur) { out.push(cur); cur = ''; } cur += s; });
  if (cur.trim()) out.push(cur);
  return out;
}
function listen(bi, gi = null) {
  if (!ttsOK) return toast('Listening is not supported in this browser');
  const b = LIB[bi];
  if (gi == null) gi = S.listen[b.id]?.gi ?? (R.bi === bi ? b.chapters[R.ci].start : 0);
  P.bi = bi; P.gi = gi; P.playing = true;
  $('#player').hidden = false;
  if (!S.listen[b.id]) notify('🎧', `Started listening to “${b.title}”`, { b: b.id });
  speakCurrent();
}
function speakCurrent() {
  const token = ++P.token;
  speechSynthesis.cancel();
  const b = LIB[P.bi], p = b.flat[P.gi];
  S.listen[b.id] = { gi: P.gi, at: Date.now() }; save();
  updatePlayer(); markSpeaking(true);
  const voice = speechSynthesis.getVoices().find(v => v.name === S.settings.voice);
  const parts = chunks(p.text);
  let i = 0;
  const next = () => {
    if (token !== P.token || !P.playing) return;
    if (i >= parts.length) {               // paragraph done -> next paragraph
      if (P.gi + 1 >= b.flat.length) { P.playing = false; updatePlayer(); return toast('Finished the book 🎉'); }
      P.gi++; return speakCurrent();
    }
    const u = new SpeechSynthesisUtterance(parts[i++]);
    u.rate = +S.settings.rate || 1; if (voice) u.voice = voice;
    u.onend = next; u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { P.playing = false; updatePlayer(); toast('Speech stopped: ' + e.error); } };
    speechSynthesis.speak(u);
  };
  setTimeout(next, 60);   // small gap after cancel() for Chrome
}
function updatePlayer() {
  if (P.bi == null) return;
  const b = LIB[P.bi], t = chapterListenTimes(b, P.gi);
  $('#pTitle').textContent = `${b.title} — ${t.ch.title}`;
  $('#pSub').textContent = `${fmtTime(t.done)} / ${fmtTime(t.total)} · passage ${P.gi - t.ch.start + 1} of ${t.ch.end - t.ch.start + 1}${P.playing ? '' : ' · paused'}`;
  $('#pBar').style.width = Math.round(t.done / Math.max(1, t.total) * 100) + '%';
  $('#pPlay').textContent = P.playing ? '❚❚' : '▶';
  $('#rListen').textContent = P.playing && R.bi === P.bi ? '❚❚' : '▶';
}
function markSpeaking(scroll) {
  $$('#rBody .p.speaking').forEach(e => e.classList.remove('speaking'));
  if (P.bi == null || R.bi !== P.bi || !P.playing) return;
  const b = LIB[P.bi];
  if (b.flat[P.gi].ci !== R.ci) { if (scroll && !$('#reader').hidden) showChapter(b.flat[P.gi].ci, P.gi); return; }
  const el = $(`#rBody [data-gi="${P.gi}"]`);
  if (el) { el.classList.add('speaking'); if (scroll) { const body = $('#rBody'); if (el.offsetTop < body.scrollTop || el.offsetTop > body.scrollTop + body.clientHeight - 120) body.scrollTop = el.offsetTop - 160; } }
}
function pauseListen() { P.playing = false; P.token++; speechSynthesis.cancel(); updatePlayer(); markSpeaking(); }
$('#pPlay').onclick = () => P.playing ? pauseListen() : (P.playing = true, speakCurrent());
$('#pStop').onclick = () => { pauseListen(); $('#player').hidden = true; P.bi = null; $('#rListen').textContent = '▶'; refreshAfterChange(); };
$('#pRate').value = String(S.settings.rate);
$('#pRate').onchange = e => { S.settings.rate = +e.target.value; save(); if (P.playing) speakCurrent(); };
$('#pOpen').onclick = () => { if (P.bi != null) openReader(P.bi, P.gi, { focus: false, countVisit: R.bi !== P.bi }); markSpeaking(true); };
$('#rListen').onclick = () => {
  if (P.playing && P.bi === R.bi) return pauseListen();
  const b = LIB[R.bi];
  const inCh = P.bi === R.bi && b.flat[P.gi].ci === R.ci;
  listen(R.bi, inCh ? P.gi : b.chapters[R.ci].start);
};

/* =====================================================================
   10. Events
   ===================================================================== */
function refreshAfterChange() { if (!$('#reader').hidden && R.bi != null) return; render(); }
function setCat(c) {
  UI.cat = c; $('#catSel').value = c;
  $$('#cats button').forEach(b => b.classList.toggle('on', b.dataset.c === c));
}
$('#cats').innerHTML = CATS.map(c => `<button data-act="cat" data-c="${c}" class="${c === 'All' ? 'on' : ''}">${c}</button>`).join('');
$('#catSel').innerHTML = CATS.map(c => `<option value="${c}">${c === 'All' ? 'All Category' : c}</option>`).join('');

document.addEventListener('click', e => {
  if (!e.target.closest('.pop,#bell,#userBtn')) { $('#notifPop').hidden = true; $('#userPop').hidden = true; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, bi = el.dataset.b != null ? +el.dataset.b : null;
  const pEl = el.closest('#rBody .p'), pgi = pEl ? +pEl.dataset.gi : null;
  e.stopPropagation();
  switch (a) {
    case 'book': openBook(bi); break;
    case 'read': e.preventDefault(); openReader(bi, el.dataset.gi != null ? +el.dataset.gi : null, { focus: !!el.dataset.focus, q: el.dataset.hl ? UI.q : '' }); break;
    case 'listen': closeModal(); listen(bi, el.dataset.gi != null ? +el.dataset.gi : null); break;
    case 'fav': {
      const b = LIB[bi], i = S.fav.indexOf(b.id);
      if (i >= 0) { S.fav.splice(i, 1); toast(`Removed “${b.title}” from favorites`); }
      else { S.fav.push(b.id); toast(`Added “${b.title}” to favorites`); notify('★', `You added “${b.title}” to favorites`, { b: b.id }); }
      save();
      if (modalOpen()) { const fb = $('#favBtn'); if (fb) fb.textContent = S.fav.includes(b.id) ? '★ Favorite' : '☆ Add to favorites'; }
      render(); break;
    }
    case 'scroll': $('#carousel')?.scrollBy({ left: +el.dataset.d * 340 }); break;
    case 'cat': closeModal(); setCat(el.dataset.c); if (el.dataset.then) { $('#q').value = ''; UI.q = ''; go(el.dataset.then); } else render(); break;
    case 'view': $('#userPop').hidden = true; go(el.dataset.v); break;
    case 'try': closeModal(); if (el.dataset.scope) { UI.scope = el.dataset.scope; $('#scope').value = UI.scope; } $('#q').value = el.dataset.q; onQuery(true); break;
    case 'more': UI.limit += 10; render(); break;
    case 'morech': UI.chLimit = 999; render(); break;
    case 'clearbook': UI.book = null; render(); break;
    case 'clearyear': UI.year = 'all'; $('#yearSel').value = 'all'; render(); break;
    case 'clearscope': UI.scope = 'all'; $('#scope').value = 'all'; render(); break;
    case 'resetfilters': UI.book = null; UI.year = 'all'; UI.scope = 'all'; $('#yearSel').value = 'all'; $('#scope').value = 'all'; setCat('All'); render(); break;
    case 'searchin': closeModal(); UI.book = bi; UI.scope = 'all'; $('#scope').value = 'all'; $('#q').value = ''; UI.q = ''; render(); $('#q').focus(); toast(`Now searching inside “${LIB[bi].title}”`); break;
    case 'writer': openWriters(); break;
    case 'savedlist': modal(`<h2 style="margin-top:0">Saved passages</h2>${savedListHTML()}`); break;
    case 'commentlist': modal(`<h2 style="margin-top:0">My comments</h2>${commentListHTML()}`); break;
    case 'unsave': S.saved = S.saved.filter(s => s.id !== el.dataset.id); save(); toast('Removed from saved');
      if (modalOpen()) modal(`<h2 style="margin-top:0">Saved passages</h2>${savedListHTML()}`); render(); break;
    case 'delcomment': S.comments = S.comments.filter(c => c.id !== el.dataset.id); save(); toast('Comment deleted');
      if (modalOpen()) modal(`<h2 style="margin-top:0">My comments</h2>${commentListHTML()}`); render(); break;
    case 'editcomment': { const c = S.comments.find(x => x.id === el.dataset.id); openComment(byId(c.b).bi, c.gi, c.id); break; }
    case 'closemodal': closeModal(); break;
    case 'resetprog': { const b = LIB[bi]; delete S.read[b.id]; delete S.listen[b.id]; save(); toast('Progress removed'); render(); break; }
    case 'toggle': S.settings[el.dataset.k] = !S.settings[el.dataset.k]; save(); applyTheme(); render(); break;
    case 'clearhistory': S.searches = []; save(); toast('Search history cleared'); render(); break;
    case 'resetall': if (confirm('Reset all demo data (favorites, progress, saved passages, comments)?')) { localStorage.removeItem(KEY); S = seedState(); save(); pauseListen(); $('#player').hidden = true; P.bi = null; applyTheme(); renderBell(); go('home'); toast('Demo data reset'); } break;
    case 'readall': S.notifs.forEach(n => n.read = true); save(); renderBell(); openNotifs(); break;
    case 'notif': {
      const n = S.notifs.find(x => x.id === el.dataset.id); n.read = true; save(); renderBell(); $('#notifPop').hidden = true;
      if (n.b && byId(n.b)) n.gi != null ? openReader(byId(n.b).bi, n.gi, { focus: true }) : openBook(byId(n.b).bi);
      else if (n.view) go(n.view);
      break;
    }
    // reader paragraph actions
    case 'psave': {
      const b = LIB[R.bi], i = S.saved.findIndex(s => s.b === b.id && s.gi === pgi);
      if (i >= 0) { S.saved.splice(i, 1); toast('Removed from saved'); }
      else { S.saved.unshift({ id: 's' + Date.now(), b: b.id, gi: pgi, at: Date.now() }); toast('Passage saved ★'); notify('★', `You saved a passage from “${b.title}”`, { b: b.id, gi: pgi }); }
      save(); pEl.classList.toggle('saved', i < 0); el.classList.toggle('on', i < 0); break;
    }
    case 'pcomment': openComment(R.bi, pgi); break;
    case 'plisten': listen(R.bi, pgi); break;
    case 'rch': showChapter(R.ci + +el.dataset.d, null); break;
  }
});
$('#side').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });
$('#logo').onclick = () => { UI.book = null; setCat('All'); go('home'); };
$('#bell').onclick = e => { e.stopPropagation(); $('#notifPop').hidden ? openNotifs() : $('#notifPop').hidden = true; };
$('#userBtn').onclick = e => { e.stopPropagation(); $('#userPop').hidden ? openUserMenu() : $('#userPop').hidden = true; };
function applyTheme() { document.body.classList.toggle('dark', !!S.settings.dark); $('#themeBtn').textContent = S.settings.dark ? '☀' : '☾'; }
$('#themeBtn').onclick = () => { S.settings.dark = !S.settings.dark; save(); applyTheme(); if (UI.view === 'settings') render(); };

$('#rClose').onclick = closeReader;
$('#reader').addEventListener('mousedown', e => { if (e.target.id === 'reader') closeReader(); });
$('#rPrev').onclick = () => R.ci > 0 && showChapter(R.ci - 1, null);
$('#rNext').onclick = () => R.ci < LIB[R.bi].chapters.length - 1 && showChapter(R.ci + 1, null);
$('#rToc').onchange = e => showChapter(+e.target.value, null);
$('#rFontUp').onclick = () => { S.settings.fontSize = Math.min(26, S.settings.fontSize + 1); save(); applyReaderStyle(); };
$('#rFontDown').onclick = () => { S.settings.fontSize = Math.max(13, S.settings.fontSize - 1); save(); applyReaderStyle(); };

// search input
let qTimer, histTimer;
function onQuery(now) {
  clearTimeout(qTimer);
  const run = () => {
    UI.q = $('#q').value; UI.limit = 10; UI.chLimit = 9;
    if (UI.q.trim()) UI.view = UI.view === 'search' ? 'search' : UI.view;
    render();
    clearTimeout(histTimer);
    const q = UI.q.trim();
    if (q.length > 2) histTimer = setTimeout(() => { S.searches = [q, ...S.searches.filter(s => s.toLowerCase() !== q.toLowerCase())].slice(0, 8); save(); }, now ? 0 : 1500);
  };
  now ? run() : (qTimer = setTimeout(run, 150));
}
$('#q').addEventListener('input', () => onQuery(false));
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') onQuery(true); });
$('#clearQ').onclick = () => { $('#q').value = ''; onQuery(true); $('#q').focus(); };
$('#scope').onchange = e => { UI.scope = e.target.value; render(); };
$('#catSel').onchange = e => { setCat(e.target.value); render(); };
$('#yearSel').onchange = e => { UI.year = e.target.value; render(); };

document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') {
    if (!$('#notifPop').hidden || !$('#userPop').hidden) { $('#notifPop').hidden = $('#userPop').hidden = true; }
    else if (modalOpen()) closeModal();
    else if (!$('#reader').hidden) closeReader();
    else if ($('#q').value) { $('#q').value = ''; onQuery(true); }
  }
  if (!$('#reader').hidden && !typing && !modalOpen()) {
    if (e.key === 'ArrowRight') $('#rNext').click();
    if (e.key === 'ArrowLeft') $('#rPrev').click();
  }
});
window.addEventListener('beforeunload', () => ttsOK && speechSynthesis.cancel());

// go
applyTheme(); renderBell(); render();
