// Split-Face — a mashup face cut into 3 strips (top / middle / bottom), each from a different superstar.
// 1 point per right strip, +2 Clean Sweep for all three (5 max). Strips use real image crops when imageUrl is set,
// and a styled badge with a text clue when it is not.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { imageFor } from '../core/portrait.js';
import { hashString } from '../core/daily.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const LAYERS = [
  { key: 'top', label: 'TOP', icon: '💈', hint: 'Hair · forehead · bandana · mask top' },
  { key: 'middle', label: 'MIDDLE', icon: '👀', hint: 'Eyes · nose bridge · face paint' },
  { key: 'bottom', label: 'BOTTOM', icon: '👄', hint: 'Mouth · beard · chin · jaw' },
];
export const CLEAN_SWEEP_BONUS = 2;
export const MAX_SCORE = 5;
export const isLayerRight = (layer, text) => findEntry([layer], text, (l) => [l.answer, ...(l.aliases || [])]) === 0;

export function grade(p, guesses) { // guesses: {top, middle, bottom} strings
  const right = LAYERS.map((l) => isLayerRight(p[l.key], guesses[l.key] || ''));
  const n = right.filter(Boolean).length;
  const sweep = n === 3;
  return { right, count: n, sweep, score: n + (sweep ? CLEAN_SWEEP_BONUS : 0) };
}
export function buildOutcome(p, guesses) {
  const g = grade(p, guesses);
  return { win: g.count >= 2, points: Math.round((100 * g.score) / MAX_SCORE), score: g.score, max: MAX_SCORE,
    tier: g.sweep ? 'Clean Sweep' : g.count === 2 ? 'Two-Thirds Champ' : g.count === 1 ? 'Lucky Guess' : 'Mismatch',
    summary: `${g.count}/3 layers${g.sweep ? ' + sweep' : ''} · ${g.score}/${MAX_SCORE}`,
    grid: [g.right.map((r) => (r ? '🟩' : '🟥')).join('') + (g.sweep ? ' 🧹' : '')] };
}

// ---------- UI ----------
export default {
  id: 'splitface',
  mount(el, ctx) {
    const p = ctx.puzzle;
    let done = false;
    const face = h('div', { class: 'sf-face' });
    const strip = (l, i) => {
      const L = p[l.key]; const hue = hashString(L.answer) % 360;
      const box = h('div', { class: `sf-strip sf-${l.key}`, style: `--hue:${hue}` });
      const src = imageFor(L.answer, L.imageUrl);
      if (src) {
        const img = h('img', { src, alt: '', referrerpolicy: 'no-referrer' });
        img.addEventListener('error', () => { img.remove(); box.classList.add('noimg'); });
        box.append(img);
      } else box.classList.add('noimg');
      box.append(h('div', { class: 'sf-fallback' }, h('span', { class: 'sf-icon' }, l.icon), h('strong', null, l.label), h('em', null, L.clue || l.hint)));
      return box;
    };
    face.replaceChildren(...LAYERS.map(strip));
    const inputs = {};
    const rows = LAYERS.map((l) => {
      const input = h('input', { type: 'text', class: 'input', placeholder: `${l.label} strip — who?`, autocomplete: 'off', 'aria-label': `${l.label} strip superstar` });
      inputs[l.key] = input;
      return h('label', { class: 'sf-row', 'data-layer': l.key }, h('span', null, `${l.icon} ${l.label}`), input, h('b', { class: 'sf-mark' }, ''));
    });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const form = h('form', { class: 'sf-form' }, ...rows, h('button', { type: 'submit', class: 'btn primary big' }, '🔒 Lock in mashup'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (done) return;
      if (!LAYERS.some((l) => inputs[l.key].value.trim())) { msg.textContent = 'Type at least one name.'; return; }
      done = true;
      const guesses = Object.fromEntries(LAYERS.map((l) => [l.key, inputs[l.key].value]));
      const g = grade(p, guesses);
      LAYERS.forEach((l, i) => {
        const row = form.querySelector(`[data-layer="${l.key}"]`);
        row.classList.add(g.right[i] ? 'right' : 'wrong'); inputs[l.key].disabled = true;
        row.querySelector('.sf-mark').textContent = g.right[i] ? '✅' : `❌ ${p[l.key].answer}`;
        face.children[i].classList.add('revealed', g.right[i] ? 'right' : 'wrong');
        face.children[i].querySelector('.sf-fallback em').textContent = p[l.key].answer;
      });
      form.querySelector('button').hidden = true;
      if (g.sweep) { face.classList.add('sweep'); pyro(face, 56); }
      const o = buildOutcome(p, guesses);
      msg.textContent = g.sweep ? '🧹 CLEAN SWEEP! +2 bonus' : `${g.count}/3 layers right`;
      ctx.complete(o);
    });
    el.replaceChildren(h('p', { class: 'prompt' }, 'Three superstars, one face. Name every strip.'),
      h('p', { class: 'muted small' }, '1 point per layer, +2 for a Clean Sweep (5 max).'), face, form, msg);
    inputs.top.focus();
  },
};
