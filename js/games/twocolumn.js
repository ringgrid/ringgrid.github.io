// Guess the Wrestler — stacked clues, broadest first. Each round adds a sharper clue. You and the AI guess; fewer hints = more points.
// You always guess first in a round, so a tie on the same round goes to you.
import { h } from '../core/dom.js';
import { norm, findEntry } from '../core/match.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const maxRounds = (p) => p.clues.length;
export const pointsForRound = (r) => Math.max(10, 100 - (r - 1) * 15); // R1 100, R2 85, R3 70, R4 55, R5 40, R6 25, R7 10
export const aiSolveRound = (p) => Math.min(p.aiSolveRound || 5, maxRounds(p));
export const createState = () => ({ round: 1, over: false, winner: null, wrongs: [], aiLog: [], pts: 0 });
export const visibleClues = (p, st) => p.clues.slice(0, st.round);

export const isRight = (p, text) => findEntry([{ answer: p.answer, aliases: p.aliases }], text) === 0;

// What the AI says in round r: wild broad guesses early, smarter ones near round 4-5, correct at aiSolveRound.
export function aiGuess(p, r) {
  if (r >= aiSolveRound(p)) return { name: p.answer, correct: true };
  const list = p.aiGuesses || [];
  return { name: list[Math.min(r - 1, list.length - 1)] || 'Hulk Hogan', correct: false };
}

function endRound(p, st) { // the AI's turn after the player acted without a correct guess
  const g = aiGuess(p, st.round);
  st.aiLog.push({ round: st.round, ...g });
  if (g.correct) { st.over = true; st.winner = 'ai'; st.pts = 10; return { type: 'ai-win', ai: g }; }
  if (st.round >= maxRounds(p)) { st.over = true; st.winner = 'none'; st.pts = 0; return { type: 'out', ai: g }; }
  st.round++;
  return { type: 'next', ai: g };
}

export function submit(p, st, text) {
  if (st.over) return { type: 'over' };
  const t = norm(text || '');
  if (!t) return { type: 'empty' };
  if (isRight(p, text)) { st.over = true; st.winner = 'you'; st.pts = pointsForRound(st.round); return { type: 'correct', round: st.round, pts: st.pts }; }
  if (st.wrongs.includes(t)) return { type: 'dupe' };
  st.wrongs.push(t);
  const er = endRound(p, st);
  return { ai: er.ai, end: er.type, type: 'wrong' };
}

export function skip(p, st) { // take the next hint without guessing
  if (st.over) return { type: 'over' };
  return endRound(p, st);
}

export function buildOutcome(p, st) {
  const win = st.winner === 'you';
  const used = Math.min(st.round, maxRounds(p));
  return { win, points: st.pts, score: st.pts, max: 100,
    tier: win ? (used <= 2 ? 'Mind Reader' : used <= 4 ? 'Sharp Eye' : 'Late Bloomer') : st.winner === 'ai' ? 'Outsmarted' : 'Stumped',
    summary: win ? `Guessed in ${used} hint${used === 1 ? '' : 's'} (AI needed ${aiSolveRound(p)})` : st.winner === 'ai' ? `AI got it in ${st.round} hint${st.round === 1 ? '' : 's'}` : 'Nobody got it',
    grid: [`${Array.from({ length: maxRounds(p) }, (_, i) => (i < used ? (win && i === used - 1 ? '🟩' : '🟨') : '⬛')).join('')} ${win ? '🏆' : st.winner === 'ai' ? '🤖' : '❌'}`] };
}

// ---------- UI ----------
export default {
  id: 'twocolumn',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    let reported = false;
    const clues = h('ol', { class: 'gw-clues' });
    const face = h('div', { class: 'gw-face' });
    const aiBox = h('div', { class: 'gw-ai' });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type a wrestler', 'aria-label': 'Your guess' });
    const guessBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Guess');
    const hintBtn = h('button', { class: 'btn ghost', type: 'button' }, 'Next hint ➜');
    const form = h('form', { class: 'guess-form' }, input, guessBtn, hintBtn);
    const meter = h('div', { class: 'scoreboard compact' });

    function render(newClue = true) {
      clues.replaceChildren(...visibleClues(p, st).map((c, i) => h('li', { class: i === st.round - 1 && newClue && !st.over ? 'new' : '' }, h('b', null, `${i + 1}.`), h('span', null, c))));
      meter.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'HINT'), h('strong', null, `${Math.min(st.round, maxRounds(p))}/${maxRounds(p)}`)),
        h('div', { class: 'stat' }, h('span', null, 'WORTH'), h('strong', null, String(pointsForRound(st.round)))),
        h('div', { class: 'stat' }, h('span', null, 'AI GUESSES'), h('strong', null, String(st.aiLog.length))));
      aiBox.replaceChildren(h('h4', null, '🤖 AI BOOKER'), ...st.aiLog.map((g) => h('p', { class: g.correct ? 'ok' : '' }, `Hint ${g.round}: ${g.name}${g.correct ? ' ✅' : ' ❌'}`)));
      const known = st.over && st.winner !== 'none' || st.over;
      face.replaceChildren(known ? portrait({ name: p.answer, imageUrl: p.imageUrl }, 'huge') : h('div', { class: 'portrait huge unknown', 'aria-hidden': 'true' }, h('span', { class: 'mono' }, '?')),
        h('strong', null, st.over ? p.answer : 'Who is he?'));
      if (st.over) { form.hidden = true; finish(); }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const r = submit(p, st, input.value);
      msg.textContent = { empty: 'Type a name, or take the next hint.', dupe: 'You already tried that one.', over: '',
        wrong: `❌ Not ${input.value.trim()}.`, correct: '' }[r.type] ?? '';
      if (r.type === 'wrong' && r.ai) msg.textContent += ` The AI said ${r.ai.name}.`;
      if (r.type === 'wrong' || r.type === 'correct') input.value = '';
      render(r.type !== 'dupe' && r.type !== 'empty');
      if (r.type === 'correct') pyro(face);
    });
    hintBtn.addEventListener('click', () => { const r = skip(p, st); msg.textContent = r.ai ? `The AI said ${r.ai.name}.` : ''; render(); });

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      if (st.winner === 'ai') msg.textContent = `🤖 The AI got ${p.answer} first. ${o.summary}.`;
      ctx.complete(o);
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, 'Guess the wrestler in as few hints as possible. Each wrong guess or skipped hint reveals a sharper clue. You guess first each round, so ties go to you.'),
      meter, h('div', { class: 'gw-layout' }, h('div', null, face, clues), aiBox), form, msg);
    render(false);
  },
};
