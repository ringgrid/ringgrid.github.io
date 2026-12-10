// Wrestle Golf — a fixed 5-hole daily round. Guess the number; each hole scores the exact difference (scaled by the hole's divisor, no cap).
// Lowest total wins. You play against an AI golfer; in a Challenge a Buddy link your buddy's card appears beside yours.
import { h } from '../core/dom.js';
import { clamp } from '../core/rating.js';
import { mulberry32, hashString } from '../core/daily.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const HOLE_OPTIONS = [5]; // fixed 5-hole round (no 9-hole option)
export const DEFAULT_HOLES = 5;
export const capOf = (p) => (Number.isFinite(p.maxPenaltyPerHole) ? p.maxPenaltyPerHole : null); // optional; the daily data sets none

export function penalty(p, hole, guess) {
  const raw = Math.round(Math.abs(Number(guess) - hole.target) / (hole.scaleDivisor || 1));
  const cap = capOf(p);
  return cap == null ? raw : Math.min(raw, cap);
}
export const holeEmoji = (strokes) => (strokes === 0 ? '🎯' : strokes <= 2 ? '🟩' : strokes <= 5 ? '🟨' : strokes <= 9 ? '🟧' : '🟥');
export const parName = (strokes) => (strokes === 0 ? 'Hole-in-one' : strokes <= 2 ? 'Birdie' : strokes <= 5 ? 'Par' : strokes <= 9 ? 'Bogey' : 'Double bogey+');

export const createState = (p, count) => ({ count, guesses: [], strokes: [], over: false });
export const strokesFor = (p, guesses) => guesses.map((g, i) => penalty(p, p.holes[i], g));

export function play(p, st, guess) {
  if (st.over) return { type: 'over' };
  if (guess === '' || guess == null || !Number.isFinite(Number(guess))) return { type: 'invalid' };
  const hole = p.holes[st.guesses.length];
  const s = penalty(p, hole, guess);
  st.guesses.push(Number(guess)); st.strokes.push(s);
  if (st.guesses.length >= st.count) st.over = true;
  return { type: 'ok', strokes: s, target: hole.target, exact: s === 0 };
}
export const total = (st) => st.strokes.reduce((a, b) => a + b, 0);
// Par: a hole is par 4 (0 = hole-in-one, 1-2 birdie, 3-5 around par, 6-9 bogey), so a 5-hole course is par 20. Under par is possible.
export const PAR = 4;
export const coursePar = (count) => PAR * count;
export const toPar = (strokes, count) => strokes - coursePar(count);
export const fmtPar = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `\u2212${Math.abs(n)}`);

// The AI golfer: seeded and deterministic. About one hole in eight is dead on; the rest miss by 5-50% of the answer.
export function aiGuess(p, i) {
  const t = p.holes[i].target; const r = mulberry32(hashString(`${p.id}:ai:${i}`));
  if (r() < 0.12) return t;
  const dev = Math.max(1, Math.round(Math.abs(t) * (0.05 + 0.45 * r())));
  return Math.max(0, t + (r() < 0.5 ? -dev : dev));
}
export function aiRound(p, count) {
  const guesses = Array.from({ length: count }, (_, i) => aiGuess(p, i));
  const strokes = strokesFor(p, guesses);
  return { guesses, strokes, total: strokes.reduce((a, b) => a + b, 0) };
}

// A buddy's card travels inside the challenge link as "count:guess,guess,…".
export const encodeDetail = (st) => `${st.count}:${st.guesses.join(',')}`;
export function decodeDetail(p, detail) {
  const m = /^(\d+):([-\d.,]*)$/.exec(String(detail || ''));
  if (!m) return null;
  const count = Number(m[1]); const guesses = m[2].split(',').filter((x) => x !== '').map(Number);
  if (!HOLE_OPTIONS.includes(count) || count > p.holes.length || guesses.length !== count || guesses.some((g) => !Number.isFinite(g))) return null;
  const strokes = strokesFor(p, guesses);
  return { count, guesses, strokes, total: strokes.reduce((a, b) => a + b, 0) };
}

export function buildOutcome(p, st) {
  const t = total(st); const ai = aiRound(p, st.count);
  const worst = st.count * 10; // 10 strokes a hole is the scale for 0-100 points (not a cap on the hole)
  const points = clamp(Math.round(100 * (1 - t / worst)), 0, 100);
  return { win: t < ai.total, points, score: t, max: worst,
    tier: t === 0 ? 'Perfect Round' : t < ai.total ? (points >= 70 ? 'Tour Pro' : 'Beat the AI') : points >= 40 ? 'Weekend Golfer' : 'Rough Round',
    summary: `${st.count} holes · ${t} strokes (${fmtPar(toPar(t, st.count))}) · AI ${ai.total}`,
    detail: encodeDetail(st),
    grid: [st.strokes.map(holeEmoji).join(''), `AI ${ai.strokes.map(holeEmoji).join('')}`] };
}

