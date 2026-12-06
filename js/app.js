// RingGrid hub: hash router, mode cards, play view, rules/stats modals, result card, RingRating.
import { h, clear, $ } from './core/dom.js';
import { loadManifest, loadPuzzles, resolveSelection, selectorOptions, selectedValue } from './core/data.js';
import { dayNumber, epochDay } from './core/daily.js';
import * as store from './core/storage.js';
import { buildShare, wireShareButton } from './core/share.js';
import { readChallengeFromSearch, challengeUrl, challengeText, compareScores } from './core/challenge.js';
import { ratingLines, overall, topPct } from './core/rating.js';
import { loadGame } from './core/registry.js';

const root = $('#app');
let manifest; let epoch; let today; let playToken = 0;
let challenge = null; // a buddy's challenge from ?challenge=...
const modeById = (id) => manifest.modes.find((m) => m.id === id);

async function boot() {
  try {
    manifest = await loadManifest();
  } catch (e) {
    root.replaceChildren(h('p', { class: 'error' }, 'Could not load data/manifest.json. If you opened index.html directly, run a local server (see README).'));
    return;
  }
  epoch = epochDay(manifest.site.epoch);
  today = dayNumber();
  store.pruneDaily(today); // daily reset: yesterday's finished Daily boards are cleared, streaks stay
  // Buddy challenge link: remember it, clean the address bar, jump straight to that exact board.
  try {
    const c = readChallengeFromSearch(location.search) || JSON.parse(sessionStorage.getItem('ringgrid.challenge') || 'null');
    if (c && modeById(c.mode)) {
      challenge = c;
      try { sessionStorage.setItem('ringgrid.challenge', JSON.stringify(c)); } catch { /* ignore */ }
      if (location.search) history.replaceState(null, '', location.pathname);
      location.hash = `#/play/${c.mode}?sel=${encodeURIComponent('p:' + c.puzzleId)}`;
    }
  } catch { /* ignore bad link */ }
  $('#btn-stats').addEventListener('click', showStats);
  window.addEventListener('hashchange', route);
  route();
}

function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  return { view: parts[0] || 'home', id: parts[1], sel: new URLSearchParams(qs || '').get('sel') || 'daily' };
}

let lastView = null;
async function route() {
  const r = parseHash();
  const nowDay = dayNumber();
  if (nowDay !== today) { today = nowDay; store.pruneDaily(today); }
  renderHeader();
  const mode = r.view === 'play' && modeById(r.id);
  if (mode) await renderPlay(mode, r.sel); else renderHome();
  const v = mode ? `play:${mode.id}` : 'home';
  if (v !== lastView) window.scrollTo(0, 0);
  lastView = v;
}

function renderHeader() {
  const n = store.overallStreak(today);
  $('#streak-chip').textContent = `🔥 ${n} day${n === 1 ? '' : 's'}`;
}

