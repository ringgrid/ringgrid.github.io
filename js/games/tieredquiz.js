// Deep Cuts — 7 questions, 25 seconds each, free-text answers. The rarer the answer you name, the more it scores:
// none/wrong 0 · Jobber 10 · Opener 30 · Midcard 60 · Main Event 85 · Hall of Fame 100 (700 max).
import { machoSay } from '../core/macho.js';
import { h } from '../core/dom.js';
import { portrait } from '../core/portrait.js';
import { findEntry } from '../core/match.js';

export const TIER_POINTS = { Jobber: 10, Opener: 30, Midcard: 60, 'Main Event': 85, 'Hall of Fame': 100 };
export const TIER_BY_POINTS = { 0: 'Missed', 10: 'Jobber', 30: 'Opener', 60: 'Midcard', 85: 'Main Event', 100: 'Hall of Fame' };
export const tierPoints = (t) => (typeof t === 'number' ? t : TIER_POINTS[t] ?? 0);
export const DEFAULT_SECONDS = 25;

// ---------- pure logic (unit-tested) ----------
export const createState = () => ({ k: 0, results: [], over: false });
export const total = (p) => p.questions.length;
export const maxScore = (p) => total(p) * 100;
export const timeLimit = (p) => p.timeLimit || DEFAULT_SECONDS;

// Match typed text to this question's answer table (aliases, accents, 1-typo). Unknown names score 0.
export function scoreText(q, text) {
  const i = findEntry(q.answers, text, (a) => [a.name, ...(a.aliases || [])]);
  if (i < 0) return { points: 0, tier: 'Missed', name: null };
  const points = tierPoints(q.answers[i].tier);
  return { points, tier: TIER_BY_POINTS[points] || 'Missed', name: q.answers[i].name };
}
export const rarest = (q) => q.answers.filter((a) => tierPoints(a.tier) === Math.max(...q.answers.map((x) => tierPoints(x.tier)))).map((a) => a.name);

export function answer(p, st, text) {
  if (st.over) return { type: 'over' };
  const q = p.questions[st.k];
  const r = scoreText(q, text);
  const res = { ...r, said: String(text || '').trim(), timedOut: !String(text || '').trim() };
  st.results.push(res); st.k++;
  if (st.k >= total(p)) st.over = true;
  return { type: 'scored', ...res };
}
export const timeout = (p, st) => answer(p, st, '');
export const score = (st) => st.results.reduce((s, r) => s + r.points, 0);

// How hard the move drives down the impact meter (percent of the track). 0 only shakes at the top.
export const impactDepth = (pts) => ({ 0: 0, 10: 22, 30: 42, 60: 64, 85: 84, 100: 100 })[pts] ?? 0;

export function buildOutcome(p, st) {
  const sc = score(st); const max = maxScore(p);
  const sq = (r) => (r.points >= 100 ? '🟪' : r.points >= 85 ? '🟦' : r.points >= 60 ? '🟩' : r.points >= 30 ? '🟨' : r.points >= 10 ? '🟧' : '⬛');
  const points = Math.round((sc / max) * 100);
  return { win: points >= 45, points, score: sc, max,
    tier: points >= 85 ? 'Hall of Fame' : points >= 60 ? 'Main Event' : points >= 40 ? 'Midcard' : points >= 20 ? 'Opener' : 'Jobber',
    summary: `${sc}/${max} pts`, grid: [st.results.map(sq).join('')] };
}

