// The Ladder — name the Top 10. Each correct answer lights its exact rank slot green.
import { h } from '../core/dom.js';
import { findEntry, norm } from '../core/match.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const HARD_WRONG_LIMIT = 5;
export const COMPLETION_BONUS = 5;
export const wrongLimit = (st) => (st.mode === 'hard' ? HARD_WRONG_LIMIT : Infinity);
export const createState = (mode = 'easy') => ({ mode, filled: {}, wrongs: [], over: false, gaveUp: false, failed: false });
export const filledCount = (st) => Object.keys(st.filled).length;
// 1 point per correct slot, +5 when every slot is filled.
export const scoreOf = (p, st) => filledCount(st) + (filledCount(st) >= p.entries.length ? COMPLETION_BONUS : 0);
export const maxScore = (p) => p.entries.length + COMPLETION_BONUS;

export function guess(p, st, text) {
  if (st.over) return { type: 'over' };
  const t = norm(text);
  if (!t) return { type: 'empty' };
  const i = findEntry(p.entries, text);
  if (i >= 0) {
    const e = p.entries[i];
    if (st.filled[e.rank]) return { type: 'dupe' };
    st.filled[e.rank] = true;
    const done = filledCount(st) >= p.entries.length;
    if (done) st.over = true;
    return { type: 'hit', rank: e.rank, entry: e, complete: done };
  }
  if (st.wrongs.includes(t)) return { type: 'dupe' };
  st.wrongs.push(t);
  if (st.wrongs.length >= wrongLimit(st)) { st.over = true; st.failed = true; return { type: 'wrong', misses: st.wrongs.length, out: true }; }
  return { type: 'wrong', misses: st.wrongs.length };
}
export function giveUp(st) { if (st.mode === 'hard') return false; st.gaveUp = true; st.over = true; return true; }

export function buildOutcome(p, st) {
  const n = p.entries.length; const filled = filledCount(st);
  const score = scoreOf(p, st); const max = maxScore(p);
  const cells = [...p.entries].sort((a, b) => a.rank - b.rank).map((e) => (st.filled[e.rank] ? '🟩' : '🟥'));
  const rows = []; for (let i = 0; i < cells.length; i += 5) rows.push(cells.slice(i, i + 5).join(''));
  const hard = st.mode === 'hard';
  return { win: filled >= Math.ceil(n * 0.7), points: clamp(Math.round((score / max) * 100), 0, 100), score, max,
    tier: filled === n ? 'Perfect Ladder' : filled >= n * 0.7 ? 'Main Event' : filled >= n * 0.4 ? 'Midcard' : 'Jobber',
    summary: `${score}/${max} pts · ${filled}/${n} slots · ${hard ? `Hard ${st.wrongs.length}/${HARD_WRONG_LIMIT}` : `Easy ${st.wrongs.length} miss${st.wrongs.length === 1 ? '' : 'es'}`}`, grid: [hard ? '🔴 Hard' : '🟢 Easy', ...rows] };
}

// ---------- UI ----------
export default {
  id: 'ladder',
  mount(el, ctx) {
    const p = ctx.puzzle;
    let st = createState('easy');
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const list = h('ol', { class: 't5-board lad-board' });
    const info = h('div', { class: 'scoreboard compact' });
    const modeBar = h('div', { class: 'seg', role: 'group', 'aria-label': 'Ladder mode' });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type a name…', 'aria-label': 'Your answer', enterkeyhint: 'go' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Guess'));
    const giveBtn = h('button', { class: 'btn ghost', type: 'button' }, '🏳️ Give up');
    let lastRank = null;

    const setMode = (m) => { if (st.wrongs.length || filledCount(st)) return; st = createState(m); render(); };

    function render() {
      const locked = st.wrongs.length > 0 || filledCount(st) > 0;
      const hard = st.mode === 'hard';
      modeBar.replaceChildren(
        h('button', { type: 'button', class: `seg-btn${!hard ? ' on' : ''}`, disabled: locked, onClick: () => setMode('easy') }, 'Normal · Easy'),
        h('button', { type: 'button', class: `seg-btn${hard ? ' on' : ''}`, disabled: locked, onClick: () => setMode('hard') }, 'Hard · Extreme'));
      info.replaceChildren(h('div', { class: 'stat gold' }, h('span', null, 'SCORE'), h('strong', null, `${scoreOf(p, st)}/${maxScore(p)}`)),
        h('div', { class: 'stat' }, h('span', null, 'FILLED'), h('strong', null, `${filledCount(st)}/${p.entries.length}`)),
        h('div', { class: 'stat cut' }, h('span', null, hard ? 'WRONG' : 'MISSES'), h('strong', null, hard ? `${st.wrongs.length}/${HARD_WRONG_LIMIT}` : String(st.wrongs.length))));
      list.replaceChildren(...[...p.entries].sort((a, b) => a.rank - b.rank).map((e) => {
        const ok = st.filled[e.rank];
        return h('li', { class: `t5-row${ok ? ' solved' : st.over ? ' failed' : ' locked'}${ok && e.rank === lastRank ? ' just' : ''}` }, h('span', { class: 'rank' }, `#${e.rank}`),
          ok || st.over ? [h('strong', null, e.answer), h('span', { class: 'stat-txt' }, e.value || '')] : h('span', { class: 'muted' }, '—'));
      }));
      giveBtn.hidden = hard || st.over;
      if (st.over) { form.hidden = true; giveBtn.hidden = true; finish(); }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = guess(p, st, input.value);
      lastRank = r.type === 'hit' ? r.rank : null;
      msg.textContent = { hit: `✅ #${r.rank} ${r.entry?.answer}${r.complete ? ` · Ladder complete! +${COMPLETION_BONUS} bonus` : ''}`,
        wrong: r.out ? `❌ ${HARD_WRONG_LIMIT} wrong. The ladder is revealed.` : `❌ Not on the ladder (${r.misses}${st.mode === 'hard' ? `/${HARD_WRONG_LIMIT}` : ''}).${st.mode === 'hard' ? '' : ' Keep going!'}`,
        dupe: 'Already tried that.', empty: 'Type a name first.', over: '' }[r.type] ?? '';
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

    el.replaceChildren(h('p', { class: 'prompt' }, p.title), h('p', { class: 'muted small' }, `${p.prompt || 'Fill the ladder from #1 to #10.'} 1 point per correct slot, +${COMPLETION_BONUS} for a full ladder. Normal: unlimited guesses and a Give up button. Hard: ${HARD_WRONG_LIMIT} wrong answers ends it. Pick a mode before your first guess.`),
      modeBar, info, list, form, h('div', { class: 'actions' }, giveBtn), msg);
    render();
  },
};
