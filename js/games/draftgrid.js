// Draft / Elimination Grid — 3x3 intersection grid. Each wrestler can be used once (wrong picks are eliminated too).
// Rarer picks score more (100 - community pick %). You get a fixed number of guesses.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const cellCount = (p) => p.rows.length * p.cols.length;
export const cellRC = (p, cell) => ({ r: Math.floor(cell / p.cols.length), c: cell % p.cols.length });
export function fitsCell(p, entry, cell) {
  const { r, c } = cellRC(p, cell);
  return entry.tags.includes(p.rows[r].tag) && entry.tags.includes(p.cols[c].tag);
}
export const validNames = (p, cell) => p.pool.filter((e) => fitsCell(p, e, cell)).map((e) => e.name);
export const rarityPts = (e) => Math.max(10, 100 - (e.pickPct ?? 50));

export function createState(p) {
  return { cells: Array(cellCount(p)).fill(null), used: [], guessesLeft: p.guesses || cellCount(p), over: false };
}

export function guess(p, st, cell, text) {
  if (st.over) return { type: 'over' };
  if (st.cells[cell]) return { type: 'filled' };
  const i = findEntry(p.pool, text, (e) => [e.name, ...(e.aliases || [])]);
  if (i < 0) return { type: 'unknown' };
  if (st.used.includes(i)) return { type: 'dupe' };
  st.guessesLeft--; st.used.push(i);
  const e = p.pool[i];
  let ev;
  if (fitsCell(p, e, cell)) { st.cells[cell] = { idx: i, pts: rarityPts(e) }; ev = { type: 'hit', name: e.name, pts: rarityPts(e) }; } else ev = { type: 'miss', name: e.name };
  if (st.cells.every(Boolean) || st.guessesLeft <= 0) st.over = true;
  return ev;
}

export function buildOutcome(p, st) {
  const filled = st.cells.filter(Boolean).length;
  const total = st.cells.reduce((s, c) => s + (c ? c.pts : 0), 0);
  const n = cellCount(p);
  const winAt = p.winAt ?? Math.ceil(n * 0.6);
  const sq = (c) => (!c ? '⬛' : c.pts >= 80 ? '🟪' : c.pts >= 60 ? '🟦' : '🟩');
  const rows = p.rows.map((_, r) => p.cols.map((__, c) => sq(st.cells[r * p.cols.length + c])).join(''));
  return { win: filled >= winAt, points: clamp(Math.round(total / n), 0, 100), score: total, max: n * 100,
    tier: filled === n ? 'Immaculate' : filled >= winAt ? 'Main Event' : 'Jobber',
    summary: `${filled}/${n} cells · ${(p.guesses || n) - st.guessesLeft}/${p.guesses || n} guesses`, grid: rows };
}

// ---------- UI ----------
export default {
  id: 'draftgrid',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState(p);
    let sel = null; let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const grid = h('div', { class: 'dg-grid', style: `--cols:${p.cols.length}` });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', list: `pool-${p.id}`, placeholder: 'Pick a cell, then type a wrestler', 'aria-label': 'Wrestler for the selected cell', disabled: true });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Draft'));
    const dl = h('datalist', { id: `pool-${p.id}` }, p.pool.map((e) => e.name).sort().map((n) => h('option', { value: n })));
    const info = h('div', { class: 'scoreboard compact' });

    function render() {
      info.replaceChildren(h('div', { class: 'stat gold' }, h('span', null, 'GUESSES LEFT'), h('strong', null, String(st.guessesLeft))),
        h('div', { class: 'stat' }, h('span', null, 'RARITY'), h('strong', null, String(st.cells.reduce((s, c) => s + (c ? c.pts : 0), 0)))));
      const cells = [h('div', { class: 'dg-corner' })];
      p.cols.forEach((c) => cells.push(h('div', { class: 'dg-head' }, c.label)));
      p.rows.forEach((r, ri) => {
        cells.push(h('div', { class: 'dg-head' }, r.label));
        p.cols.forEach((_, ci) => {
          const idx = ri * p.cols.length + ci; const c = st.cells[idx];
          const b = h('button', { type: 'button', class: `dg-cell${c ? ' filled' : ''}${sel === idx ? ' sel' : ''}`, 'aria-label': `${r.label} and ${p.cols[ci].label}${c ? `: ${p.pool[c.idx].name}` : ''}`, disabled: !!c || st.over },
            c ? [h('strong', null, p.pool[c.idx].name), h('span', null, `${c.pts} rarity`)] : '?');
          b.addEventListener('click', () => { sel = idx; input.disabled = false; input.focus(); render(); });
          cells.push(b);
        });
      });
      grid.replaceChildren(...cells);
      if (st.over) { form.hidden = true; finish(); }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (sel == null) { msg.textContent = 'Tap a cell first.'; return; }
      const r = guess(p, st, sel, input.value);
      msg.textContent = { unknown: 'Pick a name from the suggestion list.', dupe: 'Already used — each wrestler counts once.', filled: 'That cell is filled.',
        hit: `✅ ${r.name} fits! +${r.pts} rarity`, miss: `❌ ${r.name} doesn’t fit that cell and is eliminated.`, over: '' }[r.type];
      if (r.type === 'hit') sel = null;
      if (r.type === 'hit' || r.type === 'miss') input.value = '';
      render();
    });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title), h('p', { class: 'muted small' }, 'Fill each intersection with a wrestler who fits both. Each name can be used once. Rarer picks score higher.'), info, grid, form, dl, msg);
    render();
  },
};