// ---------- UI ----------
export default {
  id: 'golf',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const buddy = ctx.rival && ctx.rival.detail ? decodeDetail(p, ctx.rival.detail) : null; // buddy card from the challenge link
    const sizes = HOLE_OPTIONS.filter((n) => n <= p.holes.length);
    const body = h('div', { class: 'rg' });
    el.replaceChildren(body);

    function chooser() { start(buddy ? buddy.count : DEFAULT_HOLES); } // always 5 holes; no length picker

    function start(count) {
      const st = createState(p, count);
      const ai = aiRound(p, count);
      let reported = false;
      const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
      const card = h('div', { class: 'rg-hole' });
      const sheet = h('div', { class: 'rg-sheet-wrap' });
      const input = h('input', { type: 'number', inputmode: 'decimal', class: 'input', 'aria-label': 'Your guess', placeholder: 'Your guess' });
      const go = h('button', { type: 'submit', class: 'btn primary' }, '⛳ Swing');
      const form = h('form', { class: 'guess-form' }, input, go);

      const cell = (shown, g, s) => h('td', { class: shown ? `s${s === 0 ? 'x' : s <= 2 ? 'g' : s <= 5 ? 'y' : 'r'}` : '' }, shown ? [h('b', null, String(g)), h('small', null, s === 0 ? '🎯 0' : `+${s}`)] : '—');
      function scorecard() {
        const done = st.guesses.length;
        const row = (label, cls, data, tot, who) => h('tr', { class: cls }, h('th', null, label),
          ...Array.from({ length: count }, (_, i) => (i < done ? cell(true, data.guesses[i], data.strokes[i]) : cell(false))),
          h('td', { class: 'rg-total' }, done ? String(who.slice(0, done).reduce((a, b) => a + b, 0)) : '—'));
        const you = { guesses: st.guesses, strokes: st.strokes };
        const rows = [
          h('tr', { class: 'rg-target' }, h('th', null, 'TARGET'), ...Array.from({ length: count }, (_, i) => h('td', null, i < done ? String(p.holes[i].target) : '?')), h('td', { class: 'rg-total' }, '')),
          h('tr', { class: 'rg-par' }, h('th', null, 'PAR'), ...Array.from({ length: count }, () => h('td', null, String(PAR))), h('td', { class: 'rg-total' }, String(coursePar(count)))),
          row('YOU', 'you', you, 0, st.strokes), row('AI', 'ai', ai, 0, ai.strokes)];
        if (buddy) rows.push(row('BUDDY', 'buddy', buddy, 0, buddy.strokes));
        return h('table', { class: 'rg-sheet' },
          h('thead', null, h('tr', null, h('th', null, 'HOLE'), ...Array.from({ length: count }, (_, i) => h('th', { class: i === done && !st.over ? 'now' : '' }, [String(i + 1), portrait({ name: p.holes[i].subject?.name || `Hole ${i + 1}`, imageUrl: p.holes[i].subject?.imageUrl }, 'mini')])), h('th', { class: 'rg-total' }, 'TOT'))),
          h('tbody', null, rows));
      }

      const fairway = h('div', { class: 'rg-fairway', 'aria-hidden': 'true' });
      function drawFairway() {
        const d = st.guesses.length;
        fairway.replaceChildren(h('div', { class: 'rg-lane' }), ...Array.from({ length: count }, (_, i) => h('span', { class: `rg-flag${i < d ? ' done' : i === d ? ' now' : ''}`, style: `left:${(i + 0.5) * 100 / count}%` }, i < d ? '\u26f3' : String(i + 1))),
          h('span', { class: 'rg-ball', style: `left:${Math.min(d, count - 0.5) * 100 / count + (d >= count ? 0 : 0.5 * 100 / count - 4)}%` }, '\u26aa'));
      }
      function render() {
        drawFairway();
        const i = st.guesses.length;
        const hole = p.holes[Math.min(i, count - 1)];
        sheet.replaceChildren(scorecard());
        if (!st.over) {
          card.replaceChildren(h('div', { class: 'rg-holehead' }, hole.subject && hole.subject.name ? portrait({ name: hole.subject.name, imageUrl: hole.subject.imageUrl, eager: true }, 'big') : null, h('div', null, h('h3', null, `Hole ${hole.hole} · Par ${PAR}`), h('small', { class: 'muted' }, hole.subject && hole.subject.name ? hole.subject.name : ''))), h('p', { class: 'prompt' }, hole.prompt), h('p', { class: 'muted small' }, `Unit: ${hole.unit || 'number'}`));
        } else card.replaceChildren();
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (st.over) return;
        const hole = p.holes[st.guesses.length];
        const r = play(p, st, input.value);
        if (r.type === 'invalid') { msg.textContent = 'Enter a number.'; return; }
        input.value = '';
        msg.textContent = `${holeEmoji(r.strokes)} ${parName(r.strokes)}: the answer was ${hole.target}. ${r.exact ? 'Dead on!' : `+${r.strokes}`}`;
        render();
        if (r.exact) { sheet.classList.add('titantron'); pyro(sheet, 44); setTimeout(() => sheet.classList.remove('titantron'), 1100); }
        if (st.over) finish();
        else input.focus();
      });

      function finish() {
        if (reported) return; reported = true;
        input.disabled = true; go.disabled = true; form.hidden = true;
        const o = buildOutcome(p, st);
        const rival = buddy ? ` Buddy ${buddy.total}.` : '';
        msg.textContent += ` · Round: ${o.summary}.${rival} ${o.tier}`;
        ctx.complete(o);
      }

      body.replaceChildren(h('p', { class: 'prompt' }, p.title), fairway, buddy ? h('p', { class: 'challenge-banner' }, `⚔️ Your buddy shot ${buddy.total}. Their card fills in as you play.`) : null, sheet, card, form, msg);
      render();
      input.focus();
    }
    chooser();
  },
};
