// Top 5 Countdown — custom revealOrder (#1 last), optional clip per slot, 2 attempts per slot.
import { h } from '../core/dom.js';
import { nameMatches, norm } from '../core/match.js';
import { clamp } from '../core/rating.js';

export const ATTEMPTS = 2;
export const SLOT_PTS = [20, 10]; // 1st-try / 2nd-try points; #1 counts double

// ---------- pure logic (unit-tested) ----------
export function validateOrder(p) {
  const n = p.entries.length; const o = p.revealOrder || [];
  return o.length === n && new Set(o).size === n && o.every((r) => p.entries.some((e) => e.rank === r)) && o[n - 1] === 1;
}
export const entryFor = (p, rank) => p.entries.find((e) => e.rank === rank);
export const weight = (rank) => (rank === 1 ? 2 : 1);
export const maxScore = (p) => p.revealOrder.reduce((s, r) => s + SLOT_PTS[0] * weight(r), 0);
export const createState = () => ({ k: 0, tries: 0, results: [], over: false, revealed: false });
export const currentEntry = (p, st) => (st.over ? null : entryFor(p, p.revealOrder[st.k]));

function closeSlot(st, e, tries, pts) {
  st.results.push({ rank: e.rank, tries, pts, correct: pts > 0 });
  st.revealed = true;
}

export function submit(p, st, text) {
  if (st.over || st.revealed) return { type: 'wait' };
  if (!norm(text)) return { type: 'empty' };
  const e = currentEntry(p, st);
  if (p.decoys && !nameMatches([...p.entries.flatMap((x) => [x.answer, ...(x.aliases || [])]), ...p.decoys], text)) return { type: 'unknown' };
  st.tries++;
  if (nameMatches([e.answer, ...(e.aliases || [])], text)) {
    const pts = SLOT_PTS[st.tries - 1] * weight(e.rank);
    closeSlot(st, e, st.tries, pts);
    return { type: 'correct', rank: e.rank, pts, tries: st.tries };
  }
  if (st.tries >= ATTEMPTS) { closeSlot(st, e, st.tries, 0); return { type: 'miss', rank: e.rank }; }
  return { type: 'wrong', left: ATTEMPTS - st.tries };
}

export function next(p, st) {
  if (!st.revealed || st.over) return false;
  st.k++; st.tries = 0; st.revealed = false;
  if (st.k >= p.revealOrder.length) st.over = true;
  return true;
}

export function buildOutcome(p, st) {
  const score = st.results.reduce((s, r) => s + r.pts, 0);
  const max = maxScore(p);
  const points = clamp(Math.round((score / max) * 100), 0, 100);
  const hits = st.results.filter((r) => r.correct).length;
  return {
    win: hits >= Math.ceil(p.entries.length * 0.6), points, score, max,
    tier: points >= 90 ? 'Champion' : points >= 70 ? 'Main Event' : points >= 40 ? 'Midcard' : 'Opener',
    summary: `${hits}/${p.entries.length} named · ${score}/${max}`,
    grid: [st.results.map((r) => (!r.correct ? '🟥' : r.tries === 1 ? '🟩' : '🟨')).join(''), p.revealOrder.map((r) => `#${r}`).join(' ')],
  };
}

// Clip helper: YouTube link -> privacy embed, mp4/webm -> <video>, anything else -> plain link.
export function embedFor(url) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i);
  if (yt) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  if (/\.(mp4|webm)(\?|$)/i.test(url)) return { kind: 'video', src: url };
  return { kind: 'link', src: url };
}