// ---------- modals ----------
function openModal(title, body) {
  const dlg = $('#modal');
  $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(body);
  if (dlg.showModal) { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
}
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') e.target.close(); });

function showRules(mode) {
  openModal(`${mode.icon} ${mode.title} — Rules`, h('div', null,
    h('p', { class: 'muted' }, mode.blurb),
    h('ul', { class: 'rules' }, mode.rules.map((r) => h('li', null, r))),
    h('p', { class: 'small muted' }, 'A new Daily unlocks every local midnight. Daily boards reset; your play streak per mode keeps counting if you play every day.')));
}

function showStats() {
  const live = manifest.modes.filter((m) => m.status === 'live');
  const rows = live.map((m) => {
    const s = store.getStreak(m.id, today);
    return h('tr', null, h('td', null, `${m.icon} ${m.title}`), h('td', null, String(s.current)), h('td', null, String(s.best)), h('td', null, `${s.wins}/${s.played}`));
  });
  const hist = store.history(10).map((r) => h('li', null, `${r.mode} · ${r.summary} · ${r.tier} · ${r.points} pts ${r.win ? '🏆' : ''}`));
  openModal('📊 Your stats', h('div', null,
    h('table', { class: 'table' }, h('thead', null, h('tr', null, ['Mode', 'Streak', 'Best', 'Wins/Played'].map((t) => h('th', null, t)))), h('tbody', null, rows)),
    h('h3', null, 'Recent boards'),
    hist.length ? h('ul', { class: 'rules' }, hist) : h('p', { class: 'muted' }, 'Nothing played yet.')));
}

// ---------- home ----------
function renderHome() {
  const tp = store.todayPoints(today);
  const liveModes = manifest.modes.filter((m) => m.status === 'live');
  const o = overall(tp);
  const cards = manifest.modes.map((m) => {
    const live = m.status === 'live';
    const done = live && store.getResult(m.id, `d${today}`);
    const s = store.getStreak(m.id, today);
    return h('article', { class: `mode-card${live ? '' : ' soon'}` },
      h('div', { class: 'mode-icon', 'aria-hidden': 'true' }, m.icon),
      h('h3', null, m.title),
      h('span', { class: `badge ${live ? 'live' : ''}` }, live ? (done ? `✅ ${done.points} pts · Top ${topPct(done.points)}% est.` : 'LIVE') : 'COMING SOON'),
      h('p', null, m.blurb),
      live && s.current ? h('p', { class: 'small gold' }, `🔥 ${s.current}-day streak`) : null,
      h('div', { class: 'card-actions' },
        h('a', { class: `btn ${live ? 'primary' : 'ghost'}`, href: `#/play/${m.id}` }, live ? (done ? 'View result' : 'Play Daily') : 'Preview'),
        h('button', { class: 'btn ghost', type: 'button', onClick: () => showRules(m) }, 'Rules')));
  });
  root.replaceChildren(
    h('section', { class: 'hero' },
      h('h1', null, 'Daily wrestling brain-games'),
      h('p', null, 'One fresh puzzle per mode each day. Share your grid, keep your streak.'),
      h('p', { class: 'chip big' }, o ? `RingRating ${o.points} · Top ${o.top}% (est.) · ${tp.length}/${liveModes.length} dailies` : `Today: 0/${liveModes.length} dailies — play one to earn your RingRating`)),
    h('section', { class: 'grid', 'aria-label': 'Game modes' }, cards));
}

// ---------- play ----------
async function renderPlay(mode, selStr) {
  const token = ++playToken;
  root.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
  let pf; let game;
  try { [pf, game] = await Promise.all([loadPuzzles(mode), loadGame(mode.id)]); } catch (e) {
    root.replaceChildren(h('p', { class: 'error' }, `Could not load ${mode.title}: ${e.message}`));
    return;
  }
  if (token !== playToken) return;
  const sel = resolveSelection(pf, selStr, today, epoch);
  const activeCh = sel && challenge && challenge.mode === mode.id && sel.kind === 'library' && sel.puzzle.id === challenge.puzzleId ? challenge : null;
  let rival = activeCh ? { points: activeCh.points, label: 'Your buddy', me: 'You' } : null;

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Game modes' }, manifest.modes.map((m) =>
    h('a', { href: `#/play/${m.id}`, class: `tab${m.id === mode.id ? ' active' : ''}${m.status === 'live' ? '' : ' soon'}`, 'aria-current': m.id === mode.id ? 'page' : null }, `${m.icon} ${m.title}`)));

  const board = h('div', { class: 'board' });
  const result = h('div', { class: 'result' });
  const head = h('div', { class: 'play-head' });
  const bar = h('div', { class: 'play-bar' });

  if (sel) {
    const select = h('select', { class: 'select', 'aria-label': 'Choose puzzle' });
    let group = null; let og = null;
    for (const o of selectorOptions(pf, today, epoch)) {
      if (o.group !== group) { og = h('optgroup', { label: o.group }); select.append(og); group = o.group; }
      og.append(h('option', { value: o.value, selected: o.value === selectedValue(sel) }, o.text));
    }
    select.addEventListener('change', () => { location.hash = `#/play/${mode.id}?sel=${encodeURIComponent(select.value)}`; });
    bar.append(select);
    head.append(h('h2', null, sel.puzzle.title), h('p', { class: 'muted' }, `${mode.title} · ${sel.label}${sel.kind === 'daily' ? ' · counts toward your streak' : ' · free play'}`),
      activeCh ? h('p', { class: 'challenge-banner' }, `⚔️ Buddy challenge: they scored ${activeCh.points} RingPoints. Beat it!`) : null);
  } else {
    head.append(h('h2', null, `${mode.icon} ${mode.title}`));
  }
  bar.append(h('button', { class: 'btn ghost', type: 'button', onClick: () => showRules(mode) }, '❓ Rules'));
  root.replaceChildren(tabs, head, bar, board, result);

  if (!sel) { game.mount(board, { mode, pf, puzzle: null }); return; }

  const ctxBase = { mode, pf, puzzle: sel.puzzle, label: sel.label };
  const start = (practice) => {
    clear(board); clear(result);
    game.mount(board, { ...ctxBase, practice, complete: (o) => finish(o, practice) });
  };

  function finish(outcome, practice) {
    const points = outcome.points ?? 0;
    const list = store.todayPoints(today).filter((x) => x.mode !== mode.id);
    if (!practice && sel.kind === 'daily') list.push({ mode: mode.id, points });
    const share = buildShare({ modeTitle: mode.title, label: sel.label, puzzleTitle: sel.puzzle.title, outcome, extra: ratingLines(points, list) });
    let note = '';
    if (!practice) {
      const r = store.saveResult(mode.id, sel.key, { win: outcome.win, points, tier: outcome.tier, summary: outcome.summary, grid: outcome.grid, share, label: sel.label },
        { daily: sel.kind === 'daily', day: sel.day });
      if (sel.kind === 'daily') note = `🔥 Streak ${r.streak.current} · Best ${r.streak.best}`;
      renderHeader();
    } else note = 'Practice run — not counted.';
    showResult(outcome.win, outcome.tier, outcome.summary, share, note, false, points);
  }

  function versus(points) {
    const c = compareScores(points, rival.points);
    const verdict = c.result === 'win' ? `🏆 ${rival.me} win by ${c.diff}` : c.result === 'lose' ? `💥 ${rival.label} wins by ${c.diff}` : '🤝 It is a tie';
    return `🆚 ${rival.label} ${rival.points} · ${rival.me} ${points} — ${verdict}`;
  }

  function showResult(win, tier, summary, share, note, completedView, points) {
    const shareBtn = h('button', { class: 'btn primary big', type: 'button' }, '📋 Share Result');
    wireShareButton(shareBtn, () => share);
    const challengeBtn = h('button', { class: 'btn ghost', type: 'button' }, '⚔️ Challenge a Buddy');
    wireShareButton(challengeBtn, () => challengeText({ modeTitle: mode.title, points,
      url: challengeUrl(location.origin + location.pathname, { mode: mode.id, puzzleId: sel.puzzle.id, points }) }));
    result.replaceChildren(h('div', { class: `result-card${win ? ' win' : ''}` },
      h('h3', null, win ? '🏆 Victory' : '💥 Not this time'),
      h('p', null, `${tier} · ${summary}`),
      h('p', { class: 'gold' }, `RingPoints ${points} · Top ${topPct(points)}% (est.)`),
      rival ? h('p', { class: 'versus' }, versus(points)) : null,
      h('pre', { class: 'share-box', tabindex: '0' }, share),
      note ? h('p', { class: 'gold' }, note) : null,
      h('div', { class: 'actions' }, shareBtn, challengeBtn,
        h('button', { class: 'btn ghost', type: 'button', onClick: () => { rival = { points, label: 'Player 1', me: 'Player 2' }; start(true); } }, '👥 Pass the device'),
        completedView ? h('button', { class: 'btn ghost', type: 'button', onClick: () => start(true) }, '🔁 Replay (practice)') : null)));
    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const done = store.getResult(mode.id, sel.key);
  if (done) {
    board.replaceChildren(h('p', { class: 'muted' }, 'You already finished this board.'));
    showResult(done.win, done.tier, done.summary, done.share, sel.kind === 'daily' ? `🔥 Streak ${store.getStreak(mode.id, today).current}` : '', true, done.points ?? 0);
  } else start(false);
}

boot();
