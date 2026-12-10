// Who's That Wrestler? — five mystery headshots a day. A true black silhouette; every wrong guess lights up one more body part (reverse hangman).
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';
import { imageFor } from '../core/portrait.js';
import { hashString, mulberry32 } from '../core/daily.js';
import { pyro } from '../core/fx.js';

export const POINTS = [20, 16, 12, 8, 5, 3]; // correct on guess 1..6
export const MAX_GUESSES = POINTS.length;
export const HINT_AT = 3; // the brand is shown after this many wrong guesses

// ---------- pure logic (unit-tested) ----------
export const createState = () => ({ i: 0, wrong: [], results: [], over: false, phase: 'guess' }); // results: {guesses, pts, ok}
export const current = (p, st) => p.rounds[st.i];
export const maxScore = (p) => p.rounds.length * POINTS[0];
// Spotlights on a square headshot (centre x/y and radii in %). Small ones come first, the big ones last. Tune the numbers here if a crop looks off.
export const PARTS = {
  armL: { cx: 16, cy: 72, rx: 18, ry: 26 }, armR: { cx: 84, cy: 72, rx: 18, ry: 26 }, torso: { cx: 50, cy: 70, rx: 26, ry: 27 },
  hair: { cx: 50, cy: 12, rx: 26, ry: 13 }, mouth: { cx: 50, cy: 37, rx: 14, ry: 7 } };
// Body first, face last: one arm, the other arm, the torso, then the hair, then the mouth. The eyes only show on the final reveal.
// Seeded per wrestler so every player sees the same order (only which arm comes first changes).
export function partOrder(answer) {
  const R = mulberry32(hashString(`parts:${answer}`));
  return [...(R() < 0.5 ? ['armL', 'armR'] : ['armR', 'armL']), 'torso', 'hair', 'mouth'];
}
export const level = (st) => Math.min(st.wrong.length, MAX_GUESSES - 1); // body parts lit so far (0 = pure silhouette, 5 = almost everything)
export const showHint = (st) => st.wrong.length >= HINT_AT;
const names = (r) => [r.answer, ...(r.aliases || [])];

export function submit(p, st, text) {
  if (st.over || st.phase !== 'guess') return { type: 'wait' };
  const r = current(p, st);
  if (!String(text || '').trim()) return { type: 'invalid' };
  if (findEntry([r], text, names) === 0) { const guesses = st.wrong.length + 1; const pts = POINTS[guesses - 1]; st.results.push({ guesses, pts, ok: true }); st.phase = 'reveal'; return { type: 'correct', pts, guesses }; }
  st.wrong.push(String(text).trim());
  if (st.wrong.length >= MAX_GUESSES) { st.results.push({ guesses: MAX_GUESSES, pts: 0, ok: false }); st.phase = 'reveal'; return { type: 'miss', answer: r.answer }; }
  return { type: 'wrong', left: MAX_GUESSES - st.wrong.length };
}
export function next(p, st) { if (st.phase !== 'reveal') return false; st.i++; st.wrong = []; st.phase = 'guess'; if (st.i >= p.rounds.length) st.over = true; return true; }

export function buildOutcome(p, st) {
  const score = st.results.reduce((s, r) => s + r.pts, 0); const max = maxScore(p); const ok = st.results.filter((r) => r.ok).length;
  const cell = (r) => (!r.ok ? '⬛' : r.guesses === 1 ? '🟩' : r.guesses <= 3 ? '🟨' : '🟧');
  return { win: ok >= 3, points: clamp(Math.round((100 * score) / max), 0, 100), score, max,
    tier: ok === p.rounds.length && score >= max * 0.8 ? 'Instant Recognition' : ok >= 4 ? 'Ring Rat' : ok >= 3 ? 'Casual Fan' : 'Who?',
    summary: `${ok}/${p.rounds.length} named · ${score} pts`, grid: [st.results.map(cell).join('')] };
}