// ---------- UI ----------
export default {
  id: 'top5',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState();
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const board = h('ol', { class: 't5-board' });
    const stage = h('div', { class: 't5-stage' });
    const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Type a name…', 'aria-label': 'Your guess', enterkeyhint: 'go', list: p.decoys ? `pool-${p.id}` : null });
    const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Guess'));
    const dl = p.decoys ? h('datalist', { id: `pool-${p.id}` }, [...p.entries.map((e) => e.answer), ...p.decoys].sort().map((v) => h('option', { value: v }))) : null;

    function clip(e) {
      const em = embedFor(e.videoUrl);
      if (!em) return null;
      if (em.kind === 'youtube') return h('iframe', { class: 'clip', src: em.src, title: 'Clip', allow: 'encrypted-media', loading: 'lazy', referrerpolicy: 'no-referrer' });
      if (em.kind === 'video') return h('video', { class: 'clip', src: em.src, controls: true, preload: 'metadata' });
      return h('a', { href: em.src, target: '_blank', rel: 'noopener noreferrer' }, '▶ Open clip');
    }

    function render() {
      const done = new Map(st.results.map((r) => [r.rank, r]));
      const cur = currentEntry(p, st);
      board.replaceChildren(...[...p.entries].sort((a, b) => a.rank - b.rank).map((e) => {
        const r = done.get(e.rank);
        const isCur = cur && cur.rank === e.rank;
        return h('li', { class: `t5-row${r ? (r.correct ? ' solved' : ' failed') : isCur ? ' current' : ' locked'}` },
          h('span', { class: 'rank' }, `#${e.rank}`),
          r ? [h('strong', null, e.answer), h('span', { class: 'stat-txt' }, e.stat || ''), r.correct ? h('span', { class: 'pts' }, `+${r.pts}`) : null]
            : h('span', { class: 'muted' }, isCur ? 'On the clock' : '???'));
      }));
      if (st.over) {
        stage.replaceChildren(); form.hidden = true; finish(); return;
      }
      const e = cur;
      const last = st.results[st.results.length - 1];
      const parts = [h('h3', { class: 'slot-title' }, `Slot #${e.rank}`, h('small', null, ` · ${st.k + 1} of ${p.revealOrder.length}${e.rank === 1 ? ' · double points' : ''}`)), clip(e), h('p', { class: 'prompt' }, e.clue)];
      if (st.tries >= 1 && !st.revealed && e.hint) parts.push(h('p', { class: 'hint' }, `Extra clue: ${e.hint}`));
      if (st.revealed) {
        parts.push(h('p', { class: 'prompt' }, last.correct ? `✅ ${e.answer}${e.stat ? ` — ${e.stat}` : ''}` : `❌ It was ${e.answer}${e.stat ? ` — ${e.stat}` : ''}`));
        const nextBtn = h('button', { class: 'btn primary big', type: 'button' }, st.k + 1 >= p.revealOrder.length ? 'Finish' : `Next → #${p.revealOrder[st.k + 1] === 1 ? '1 (last!)' : p.revealOrder[st.k + 1]}`);
        nextBtn.addEventListener('click', () => { next(p, st); msg.textContent = ''; input.value = ''; render(); });
        parts.push(nextBtn);
      }
      stage.replaceChildren(...parts.filter(Boolean));
      form.hidden = st.revealed;
      if (!st.revealed) input.focus({ preventScroll: true });
    }

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const r = submit(p, st, input.value);
      msg.textContent = { empty: 'Type a name first.', unknown: 'Pick a name from the suggestion list.', wrong: `❌ Not quite — ${r.left} attempt left. Extra clue unlocked.`,
        correct: `✅ Correct! +${r.pts}`, miss: '💀 Out of attempts.' }[r.type] || '';
      if (r.type === 'correct' || r.type === 'miss') input.value = '';
      render();
    });

    function finish() {
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · ${o.tier}`;
      if (!reported) { reported = true; ctx.complete(o); }
    }

    el.replaceChildren(
      h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Reveal order: ${p.revealOrder.map((r) => `#${r}`).join(' → ')}. ${ATTEMPTS} attempts per slot: 20 pts first try, 10 second, #1 is worth double.`),
      board, stage, form, dl, msg);
    render();
  },
};
