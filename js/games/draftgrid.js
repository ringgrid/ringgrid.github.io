// Draft / Elimination Grid — 3x3 intersection grid. Each wrestler can be used once (wrong picks are eliminated too).
// Rarer picks score more (100 - community pick %). You get a fixed number of guesses.
import { h } from '../core/dom.js';
import { findEntry, norm } from '../core/match.js';
import { clamp } from '../core/rating.js';
import { portrait, rosterName } from '../core/portrait.js';

// ---------- pure logic (unit-tested) ----------
export const cellCount = (p) => p.rows.length * p.cols.length;
export const cellRC = (p, cell) => ({ r: Math.floor(cell / p.cols.length), c: cell % p.cols.length });
export function fitsCell(p, entry, cell) {
  const { r, c } = cellRC(p, cell);
  return entry.tags.includes(p.rows[r].tag) && entry.tags.includes(p.cols[c].tag);
}
export const validNames = (p, cell) => p.pool.filter((e) => fitsCell(p, e, cell)).map((e) => e.name);
export const rarityPts = (e) => Math.max(10, 100 - (e.pickPct ?? 50));

export const EASY_FACTOR = 0.75; // Unlimited / Easy mode scores 75% of the Classic score
export function createState(p, mode = 'classic') {
  const unlimited = mode === 'easy';
  return { cells: Array(cellCount(p)).fill(null), used: [], mode, guessesLeft: unlimited ? Infinity : (p.guesses || cellCount(p)), guessesUsed: 0, over: false, pending: null };
}
// Finds who the player means: exact name/alias, one typo, or a unique first/last name ("Orton", "Foley").
export function lookup(p, text) {
  const namesOf = (e) => [e.name, ...(e.aliases || [])];
  const i = findEntry(p.pool, text, namesOf);
  if (i >= 0) return { idx: i };
  const t = norm(text);
  if (t.length >= 4) {
    const hits = p.pool.map((e, k) => ({ k, toks: norm(e.name).split(' ') })).filter((x) => t.split(' ').every((w) => x.toks.includes(w)));
    if (hits.length === 1) return { idx: hits[0].k };
  }
  const extra = rosterName(text);
  return extra ? { extra } : null;
}
export const openFits = (p, st, e) => st.cells.map((_, i) => i).filter((i) => !st.cells[i] && fitsCell(p, e, i));
const finishCheck = (p, st) => { if (st.cells.every(Boolean) || st.guessesLeft <= 0) st.over = true; };

function wrongExtra(p, st, name) {
  const key = `x:${norm(name)}`;
  if (st.used.includes(key)) return { type: 'dupe' };
  st.guessesLeft--; st.guessesUsed++; st.used.push(key); finishCheck(p, st);
  return { type: 'miss', name };
}
export function guess(p, st, cell, text) {
  if (st.over) return { type: 'over' };
  if (st.cells[cell]) return { type: 'filled' };
  const f = lookup(p, text);
  if (!f) return { type: 'unknown' };
  if (f.extra) return wrongExtra(p, st, f.extra);
  const i = f.idx;
  if (st.used.includes(i)) return { type: 'dupe' };
  st.guessesLeft--; st.guessesUsed++; st.used.push(i);
  const e = p.pool[i];
  let ev;
  if (fitsCell(p, e, cell)) { st.cells[cell] = { idx: i, pts: rarityPts(e) }; ev = { type: 'hit', name: e.name, pts: rarityPts(e), cells: [cell], pct: e.pickPct }; } else ev = { type: 'miss', name: e.name };
  finishCheck(p, st);
  return ev;
}

// Type-first flow: a selected cell is used as-is; otherwise a name that fits exactly one open cell fills it,
// and a name that fits several open cells asks the player which one(s) (st.pending).
export function submit(p, st, text, cell = null) {
  if (st.over) return { type: 'over' };
  if (st.pending) return { type: 'choose', cells: st.pending.cells, name: p.pool[st.pending.idx].name };
  if (cell != null) return guess(p, st, cell, text);
  const f = lookup(p, text);
  if (!f) return { type: 'unknown' };
  if (f.extra) return wrongExtra(p, st, f.extra);
  const i = f.idx;
  if (st.used.includes(i)) return { type: 'dupe' };
  const e = p.pool[i]; const fits = openFits(p, st, e);
  if (fits.length === 1) return guess(p, st, fits[0], text);
  if (fits.length === 0) { st.guessesLeft--; st.guessesUsed++; st.used.push(i); finishCheck(p, st); return { type: 'miss', name: e.name }; }
  st.pending = { idx: i, cells: fits };
  return { type: 'choose', cells: fits, name: e.name };
}

