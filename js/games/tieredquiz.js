// Tiered Quiz — climb Jobber (10) → Hall of Fame (100). Before each question you may BANK your pot and stop,
// or risk it: a wrong answer forfeits the whole pot.
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const createState = () => ({ k: 0, pot: 0, banked: false, results: [], over: false });
export const maxScore = (p) => p.tiers.reduce((s, t) => s + t.points, 0);

export function answer(p, st, option) {
  if (st.over) return { type: 'over' };
  const t = p.tiers[st.k];
  const ok = option === t.answer;
  st.results.push(ok ? 'right' : 'wrong');
  if (ok) { st.pot += t.points; st.k++; if (st.k >= p.tiers.length) st.over = true; return { type: 'right', pts: t.points }; }
  st.pot = 0; st.over = true;
  return { type: 'wrong', answer: t.answer };
}
export function bank(st) { if (st.over || st.pot <= 0) return false; st.banked = true; st.over = true; return true; }
export const finalScore = (st) => (st.banked || st.results.every((r) => r === 'right') ? st.pot : 0);

export function buildOutcome(p, st) {
  const score = finalScore(st); const max = maxScore(p);
  const cleared = st.results.filter((r) => r === 'right').length;
  const grid = p.tiers.map((_, i) => (st.results[i] === 'right' ? '🟩' : st.results[i] === 'wrong' ? '🟥' : '⬜')).join('') + (st.banked ? ' 🏦' : '');
  return { win: score >= 100, points: clamp(Math.round((score / max) * 100), 0, 100), score, max,
    tier: cleared >= p.tiers.length ? p.tiers[p.tiers.length - 1].tier : cleared ? p.tiers[cleared - 1].tier : 'Jobber',
    summary: `${score} pts${st.banked ? ' banked' : ''}`, grid: [grid] };
}

// ---------- UI ----------
export default {
  id: 'tieredquiz',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const ladder = h('ol', { class: 'tq-ladder', reversed: true });
    const stage = h('div', { class: 'tq-stage' });

    function render() {
      ladder.replaceChildren(...p.tiers.map((t, i) => h('li', { class: `t5-row${st.results[i] === 'right' ? ' solved' : st.results[i] === 'wrong' ? ' failed' : i === st.k && !st.over ? ' current' : ' locked'}` },
        h('span', { class: 'rank' }, String(t.points)), h('strong', null, t.tier))).reverse());
      if (st.over) { stage.replaceChildren(); return finish(); }
      const t = p.tiers[st.k];
      const opts = seededShuffle(t.options, `${p.id}:${st.k}`);
      const bankBtn = h('button', { class: 'btn ghost', type: 'button', disabled: st.pot <= 0 }, `🏦 Bank ${st.pot} pts and stop`);
      bankBtn.addEventListener('click', () => { bank(st); msg.textContent = `Banked ${st.pot} pts.`; render(); });
      stage.replaceChildren(
        h('p', { class: 'muted small' }, `${t.tier} · ${t.points} pts · pot ${st.pot}`),
        h('p', { class: 'prompt' }, t.question),
        h('div', { class: 'tq-opts' }, opts.map((o) => {
          const b = h('button', { type: 'button', class: 'pick' }, o);
          b.addEventListener('click', () => { const r = answer(p, st, o); msg.textContent = r.type === 'right' ? `✅ +${r.pts}` : `❌ It was ${r.answer}. Pot lost.`; render(); });
          return b;
        })),
        bankBtn);
    }

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, 'Answer to climb. Bank any time to lock in your pot. A wrong answer loses it all.'), ladder, stage, msg);
    render();
  },
};