// ---------- UI ----------
export default {
  id: 'tieredquiz',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    const secs = timeLimit(p);
    let reported = false; let left = secs; let timer = null; let locked = false;
    const head = h('div', { class: 'scoreboard compact' });
    const bar = h('div', { class: 'dc-timer', role: 'timer', 'aria-label': 'Time left' }, h('i'));
    const qBox = h('div', { class: 'dc-q' });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type your answer', 'aria-label': 'Your answer' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Lock in'));
    const ring = h('div', { class: 'dc-ring', 'aria-hidden': 'true' });
    ring.innerHTML = `<i class="rope r1"></i><i class="rope r2"></i><i class="rope r3"></i><div class="dc-w l"><svg viewBox="0 0 64 110" aria-hidden="true"><g class="bob"><circle cx="30" cy="14" r="11" fill="#e8b98a"/><rect x="14" y="27" width="32" height="38" rx="9" fill="#f43f5e"/><rect x="16" y="64" width="13" height="38" rx="5" fill="#e8b98a"/><rect x="31" y="64" width="13" height="38" rx="5" fill="#e8b98a"/><rect x="14" y="62" width="32" height="14" rx="4" fill="#111"/><path class="arm" d="M42 34 L62 28" stroke="#e8b98a" stroke-width="9" stroke-linecap="round" fill="none"/><path class="arm" d="M42 44 L62 38" stroke="#e8b98a" stroke-width="9" stroke-linecap="round" fill="none"/></g></svg></div><div class="dc-w r"><svg viewBox="0 0 64 110" aria-hidden="true"><g class="bob"><circle cx="30" cy="14" r="11" fill="#e8b98a"/><rect x="14" y="27" width="32" height="38" rx="9" fill="#38bdf8"/><rect x="16" y="64" width="13" height="38" rx="5" fill="#e8b98a"/><rect x="31" y="64" width="13" height="38" rx="5" fill="#e8b98a"/><rect x="14" y="62" width="32" height="14" rx="4" fill="#111"/><path class="arm" d="M42 34 L62 28" stroke="#e8b98a" stroke-width="9" stroke-linecap="round" fill="none"/><path class="arm" d="M42 44 L62 38" stroke="#e8b98a" stroke-width="9" stroke-linecap="round" fill="none"/></g></svg></div><i class="dc-spark"></i>`;
    const boom = h('div', { class: 'dc-boom' });
    ring.append(boom);
    const gauge = h('div', { class: 'dc-gauge', 'aria-hidden': 'true' }, h('div', { class: 'dc-fill' }), ...['100', '85', '60', '30', '10'].map((n) => h('span', null, n)));
    const mat = h('div', { class: 'dc-mat' }, ring, gauge);
    let stage3d = null; // upgraded to a real 3D ring when WebGL is available (the CSS ring is the fallback)
    import('../core/stage3d.js').then((m) => m.createGrappleStage(ring)).then((st) => { if (st) { stage3d = st; ring.classList.add('three'); } }).catch(() => {});
    let t1 = null; let bonusCalls = 0;
    const fb = h('div', { class: 'dc-fb', role: 'status', 'aria-live': 'polite' });
    const nextBtn = h('button', { class: 'btn primary', type: 'button' }, 'Next ➜');

    function paint() {
      head.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'QUESTION'), h('strong', null, `${Math.min(locked ? st.k : st.k + 1, total(p))}/${total(p)}`)),
        h('div', { class: 'stat' }, h('span', null, 'SCORE'), h('strong', null, String(score(st)))),
        h('div', { class: 'stat' }, h('span', null, 'TIME'), h('strong', null, `${Math.ceil(left)}s`)));
      bar.firstChild.style.width = `${(left / secs) * 100}%`;
      bar.classList.toggle('low', left <= 8);
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function ask() {
      stop(); locked = false; left = secs; fb.replaceChildren(); nextBtn.hidden = true; form.hidden = false;
      clearTimeout(t1); if (stage3d) stage3d.reset(); ring.className = `dc-ring${stage3d ? ' three' : ''}`; boom.textContent = ''; mat.style.setProperty('--depth', '0'); input.value = '';
      qBox.replaceChildren(h('span', { class: 'dc-n' }, `${st.k + 1}/${total(p)}`), h('strong', null, p.questions[st.k].prompt),
        h('small', null, 'Name the rarest answer you can. Deeper pulls score more.'));
      paint(); input.focus();
      const t0 = Date.now();
      timer = setInterval(() => { left = Math.max(0, secs - (Date.now() - t0) / 1000); paint(); if (left <= 0) lock(''); }, 100);
    }

    function lock(text) {
      if (locked) return; locked = true; stop();
      const q = p.questions[st.k];
      const r = answer(p, st, text);
      form.hidden = true; paint();
      const depth = impactDepth(r.points);
      ring.className = `dc-ring${stage3d ? ' three' : ''}`; void ring.offsetWidth; ring.classList.add('go', `p${r.points}`); if (stage3d) stage3d.play();
      boom.textContent = r.points ? `+${r.points}` : '0';
      // wrestlers walk in (~2s), lock arms, then the points fly out at you and grow
      t1 = setTimeout(() => {
        ring.classList.add('lock'); mat.style.setProperty('--depth', String(depth));
        // rare bonus: a very deep pull gets a Macho Man callout (max twice a run)
        if (r.points >= 85 && bonusCalls < 2 && (r.points >= 100 || Math.random() < 0.6)) { bonusCalls++; setTimeout(() => { if (mat.isConnected) machoSay('deep'); }, 1500); }
      }, 1900);
      const said = r.timedOut ? 'Time ran out' : r.points ? `${r.name}` : `“${r.said}” wasn’t on the board`;
      fb.replaceChildren(h('p', { class: `dc-score s${r.points}` }, `${r.tier}${r.points ? ` · +${r.points}` : ' · +0'}`), h('div', { class: 'dc-ans' }, r.points ? portrait({ name: r.name }, 'mini') : null, h('p', null, said)),
        r.points < 100 ? h('div', { class: 'dc-deep' }, h('small', { class: 'muted' }, 'Deepest cuts'), ...rarest(q).map((n) => h('span', { class: 'dc-chip' }, portrait({ name: n }, 'mini'), n))) : null);
      nextBtn.hidden = false; nextBtn.textContent = st.over ? 'See result' : 'Next ➜'; nextBtn.focus();
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); lock(input.value); });
    nextBtn.addEventListener('click', () => {
      if (st.over) { finish(); return; }
      ask();
    });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      fb.replaceChildren(h('p', { class: 'prompt' }, `${o.summary} · ${o.tier}`));
      nextBtn.hidden = true; ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt dup' }, p.title),
      h('p', { class: 'muted small' }, `7 questions, ${secs} seconds each. Type any answer. Jobber 10 · Opener 30 · Midcard 60 · Main Event 85 · Hall of Fame 100. No answer scores 0.`),
      head, bar, qBox, h('div', { class: 'dc-stage' }, mat, h('div', null, form, fb, nextBtn)));
    ask();
  },
};
