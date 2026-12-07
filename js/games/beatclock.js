// Beat the Clock — 60.0 seconds, 5 roster prompts in a row. A wrong guess slices 5.0 seconds off the clock.
// Clear all five before 0.0 to win. Seconds left is the tiebreak score.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const START_MS = 60000; export const PENALTY_MS = 5000;
export const startMs = (p) => (p.seconds || 60) * 1000;
export const penaltyMs = (p) => (p.penalty || 5) * 1000;
export function check(prompt, text, used = []) {
  const i = findEntry(prompt.answers, text, (a) => [a.name, ...(a.aliases || [])]);
  if (i < 0) return { type: 'wrong' };
  return used.includes(i) ? { type: 'repeat', index: i } : { type: 'ok', index: i, name: prompt.answers[i].name };
}
export const wrong = (ms, pen) => Math.max(0, ms - pen);
export const fmt = (ms) => (Math.max(0, ms) / 1000).toFixed(1);
export function buildOutcome(p, { cleared, remainingMs, wrongs }) {
  const total = p.prompts.length; const won = cleared >= total && remainingMs > 0;
  const points = won ? clamp(60 + Math.round((40 * remainingMs) / startMs(p)), 60, 100) : Math.round((60 * cleared) / total * 0.8);
  return { win: won, points, score: won ? Math.round(remainingMs) : cleared, max: won ? startMs(p) : total,
    tier: won ? (remainingMs >= startMs(p) * 0.5 ? 'Untouchable' : 'Champion') : cleared >= 3 ? 'Almost There' : 'Time Expired',
    summary: won ? `${fmt(remainingMs)}s left · ${wrongs} wrong` : `${cleared}/${total} cleared`,
    detail: String(Math.round(remainingMs)),
    grid: [Array.from({ length: total }, (_, i) => (i < cleared ? '🟩' : '⬛')).join('') + (won ? ` ⏱${fmt(remainingMs)}s 🏆` : ' ⏱0.0s')] };
}

// ---------- UI ----------
export default {
  id: 'beatclock',
  mount(el, ctx) {
    const p = ctx.puzzle; let ms = startMs(p); let i = 0; let wrongs = 0; let timer = null; let last = 0; let running = false; let reported = false;
    const used = p.prompts.map(() => []);
    const clock = h('div', { class: 'bc-clock', role: 'timer' }, fmt(ms));
    const dots = h('div', { class: 'bc-dots' });
    const prompt = h('p', { class: 'bc-prompt' });
    const input = h('input', { type: 'text', class: 'input', placeholder: 'Type a name…', autocomplete: 'off', 'aria-label': 'Answer' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Lock in'));
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const wrap = h('div', { class: 'bc' });
    const startBtn = h('button', { type: 'button', class: 'btn primary big' }, '⏱ Start the clock');
    const play = h('div', { class: 'bc-play' }, prompt, form);
    play.hidden = true;

    const paint = () => { clock.textContent = fmt(ms); clock.classList.toggle('low', ms <= 10000); dots.replaceChildren(...p.prompts.map((_, k) => h('span', { class: `bc-dot${k < i ? ' done' : k === i ? ' now' : ''}` }))); };
    function end() {
      if (reported) return; reported = true; clearInterval(timer); running = false;
      input.disabled = true; form.hidden = true;
      const o = buildOutcome(p, { cleared: i, remainingMs: ms, wrongs });
      if (o.win) { wrap.classList.add('won'); pyro(wrap, 70); }
      msg.textContent = o.win ? `🏆 BELT WON with ${fmt(ms)}s left!` : '⏰ Time expired.';
      ctx.complete(o);
    }
    function tick() { const now = performance.now(); ms -= now - last; last = now; if (ms <= 0) { ms = 0; paint(); end(); return; } clock.textContent = fmt(ms); clock.classList.toggle('low', ms <= 10000); }
    function show() { prompt.textContent = `${i + 1}/${p.prompts.length} · ${p.prompts[i].prompt}`; paint(); input.value = ''; input.focus(); }
    startBtn.addEventListener('click', () => { // started by a click so the player is ready
      startBtn.hidden = true; play.hidden = false; running = true; last = performance.now(); timer = setInterval(tick, 100); show();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault(); if (!running || !input.value.trim()) return;
      tick(); if (!running) return;
      const r = check(p.prompts[i], input.value, used[i]);
      if (r.type === 'ok') {
        used[i].push(r.index); i++; msg.textContent = `✅ ${r.name}`;
        if (i >= p.prompts.length) { paint(); end(); return; }
        show();
      } else {
        wrongs++; ms = wrong(ms, penaltyMs(p)); msg.textContent = r.type === 'repeat' ? '❌ Already used. −5.0s' : '❌ Wrong. −5.0s';
        wrap.classList.add('shake', 'hurt'); setTimeout(() => wrap.classList.remove('shake', 'hurt'), 450);
        input.value = ''; paint(); if (ms <= 0) end(); else input.focus();
      }
    });
    wrap.append(clock, dots, startBtn, play, msg);
    el.replaceChildren(h('p', { class: 'prompt' }, p.title), h('p', { class: 'muted small' }, `${p.prompts.length} prompts. ${fmt(startMs(p))} seconds. Each wrong guess costs ${fmt(penaltyMs(p))} seconds.`), wrap);
    const stop = new MutationObserver(() => { if (!wrap.isConnected) { clearInterval(timer); stop.disconnect(); } });
    stop.observe(el, { childList: true });
    paint();
  },
};
