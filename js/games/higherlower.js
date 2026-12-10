// Higher or Lower — one question, a rolling chain of up to 10 matchups. The winner stays on its own side.
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { portrait } from '../core/portrait.js';
import { clamp } from '../core/rating.js';
import { pyro, ringFlash, isMilestone } from '../core/fx.js';
import { machoSay } from '../core/macho.js';

// Counts a number up from 0 so the reveal has some drama.
function countUp(node, to, ms = 520) {
  const end = Number(to); if (!Number.isFinite(end) || matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = String(to); return; }
  const t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / ms); node.textContent = String(Math.round(end * (1 - (1 - k) ** 3))); if (k < 1 && node.isConnected) requestAnimationFrame(step); else node.textContent = String(to); }; requestAnimationFrame(step);
}

// ---------- pure logic (unit-tested) ----------
// Two sides. The winner stays on its side (left stays left, right stays right); only the losing side gets a new challenger.
export function createState(p) {
  const order = seededShuffle(p.contenders.map((_, i) => i), p.id);
  return { order, total: Math.min(10, order.length - 1), k: 0, left: order[0], right: order[1], results: [], firstMiss: null, streak: 0, bestStreak: 0, over: false };
}
export const matchup = (st) => ({ left: st.left, right: st.right });
// choice = contender index (the one on screen you think is higher). Ties: either pick is right and your pick stays.
export function pick(p, st, choice) {
  if (st.over) return { type: 'over' };
  const { left, right } = matchup(st);
  if (choice !== left && choice !== right) return { type: 'invalid' };
  const a = p.contenders[left].value; const b = p.contenders[right].value;
  const other = choice === left ? right : left;
  const ok = p.contenders[choice].value >= p.contenders[other].value;
  const winnerSide = a === b ? (choice === left ? 'left' : 'right') : a > b ? 'left' : 'right';
  const result = { left, right, winner: winnerSide === 'left' ? left : right, winnerSide };
  st.results.push(ok);
  if (ok) { st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else { if (st.firstMiss == null) st.firstMiss = st.k + 1; st.streak = 0; }
  st.k++;
  if (st.k >= st.total) st.over = true;
  else if (winnerSide === 'left') st.right = st.order[st.k + 1]; else st.left = st.order[st.k + 1];
  return { type: ok ? 'right' : 'wrong', ...result };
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
    const meter = h('div', { class: 'hl-streak' }, h('span', { class: 'flame' }, '🔥'), h('b', null, '0'), h('div', { class: 'hl-bar' }, h('i')), h('small', null, `Best 0`));

    function card(idx, reveal, onPick, won, mark) {
      const c = p.contenders[idx];
      const b = h('button', { type: 'button', class: `hl-card${won ? ' won' : ''}${mark ? ` ${mark}` : ''}`, disabled: !onPick || busy },
        portrait(c, 'big'), h('strong', null, c.name), h('span', { class: 'rating' }, reveal ? '0' : '?'));
      if (reveal) countUp(b.querySelector('.rating'), c.value);
      if (onPick) b.addEventListener('click', onPick);
      return b;
    }

    function render(last) {
      meter.querySelector('b').textContent = String(st.streak); meter.querySelector('i').style.width = `${Math.min(100, (st.streak / st.total) * 100)}%`; meter.querySelector('small').textContent = `Best ${st.bestStreak}`; meter.classList.toggle('hot', st.streak >= 3); meter.classList.toggle('blaze', st.streak >= 6);
      pips.replaceChildren(...Array.from({ length: st.total }, (_, i) => h('i', { class: st.results[i] === undefined ? '' : st.results[i] ? 'ok' : 'bad' })));
      if (st.over && !last) return finish();
      const m = last || matchup(st);
      arena.replaceChildren(
        card(m.left, !!last, last ? null : () => choose(m.left), last && last.winnerSide === 'left', last && (last.winnerSide === 'left' ? 'good' : 'lost')),
        h('div', { class: 'vs' }, 'VS'),
        card(m.right, !!last, last ? null : () => choose(m.right), last && last.winnerSide === 'right', last && (last.winnerSide === 'right' ? 'good' : 'lost')));
      // Wrong pick: the card you tapped (the loser) goes red.
      if (last && last.type === 'wrong') {
        const bad = arena.querySelectorAll('.hl-card')[last.winnerSide === 'left' ? 1 : 0]; if (bad) { bad.classList.remove('lost'); bad.classList.add('bad'); }
      }
      if (last && last.type === 'right' && (st.streak === 5 || st.streak === 8)) machoSay('win', { mode: 'up', line: st.streak === 5 ? 'Ooooh yeeeah!' : 'Cream of the crop!', ms: 2600 });
      if (last && last.type === 'right' && isMilestone(st.streak)) { arena.classList.add('arena-fx'); pyro(arena); ringFlash(arena); setTimeout(() => arena.classList.remove('arena-fx'), 900); }
    }

    function choose(idx) {
      if (busy) return;
      const r = pick(p, st, idx);
      busy = true;
      msg.textContent = r.type === 'right' ? `✅ Correct${isMilestone(st.streak) ? ` · 🔥 ${st.streak} in a row!` : ''}` : '❌ Wrong';
      render(r);
      setTimeout(() => { busy = false; msg.textContent = ''; render(); }, 450); // quick: just long enough to see green/red
    }

    function finish() {
      arena.replaceChildren();
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.question), meter, pips, arena, msg);
    render();
  },
};