const SILHOUETTE = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="30" r="17"/><path d="M12 100c0-30 17-44 38-44s38 14 38 44z"/></svg>';
// Black silhouette (the PNG's own outline turned solid black) with colour spotlights on the body parts earned so far.
function picture(r, reveal, lit) {
  const src = imageFor(r.answer); const box = h('div', { class: `wt-pic${reveal ? ' full' : ''}` });
  if (!src) { box.innerHTML = SILHOUETTE; box.classList.add('fallback'); return box; }
  const base = h('img', { src, alt: '', class: reveal ? 'wt-full' : 'wt-sil', referrerpolicy: 'no-referrer' });
  base.addEventListener('error', () => { if (!base.dataset.retry && !/^(https?:|img\/)/.test(src)) { base.dataset.retry = '1'; base.src = `img/${src}`; return; } box.replaceChildren(); box.innerHTML = SILHOUETTE; box.classList.add('fallback'); });
  box.append(base);
  if (!reveal && src) for (const k of partOrder(r.answer).slice(0, Math.min(lit, 5))) { const q = PARTS[k]; const psrc = base.dataset.retry ? `img/${src}` : src;
    box.append(h('img', { src: psrc, alt: '', class: 'wt-part', referrerpolicy: 'no-referrer', style: `--cx:${q.cx}%;--cy:${q.cy}%;--rx:${q.rx}%;--ry:${q.ry}%` })); }
  return box;
}

// ---------- UI ----------
export default {
  id: 'whothat',
  mount(el, ctx) {
    const p = ctx.puzzle; const st = createState(); let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const head = h('div', { class: 'scoreboard compact' });
    const stage = h('div', { class: 'wt' });
    el.replaceChildren(h('p', { class: 'muted small' }, 'Name the wrestler from the black silhouette. Every wrong guess lights up one more body part (body first, face last), but the points shrink: 20, 16, 12, 8, 5, 3. You get 6 guesses. A hint appears after guess 3.'), head, stage, msg);

    function drawHead() {
      const pts = st.results.reduce((s, r) => s + r.pts, 0);
      head.replaceChildren(h('div', { class: 'stat gold' }, h('span', null, 'WRESTLER'), h('strong', null, `${Math.min(st.i + 1, p.rounds.length)} of ${p.rounds.length}`)), h('div', { class: 'stat' }, h('span', null, 'POINTS'), h('strong', null, String(pts))));
    }
    function render() {
      drawHead();
      if (st.over) return finish();
      const r = current(p, st); const reveal = st.phase === 'reveal';
      const pic = picture(r, reveal, level(st));
      const dots = h('div', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: MAX_GUESSES }, (_, k) => h('i', { class: k < st.wrong.length ? 'bad' : '' })));
      const kids = [pic, dots];
      if (!reveal) {
        const input = h('input', { type: 'text', class: 'wt-in', placeholder: 'Who is it?', autocomplete: 'off', autocapitalize: 'words', 'aria-label': 'Wrestler name' });
        const go = () => { const r1 = submit(p, st, input.value); if (r1.type === 'invalid') return; msg.textContent = r1.type === 'wrong' ? `❌ Not them. ${r1.left} guess${r1.left === 1 ? '' : 'es'} left.` : ''; render(r1); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        kids.push(h('div', { class: 'wt-row' }, input, h('button', { type: 'button', class: 'btn primary', onClick: go }, 'Guess')));
        if (st.wrong.length) kids.push(h('p', { class: 'muted small' }, `Wrong so far: ${st.wrong.join(' · ')}`));
        if (showHint(st)) kids.push(h('p', { class: 'gold' }, `Hint: ${r.brand || 'on TV right now'}`));
        setTimeout(() => input.focus(), 0);
      } else {
        const last = st.results[st.results.length - 1];
        kids.push(h('h3', { class: 'wt-name' }, r.answer), h('p', { class: last.ok ? 'gold' : 'muted' }, last.ok ? `✅ Got it in ${last.guesses} · +${last.pts}` : '❌ Out of guesses.'),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: () => { next(p, st); msg.textContent = ''; render(); } }, st.i + 1 >= p.rounds.length ? 'See results' : 'Next wrestler')));
        if (last.ok && last.guesses === 1) pyro(stage, 24);
      }
      stage.replaceChildren(...kids);
    }
    function finish() {
      if (reported) return; reported = true; const o = buildOutcome(p, st);
      stage.replaceChildren(h('h3', { class: 'wt-name' }, o.tier), h('p', { class: 'gold' }, o.summary));
      msg.textContent = `${o.summary} · ${o.tier}`; ctx.complete(o);
    }
    render();
  },
};
