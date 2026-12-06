// Score / Target — each wrestler hides a stat. Draft up to `slots` of them to land on the target total without busting.
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const createState = () => ({ picks: [], total: 0, bust: false, over: false });

export function pick(p, st, idx) {
  if (st.over || st.picks.includes(idx)) return { type: 'invalid' };
  const v = p.pool[idx].value;
  st.picks.push(idx); st.total += v;
  if (st.total > p.target) { st.bust = true; st.over = true; return { type: 'bust', value: v }; }
  if (st.picks.length >= p.slots || st.total === p.target) st.over = true;
  return { type: 'ok', value: v };
}
export function stand(st) { if (st.over || !st.picks.length) return false; st.over = true; return true; }

export function bestTotal(p) {
  let best = 0;
  (function rec(start, n, sum) {
    if (sum <= p.target && sum > best) best = sum;
    if (n === p.slots) return;
    for (let i = start; i < p.pool.length; i++) if (sum + p.pool[i].value <= p.target) rec(i + 1, n + 1, sum + p.pool[i].value);
  })(0, 0, 0);
  return best;
}

export function buildOutcome(p, st) {
  const gap = p.target - st.total;
  const tol = p.tolerance ?? 3;
  const points = st.bust ? 0 : clamp(100 - 6 * gap, 0, 100);
  const win = !st.bust && gap <= tol;
  return { win, points, score: st.total, max: p.target,
    tier: st.bust ? 'Busted' : gap === 0 ? 'Exact Number' : win ? 'Close Call' : 'Fell Short',
    summary: `${st.total}/${p.target} ${p.statLabel || ''}`.trim(),
    grid: [`${'🟦'.repeat(st.picks.length)}${'⬜'.repeat(p.slots - st.picks.length)} ${st.bust ? '💥' : gap === 0 ? '🎯' : '🛑'}`] };
}

// ---------- UI ----------
export default {
  id: 'scoretarget',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    let reported = false;
    const order = seededShuffle(p.pool.map((_, i) => i), p.id);
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const score = h('div', { class: 'scoreboard compact' });
    const cards = h('div', { class: 'sc-pool' });
    const standBtn = h('button', { class: 'btn primary big', type: 'button' }, '🛑 Stand');

    function render() {
      score.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'TOTAL'), h('strong', null, String(st.total))),
        h('div', { class: 'stat' }, h('span', null, 'TARGET'), h('strong', null, String(p.target))),
        h('div', { class: 'stat' }, h('span', null, 'PICKS'), h('strong', null, `${st.picks.length}/${p.slots}`)));
      cards.replaceChildren(...order.map((i) => {
        const picked = st.picks.includes(i);
        const b = h('button', { type: 'button', class: `aur-card${picked ? ' picked' : ''}`, 'aria-pressed': String(picked), disabled: st.over || picked },
          h('strong', null, p.pool[i].name), h('span', { class: 'rating' }, picked || st.over ? String(p.pool[i].value) : '?'));
        b.addEventListener('click', () => { const r = pick(p, st, i); msg.textContent = r.type === 'bust' ? `💥 +${r.value} — over the target!` : `+${r.value} ${p.statLabel || ''}`; render(); });
        return b;
      }));
      standBtn.disabled = st.over || !st.picks.length;
      if (st.over) finish();
    }
    standBtn.addEventListener('click', () => { stand(st); msg.textContent = 'You stand.'; render(); });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}. Best possible: ${bestTotal(p)}.`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Values are hidden until you pick. Reach ${p.target} ${p.statLabel || ''} using up to ${p.slots} wrestlers. Go over and you bust. Within ${p.tolerance ?? 3} wins.`),
      score, cards, h('div', { class: 'actions' }, standBtn), msg);
    render();
  },
};
