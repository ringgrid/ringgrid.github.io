// Ring Golf — 3, 6 or 9 holes. Guess the number; strokes = how far off you are (scaled), capped per hole when the puzzle sets a cap.
import { h } from '../core/dom.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const HOLE_OPTIONS = [3, 6, 9];
export const capOf = (p) => (Number.isFinite(p.maxPenaltyPerHole) ? p.maxPenaltyPerHole : null);

export function penalty(p, hole, guess) {
  const raw = Math.round(Math.abs(Number(guess) - hole.target) / (hole.scaleDivisor || 1));
  const cap = capOf(p);
  return cap == null ? raw : Math.min(raw, cap);
}
export const holeEmoji = (strokes) => (strokes === 0 ? '🎯' : strokes <= 2 ? '🟩' : strokes <= 5 ? '🟨' : strokes <= 9 ? '🟧' : '🟥');
export const parName = (strokes) => (strokes === 0 ? 'Hole-in-one' : strokes <= 2 ? 'Birdie' : strokes <= 5 ? 'Par' : strokes <= 9 ? 'Bogey' : 'Double bogey+');

export const createState = (p, count) => ({ count, guesses: [], strokes: [], over: false });

export function play(p, st, guess) {
  if (st.over) return { type: 'over' };
  if (guess === '' || guess == null || !Number.isFinite(Number(guess))) return { type: 'invalid' };
  const hole = p.holes[st.guesses.length];
  const s = penalty(p, hole, guess);
  st.guesses.push(Number(guess)); st.strokes.push(s);
  if (st.guesses.length >= st.count) st.over = true;
  return { type: 'ok', strokes: s, target: hole.target };
}

export const total = (st) => st.strokes.reduce((a, b) => a + b, 0);

export function buildOutcome(p, st) {
  const t = total(st);
  const worst = st.count * (capOf(p) ?? 10); // used to turn strokes into 0-100 points
  const points = clamp(Math.round(100 * (1 - t / worst)), 0, 100);
  return { win: points >= 70, points, score: t, max: worst,
    tier: t === 0 ? 'Perfect Round' : points >= 85 ? 'Tour Pro' : points >= 70 ? 'Club Champ' : points >= 40 ? 'Weekend Golfer' : 'Rough Round',
    summary: `${st.count} holes · ${t} strokes`,
    grid: [st.strokes.map(holeEmoji).join('')] };
}

// ---------- UI ----------
export default {
  id: 'golf',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const sizes = HOLE_OPTIONS.filter((n) => n <= p.holes.length);
    const body = h('div', { class: 'rg' });
    el.replaceChildren(body);

    function chooser() {
      body.replaceChildren(h('p', { class: 'prompt' }, p.title),
        h('p', { class: 'muted small' }, `Pick your round. Even/Par is 0 — an exact guess. ${capOf(p) != null ? `Each hole is capped at +${capOf(p)}.` : 'No cap on a hole.'}`),
        h('div', { class: 'actions' }, sizes.map((n) => h('button', { type: 'button', class: 'btn primary big', onClick: () => start(n) }, `⛳ ${n} holes`))));
    }

    function start(count) {
      const st = createState(p, count);
      let reported = false;
      const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
      const card = h('div', { class: 'rg-hole' });
      const score = h('div', { class: 'scoreboard compact' });
      const input = h('input', { type: 'number', inputmode: 'decimal', class: 'input', 'aria-label': 'Your guess', placeholder: 'Your guess' });
      const go = h('button', { type: 'submit', class: 'btn primary' }, '⛳ Swing');
      const form = h('form', { class: 'guess-form' }, input, go);

      function render() {
        const i = st.guesses.length;
        const hole = p.holes[Math.min(i, count - 1)];
        score.replaceChildren(
          h('div', { class: 'stat gold' }, h('span', null, 'STROKES'), h('strong', null, String(total(st)))),
          h('div', { class: 'stat' }, h('span', null, 'HOLE'), h('strong', null, `${Math.min(i + 1, count)}/${count}`)),
          h('div', { class: 'stat' }, h('span', null, 'CARD'), h('strong', null, st.strokes.map(holeEmoji).join('') || '—')));
        if (!st.over) {
          card.replaceChildren(h('h3', null, `Hole ${hole.hole}`), h('p', { class: 'prompt' }, hole.prompt), h('p', { class: 'muted small' }, `Unit: ${hole.unit || 'number'}`));
        }
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (st.over && st.guesses.length >= count) return;
        const hole = p.holes[st.guesses.length];
        const r = play(p, st, input.value);
        if (r.type === 'invalid') { msg.textContent = 'Enter a number.'; return; }
        input.value = '';
        msg.textContent = `${holeEmoji(r.strokes)} ${parName(r.strokes)} — answer was ${hole.target}. +${r.strokes}`;
        if (st.over) { render(); finish(); } else { render(); }
      });

      function finish() {
        if (reported) return; reported = true;
        input.disabled = true; go.disabled = true;
        const o = buildOutcome(p, st);
        msg.textContent += ` · Round: ${o.summary} · ${o.tier}`;
        ctx.complete(o);
      }

      body.replaceChildren(h('p', { class: 'prompt' }, p.title), score, card, form, msg);
      render();
      input.focus();
    }
    chooser();
  },
};