// Apply the pending wrestler to the chosen cell(s). Several cells at once only when the puzzle sets multiFill.
export function placePending(p, st, cells) {
  if (!st.pending) return { type: 'invalid' };
  const { idx } = st.pending; const e = p.pool[idx];
  const want = (cells || []).filter((c) => st.pending.cells.includes(c));
  if (!want.length) return { type: 'invalid' };
  const use = p.multiFill ? want : [want[0]];
  use.forEach((c) => { st.cells[c] = { idx, pts: rarityPts(e) }; });
  st.guessesLeft--; st.guessesUsed++; st.used.push(idx); st.pending = null;
  finishCheck(p, st);
  return { type: 'hit', name: e.name, pts: rarityPts(e), cells: use, pct: e.pickPct };
}
export const cancelPending = (st) => { st.pending = null; };
export function giveUp(st) { st.over = true; st.pending = null; }

export function buildOutcome(p, st) {
  const filled = st.cells.filter(Boolean).length;
  const total = st.cells.reduce((s, c) => s + (c ? c.pts : 0), 0);
  const n = cellCount(p);
  const easy = st.mode === 'easy';
  const winAt = easy ? n : (p.winAt ?? Math.ceil(n * 0.6));
  const sq = (c) => (!c ? '⬛' : c.pts >= 80 ? '🟪' : c.pts >= 60 ? '🟦' : '🟩');
  const rows = p.rows.map((_, r) => p.cols.map((__, c) => sq(st.cells[r * p.cols.length + c])).join(''));
  const base = total / n;
  const limit = p.guesses || n;
  return { win: filled >= winAt, points: clamp(Math.round(easy ? base * EASY_FACTOR : base), 0, 100), score: total, max: n * 100,
    tier: filled === n ? 'Immaculate' : filled >= winAt ? 'Main Event' : 'Jobber',
    summary: `${filled}/${n} cells · ${easy ? `${st.guessesUsed} guesses (Easy)` : `${st.guessesUsed}/${limit} guesses`}`, grid: [`${easy ? '🟢 Easy' : '🔴 Classic'}`, ...rows] };
}

