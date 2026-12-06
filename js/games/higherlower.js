// Higher or Lower — one question, a rolling chain of up to 20 matchups. The true winner stays in frame.
import { h } from '../core/dom.js';
import { seededShuffle, mulberry32, hashString } from '../core/daily.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export function createState(p) {
  const order = seededShuffle(p.contenders.map((_, i) => i), p.id);
  return { order, total: Math.min(20, order.length - 1), k: 0, champ: order[0], results: [], firstMiss: null, streak: 0, bestStreak: 0, over: false };
}
export const matchup = (st) => ({ champ: st.champ, challenger: st.order[st.k + 1] });
// choice = contender index. Ties: either pick is right and the champion stays.
export function pick(p, st, choice) {
  if (st.over) return { type: 'over' };
  const { champ, challenger } = matchup(st);
  if (choice !== champ && choice !== challenger) return { type: 'invalid' };
  const a = p.contenders[champ].value; const b = p.contenders[challenger].value;
  const ok = choice === champ ? a >= b : b >= a;
  const winner = b > a ? challenger : champ;
  st.results.push(ok);
  if (ok) { st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else { if (st.firstMiss == null) st.firstMiss = st.k + 1; st.streak = 0; }
  st.champ = winner; st.k++;
  if (st.k >= st.total) st.over = true;
  return { type: ok ? 'right' : 'wrong', champ, challenger, winner };
}

export function buildOutcome(p, st) {
  const correct = st.results.filter(Boolean).length; const total = st.total;
  const cells = st.results.map((ok, i) => (ok ? '🟩' : i + 1 === st.firstMiss ? '💥' : '🟥'));
  const rows = []; for (let i = 0; i < cells.length; i += 10) rows.push(cells.slice(i, i + 10).join(''));
  return { win: correct >= Math.ceil(total * 0.6), points: clamp(Math.round((correct / total) * 100), 0, 100), score: correct, max: total,
    tier: correct === total ? 'Perfect Run' : correct >= total * 0.8 ? 'Main Event' : correct >= total * 0.5 ? 'Midcard' : 'Jobber',
    summary: `${correct}/${total}${st.firstMiss ? ` · Streak broke on #${st.firstMiss}` : ' · Never broke'}`, grid: rows };
}

// ---------- UI ----------
export default {
  id: 'higherlower',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState(p);
    let reported = false; let busy = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const pips = h('div', { class: 'pips', 'aria-hidden': 'true' });
    const arena = h('div', { class: 'hl-arena' });

    function card(idx, reveal, onPick, state) {
      const c = p.contenders[idx];
      const b = h('button', { type: 'button', class: `hl-card${state ? ` ${state}` : ''}`, disabled: !onPick || busy },
        h('strong', null, c.name), h('span', { class: 'rating' }, reveal ? String(c.value) : '?'));
      if (onPick) b.addEventListener('click', onPick);
      return b;
    }

    function render(last) {
      pips.replaceChildren(...Array.from({ length: st.total }, (_, i) => h('i', { class: st.results[i] === undefined ? '' : st.results[i] ? 'ok' : 'bad' })));
      if (st.over && !last) return finish();
      const { champ, challenger } = last ? { champ: last.champ, challenger: last.challenger } : matchup(st);
      const flip = mulberry32(hashString(`${p.id}:flip${last ? st.k - 1 : st.k}`))() < 0.5;
      const pair = [champ, challenger];
      if (flip) pair.reverse();
      arena.replaceChildren(
        card(pair[0], !!last, last ? null : () => choose(pair[0]), last && last.winner === pair[0] ? 'won' : ''),
        h('div', { class: 'vs' }, 'VS'),
        card(pair[1], !!last, last ? null : () => choose(pair[1]), last && last.winner === pair[1] ? 'won' : ''));
    }

    function choose(idx) {
      if (busy) return;
      const r = pick(p, st, idx);
      busy = true;
      msg.textContent = r.type === 'right' ? '✅ Correct' : '❌ Wrong';
      render(r);
      setTimeout(() => { busy = false; msg.textContent = ''; render(); }, 1100);
    }

    function finish() {
      arena.replaceChildren();
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.question), h('p', { class: 'muted small' }, `${p.title}. Pick the one with more ${p.statLabel || 'points'}. The winner stays; a new challenger steps up.`), pips, arena, msg);
    render();
  },
};
