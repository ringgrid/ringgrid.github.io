// The Ladder — name the Top 10. Each correct answer lights its exact rank slot green.
import { h } from '../core/dom.js';
import { findEntry, norm } from '../core/match.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const maxWrong = (p) => p.maxWrong ?? 5;
export const createState = () => ({ filled: {}, wrongs: [], over: false, gaveUp: false });

export function guess(p, st, text) {
  if (st.over) return { type: 'over' };
  const t = norm(text);
  if (!t) return { type: 'empty' };
  const i = findEntry(p.entries, text);
  if (i >= 0) {
    const e = p.entries[i];
    if (st.filled[e.rank]) return { type: 'dupe' };
    st.filled[e.rank] = true;
    if (Object.keys(st.filled).length >= p.entries.length) st.over = true;
    return { type: 'hit', rank: e.rank, entry: e };
  }
  if (st.wrongs.includes(t)) return { type: 'dupe' };
  st.wrongs.push(t);
  if (st.wrongs.length >= maxWrong(p)) st.over = true;
  return { type: 'wrong', left: maxWrong(p) - st.wrongs.length };
}
export function giveUp(st) { st.gaveUp = true; st.over = true; }

export function buildOutcome(p, st) {
  const n = p.entries.length; const filled = Object.keys(st.filled).length;
  const cells = [...p.entries].sort((a, b) => a.rank - b.rank).map((e) => (st.filled[e.rank] ? '🟩' : '🟥'));
  const rows = []; for (let i = 0; i < cells.length; i += 5) rows.push(cells.slice(i, i + 5).join(''));
  return { win: filled >= Math.ceil(n * 0.7), points: clamp(Math.round((filled / n) * 100), 0, 100), score: filled, max: n,
    tier: filled === n ? 'Perfect Ladder' : filled >= n * 0.7 ? 'Main Event' : filled >= n * 0.4 ? 'Midcard' : 'Jobber',
    summary: `${filled}/${n} · ${st.wrongs.length} wrong`, grid: rows };
}

// ---------- UI ----------
export default {
  id: 'ladder',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const list = h('ol', { class: 't5-board' });
    const info = h('div', { class: 'scoreboard compact' });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type a name…', 'aria-label': 'Your answer', enterkeyhint: 'go' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Guess'));
    const giveBtn = h('button', { class: 'btn ghost', type: 'button' }, 'Give up');

    function render() {
      info.replaceChildren(h('div', { class: 'stat gold' }, h('span', null, 'FILLED'), h('strong', null, `${Object.keys(st.filled).length}/${p.entries.length}`)),
        h('div', { class: 'stat cut' }, h('span', null, 'WRONG'), h('strong', null, `${st.wrongs.length}/${maxWrong(p)}`)));
      list.replaceChildren(...[...p.entries].sort((a, b) => a.rank - b.rank).map((e) => {
        const ok = st.filled[e.rank];
        return h('li', { class: `t5-row${ok ? ' solved' : st.over ? ' failed' : ' locked'}` }, h('span', { class: 'rank' }, `#${e.rank}`),
          ok || st.over ? [h('strong', null, e.answer), h('span', { class: 'stat-txt' }, e.value || '')] : h('span', { class: 'muted' }, '—'));
      }));
      if (st.over) { form.hidden = true; giveBtn.hidden = true; finish(); }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = guess(p, st, input.value);
      msg.textContent = { hit: `✅ #${r.rank} ${r.entry?.answer}`, wrong: `❌ Not on the ladder. ${r.left} wrong guesses left.`, dupe: 'Already tried that.', empty: 'Type a name first.' }[r.type] || '';
      if (r.type === 'hit' || r.type === 'wrong') input.value = '';
      render();
      if (!st.over) input.focus();
    });
    giveBtn.addEventListener('click', () => { giveUp(st); render(); });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title), h('p', { class: 'muted small' }, p.prompt || 'Fill the ladder from #1 to #10.'), info, list, form, h('div', { class: 'actions' }, giveBtn), msg);
    render();
  },
};
