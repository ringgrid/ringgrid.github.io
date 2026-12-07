// Contract Negotiations — book a 4-match card under a $15M payroll cap that fills the broadcast window exactly (20 minutes)
// and reaches the target combined star rating. Every wrestler has a cost, match minutes and a star rating.
import { h } from '../core/dom.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const MATCHES = 4;
export const totals = (p, ids) => {
  const L = ids.map((id) => p.pool.find((w) => w.id === id)).filter(Boolean);
  return { cost: L.reduce((s, w) => s + w.cost, 0), minutes: L.reduce((s, w) => s + w.minutes, 0), stars: Math.round(L.reduce((s, w) => s + w.stars, 0) * 10) / 10, count: L.length };
};
export function check(p, ids) {
  const t = totals(p, ids);
  const costOk = t.cost <= p.cap; const minOk = t.minutes === p.minutes; const starsOk = t.stars >= p.targetStars; const countOk = t.count === MATCHES;
  return { ...t, costOk, minOk, starsOk, countOk, ok: costOk && minOk && starsOk && countOk };
}
export function solutions(p) { // every valid 4-wrestler card
  const out = []; const n = p.pool.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    const ids = [a, b, c, d].map((i) => p.pool[i].id);
    if (check(p, ids).ok) out.push(ids);
  }
  return out;
}
export const bookingPoints = (fails) => Math.max(60, 100 - 10 * fails);
export function buildOutcome(p, { booked, fails, ids }) {
  if (!booked) return { win: false, points: 0, score: 0, max: p.targetStars, tier: 'Card Cancelled', summary: `No valid card · ${fails} failed booking${fails === 1 ? '' : 's'}`, grid: ['🟥'.repeat(Math.min(fails, 6)) || '🟥'] };
  const t = totals(p, ids);
  return { win: true, points: bookingPoints(fails), score: t.stars, max: p.targetStars, tier: fails === 0 ? 'Booked Solid' : 'Booked in the End',
    summary: `$${t.cost}M · ${t.minutes} min · ${t.stars}★${fails ? ` · ${fails} failed` : ''}`, grid: ['🟥'.repeat(Math.min(fails, 6)) + '🟩'.repeat(MATCHES) + ' ⭐'] };
}

// ---------- UI ----------
export default {
  id: 'contract',
  mount(el, ctx) {
    const p = ctx.puzzle; const picked = new Set(); let fails = 0; let over = false;
    const meters = h('div', { class: 'cn-meters' });
    const pool = h('div', { class: 'cn-pool' });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const bookBtn = h('button', { type: 'button', class: 'btn primary big' }, '📝 Book the card');
    const giveBtn = h('button', { type: 'button', class: 'btn ghost' }, 'Give up');
    const meter = (label, now, max, bad, text) => h('div', { class: `cn-meter${bad ? ' bad' : ''}` }, `${label}: ${text}`, h('div', { class: 'cn-bar' }, h('i', { style: `width:${Math.min(100, (now / max) * 100)}%` })));
    function paint() {
      const t = totals(p, [...picked]);
      meters.replaceChildren(
        meter('Payroll', t.cost, p.cap, t.cost > p.cap, `$${t.cost}M / $${p.cap}M cap`),
        meter('Broadcast time', t.minutes, p.minutes, t.minutes > p.minutes, `${t.minutes} / ${p.minutes} min (must fill exactly)`),
        meter('Card quality', t.stars, p.targetStars, false, `${t.stars}★ / ${p.targetStars}★ target`),
        h('div', { class: 'cn-meter' }, `Matches booked: ${t.count} / ${MATCHES}`));
      [...pool.children].forEach((b) => { const id = b.dataset.id; b.classList.toggle('on', picked.has(id)); b.disabled = over || (!picked.has(id) && picked.size >= MATCHES); });
      bookBtn.disabled = over || picked.size !== MATCHES;
    }
    function end(booked) {
      over = true; paint(); giveBtn.hidden = true; bookBtn.hidden = true;
      const ids = booked ? [...picked] : solutions(p)[0] || [];
      if (!booked) { picked.clear(); ids.forEach((i) => picked.add(i)); paint(); }
      const o = buildOutcome(p, { booked, fails, ids });
      if (booked) { pyro(pool, 64); msg.textContent = '🏆 BOOKED SOLID! A main-event card.'; } else msg.textContent = 'Card cancelled. One valid card is shown above.';
      ctx.complete(o);
    }
    bookBtn.addEventListener('click', () => {
      const r = check(p, [...picked]);
      if (r.ok) { end(true); return; }
      fails++;
      const why = [!r.costOk ? `over the cap by $${r.cost - p.cap}M` : '', !r.minOk ? `${r.minutes} min, not ${p.minutes}` : '', !r.starsOk ? `${r.stars}★ is under ${p.targetStars}★` : ''].filter(Boolean).join(' · ');
      msg.textContent = `❌ The network rejects it: ${why}. (${fails} failed)`;
    });
    giveBtn.addEventListener('click', () => end(false));
    pool.replaceChildren(...p.pool.map((w) => {
      const b = h('button', { type: 'button', class: 'cn-card', 'data-id': w.id }, portrait(w, 'mini'), h('strong', null, w.name), h('span', null, `$${w.cost}M · ${w.minutes} min · `, h('b', null, `${w.stars.toFixed(1)}★`)));
      b.addEventListener('click', () => { if (over) return; if (picked.has(w.id)) picked.delete(w.id); else if (picked.size < MATCHES) picked.add(w.id); msg.textContent = ''; paint(); });
      return b;
    }));
    el.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Book ${MATCHES} wrestlers, one per match. Stay at or under $${p.cap}M, fill exactly ${p.minutes} minutes, and reach ${p.targetStars}★ combined.`),
      meters, pool, h('div', { class: 'actions' }, bookBtn, giveBtn), msg);
    paint();
  },
};