// ---------- UI ----------
export default {
  id: 'draftgrid',
  mount(el, ctx) {
    const p = ctx.puzzle;
    let st = createState(p, 'classic');
    let sel = null; let reported = false; let picked = new Set();
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const grid = h('div', { class: 'dg-grid', style: `--cols:${p.cols.length}` });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type a wrestler (tap a cell first to aim)', 'aria-label': 'Wrestler name' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Draft'),
      h('button', { class: 'btn ghost', type: 'button', onClick: () => { sel = null; render(); } }, 'Clear cell'));
    const info = h('div', { class: 'scoreboard compact' });
    const modeBar = h('div', { class: 'seg', role: 'group', 'aria-label': 'Guess limit' });
    const choose = h('div', { class: 'dg-choose' });
    const giveBtn = h('button', { class: 'btn ghost small', type: 'button' }, '🏳️ Finish now');

    const setMode = (m) => { if (st.used.length || st.guessesUsed) return; st = createState(p, m); sel = null; render(); };
    const rarityOf = (c) => `${p.pool[c.idx].pickPct ?? '?'}%`;

    function render() {
      const locked = st.used.length > 0;
      modeBar.replaceChildren(
        h('button', { type: 'button', class: `seg-btn${st.mode === 'classic' ? ' on' : ''}`, disabled: locked, onClick: () => setMode('classic') }, `${p.guesses || cellCount(p)} Guesses`),
        h('button', { type: 'button', class: `seg-btn${st.mode === 'easy' ? ' on' : ''}`, disabled: locked, onClick: () => setMode('easy') }, 'Unlimited · Easy'));
      info.replaceChildren(h('div', { class: 'stat gold' }, h('span', null, 'GUESSES LEFT'), h('strong', null, st.guessesLeft === Infinity ? '∞' : String(st.guessesLeft))),
        h('div', { class: 'stat' }, h('span', null, 'RARITY PTS'), h('strong', null, String(st.cells.reduce((s, c) => s + (c ? c.pts : 0), 0)))));
      const cells = [h('div', { class: 'dg-corner' })];
      p.cols.forEach((c) => cells.push(h('div', { class: 'dg-head' }, c.label)));
      const pend = st.pending ? new Set(st.pending.cells) : null;
      p.rows.forEach((r, ri) => {
        cells.push(h('div', { class: 'dg-head' }, r.label));
        p.cols.forEach((_, ci) => {
          const idx = ri * p.cols.length + ci; const c = st.cells[idx];
          const b = h('button', { type: 'button', class: `dg-cell${c ? ' filled' : ''}${sel === idx ? ' sel' : ''}${pend && pend.has(idx) ? ' cand' : ''}${picked.has(idx) ? ' chosen' : ''}`,
            'aria-label': `${r.label} and ${p.cols[ci].label}${c ? `: ${p.pool[c.idx].name}` : ''}`, 'aria-pressed': String(sel === idx), disabled: st.over || !!c },
            c ? [portrait(p.pool[c.idx], 'mini'), h('strong', null, p.pool[c.idx].name), h('span', { class: 'pct' }, `${rarityOf(c)} rarity`)] : (pend && pend.has(idx) ? 'Tap to place' : '?'));
          b.addEventListener('click', () => {
            if (pend) { if (p.multiFill) { picked.has(idx) ? picked.delete(idx) : picked.add(idx); render(); } else apply([idx]); return; }
            sel = sel === idx ? null : idx; input.focus(); render();
          });
          cells.push(b);
        });
      });
      grid.replaceChildren(...cells);
      choose.replaceChildren();
      if (pend) {
        choose.append(h('p', { class: 'prompt' }, `${p.pool[st.pending.idx].name} fits ${pend.size} open cells. ${p.multiFill ? 'Tap the cells to fill, then confirm.' : 'Tap the cell to use.'}`),
          h('div', { class: 'actions' },
            p.multiFill ? h('button', { class: 'btn primary', type: 'button', onClick: () => apply([...(picked.size ? picked : pend)]) }, picked.size ? `Fill ${picked.size} cell${picked.size > 1 ? 's' : ''}` : `Fill all ${pend.size}`) : null,
            h('button', { class: 'btn ghost', type: 'button', onClick: () => { cancelPending(st); picked = new Set(); render(); } }, 'Cancel')));
      }
      form.hidden = st.over || !!pend;
      giveBtn.hidden = st.over || st.mode !== 'easy';
      if (st.over) finish();
    }

    function apply(cells) {
      const r = placePending(p, st, cells); picked = new Set(); sel = null;
      report(r); render();
    }
    function report(r) {
      msg.textContent = { unknown: 'Name not recognised. Check the spelling.', dupe: 'Already used. Each wrestler counts once.', filled: 'That cell is filled.', over: '',
        hit: `✅ ${r.name} fits! ~${r.pct ?? '?'}% rarity · +${r.pts}`, miss: `❌ ${r.name} doesn’t fit here and is used up.`, choose: '', invalid: '' }[r.type] ?? '';
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = submit(p, st, input.value, sel);
      report(r);
      input.value = ''; // the box always empties after Draft; the message under it says right or wrong
      if (r.type === 'hit' || r.type === 'miss') sel = null;
      render();
    });
    giveBtn.addEventListener('click', () => { giveUp(st); render(); });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt dup' }, p.title), h('p', { class: 'muted small' }, 'Tap a cell to aim, or just type: a name that fits one open cell drops in automatically. Lower % = rarer pick = more points. Choose your mode before the first guess.'),
      modeBar, info, grid, choose, form, h('div', { class: 'actions' }, giveBtn), msg);
    render();
  },
};
