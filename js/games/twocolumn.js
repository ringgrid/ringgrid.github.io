// Guess the Category (two_column_sort) — head-to-head "Guess Who" with secret categories.
// Each side has a secret category. On your turn you call a wrestler: if he fits the RIVAL's category his card drops into
// the rival column. After goalCount matches you unlock a guess at their category. First correct guess wins.
import { h } from '../core/dom.js';
import { seededShuffle, mulberry32, hashString } from '../core/daily.js';
import { clamp } from '../core/rating.js';

export const DEFAULT_CATS = ['Won Money in the Bank', 'Main-evented WrestleMania', 'Held the Intercontinental Title', 'Held a Tag Team Title',
  'Won the Royal Rumble', 'Held the WWE Championship', 'Debuted before 2000', 'Is a Hall of Famer'];
const KEY = { A: 'playerASecretCategory', B: 'playerBSecretCategory' };
const R = (p, k) => mulberry32(hashString(`${p.id}:${k}`))();
const other = (who) => (who === 'you' ? 'rival' : 'you');
// You own column A. A call by "you" tests the rival (side B); a call by "rival" tests you (side A).
const targetSide = (who) => (who === 'you' ? 'B' : 'A');

// ---------- pure logic (unit-tested) ----------
export const fits = (p, card, side) => card.fits.includes(KEY[side]);

export function categoryOptions(p) { // what YOU choose from when guessing the rival's category
  const secret = p[KEY.B]; const own = p[KEY.A];
  const decoys = (p.decoyCategories || DEFAULT_CATS).filter((c) => c !== secret && c !== own).slice(0, 4);
  return seededShuffle([secret, ...decoys], `${p.id}:opts`);
}

export function createState(p) {
  return { remaining: seededShuffle(p.pool.map((_, i) => i), `${p.id}:pool`), columns: { A: [], B: [] }, misses: { A: [], B: [] },
    turn: 'you', turns: { you: 0, rival: 0 }, wrong: { you: 0, rival: 0 }, skip: { you: 0, rival: 0 }, over: false, winner: null, log: [] };
}
export const canGuess = (p, st, who) => st.columns[targetSide(who)].length >= p.goalCount;

function endTurn(st, who) {
  let nxt = other(who);
  if (st.skip[nxt] > 0) { st.skip[nxt]--; nxt = who; }
  st.turn = nxt;
}
function checkExhausted(p, st) {
  if (!st.over && st.remaining.length === 0) {
    st.over = true;
    st.winner = null; // nobody guessed in time
  }
}

export function call(p, st, who, idx) {
  if (st.over || st.turn !== who || !st.remaining.includes(idx)) return { type: 'invalid' };
  const side = targetSide(who);
  const hit = fits(p, p.pool[idx], side);
  (hit ? st.columns[side] : st.misses[side]).push(idx);
  st.remaining = st.remaining.filter((i) => i !== idx);
  st.turns[who]++;
  const ev = { type: 'call', who, idx, hit };
  st.log.push(ev);
  endTurn(st, who);
  checkExhausted(p, st);
  return ev;
}

export function guess(p, st, who, category) {
  if (st.over || st.turn !== who || !canGuess(p, st, who)) return { type: 'invalid' };
  const secret = p[KEY[targetSide(who)]];
  const ok = category === secret;
  const ev = { type: 'guess', who, ok, category };
  st.log.push(ev);
  if (ok) { st.over = true; st.winner = who; return ev; }
  st.wrong[who]++; st.skip[who] = 1; // a wrong guess costs your next call
  endTurn(st, who);
  checkExhausted(p, st);
  return ev;
}

// Rival AI: guesses once unlocked (more matches = more confident), otherwise calls a random remaining card.
export function aiMove(p, st) {
  if (st.over || st.turn !== 'rival') return { type: 'invalid' };
  const extra = st.columns.A.length - p.goalCount;
  if (canGuess(p, st, 'rival') && R(p, `g${st.log.length}`) < clamp(0.5 + 0.15 * extra, 0.5, 0.95)) {
    const secret = p[KEY.A];
    const wrong = DEFAULT_CATS.find((c) => c !== secret && c !== p[KEY.B]) || 'Unknown';
    return guess(p, st, 'rival', R(p, `c${st.log.length}`) < 0.85 ? secret : wrong);
  }
  if (!st.remaining.length) { st.over = true; return { type: 'invalid' }; }
  return call(p, st, 'rival', st.remaining[Math.floor(R(p, `a${st.log.length}`) * st.remaining.length)]);
}

const gridFor = (st, who) => st.log.filter((e) => e.who === who).map((e) => (e.type === 'call' ? (e.hit ? '🟩' : '⬜') : (e.ok ? '🎯' : '❌'))).join('');

export function buildOutcome(p, st) {
  const win = st.winner === 'you';
  const points = win ? clamp(100 - 8 * Math.max(0, st.turns.you - p.goalCount) - 10 * st.wrong.you, 60, 100)
    : st.winner === 'rival' ? Math.min(40, 10 * st.columns.B.length) : 30;
  return {
    win, points, score: st.columns.B.length, max: p.pool.length,
    tier: win ? 'Category Killer' : st.winner === 'rival' ? 'Outguessed' : 'Stalemate',
    summary: `${win ? 'Guessed it' : st.winner ? 'Rival guessed first' : 'No winner'} · ${st.turns.you} calls`,
    grid: [`YOU ${gridFor(st, 'you')}`, `RIV ${gridFor(st, 'rival')}`],
  };
}

// ---------- UI ----------
const initials = (n) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export default {
  id: 'twocolumn',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState(p);
    const opts = categoryOptions(p);
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const score = h('div', { class: 'scoreboard compact' });
    const cols = h('div', { class: 'au-board' });
    const poolEl = h('div', { class: 'gc-pool' });
    const guessBox = h('div', { class: 'gc-guess' });

    const face = (i) => h('li', { class: 'gc-card' }, h('span', { class: 'face', 'aria-hidden': 'true' }, initials(p.pool[i].name)), p.pool[i].name);

    function render() {
      const mine = st.turn === 'you' && !st.over;
      score.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'YOUR SECRET'), h('strong', { class: 'small-strong' }, p[KEY.A])),
        h('div', { class: 'stat' }, h('span', null, st.over ? 'GAME OVER' : mine ? 'YOUR TURN' : 'RIVAL TURN'), h('strong', null, `${st.turns.you}/${st.turns.rival}`)));
      cols.replaceChildren(
        h('div', { class: 'au-col' }, h('h4', null, `${p.playerALabel || 'Your'} column · ${st.columns.A.length}/${p.goalCount}`), h('ul', { class: 'gc-list' }, st.columns.A.map(face))),
        h('div', { class: 'au-col' }, h('h4', null, `${p.playerBLabel || 'Rival'} column · ${st.columns.B.length}/${p.goalCount}`), h('ul', { class: 'gc-list' }, st.columns.B.map(face)),
          st.misses.B.length ? h('p', { class: 'muted small' }, `Not them: ${st.misses.B.map((i) => p.pool[i].name).join(', ')}`) : null));
      poolEl.replaceChildren(...st.remaining.map((i) => {
        const b = h('button', { type: 'button', class: 'pick', disabled: !mine }, p.pool[i].name);
        b.addEventListener('click', () => { const ev = call(p, st, 'you', i); msg.textContent = `${p.pool[i].name} ${ev.hit ? 'FITS their category 🟩' : 'does not fit ⬜'}.`; render(); afterMove(); });
        return b;
      }));
      const unlocked = canGuess(p, st, 'you');
      const sel = h('select', { class: 'select', 'aria-label': 'Guess their category', disabled: !(mine && unlocked) }, opts.map((c) => h('option', { value: c }, c)));
      const gb = h('button', { class: 'btn primary', type: 'button', disabled: !(mine && unlocked) }, '🎯 Lock guess');
      gb.addEventListener('click', () => {
        const ev = guess(p, st, 'you', sel.value);
        msg.textContent = ev.ok ? '🎯 Correct!' : '❌ Wrong — you lose your next call.';
        render(); afterMove();
      });
      guessBox.replaceChildren(h('p', { class: 'muted small' }, unlocked ? 'Guess unlocked — what is the rival’s secret category?' : `Guess unlocks after ${p.goalCount} matches in the rival column.`), sel, gb);
      if (st.over) finish();
    }

    function afterMove() {
      if (st.over || st.turn !== 'rival') return;
      setTimeout(() => {
        const ev = aiMove(p, st);
        if (ev.type === 'call') msg.textContent = `Rival called ${p.pool[ev.idx].name}${ev.hit ? ' — fits YOUR category!' : ' — no match.'}`;
        else if (ev.type === 'guess') msg.textContent = ev.ok ? '😬 Rival guessed your category.' : '😅 Rival guessed wrong and loses a turn.';
        render(); afterMove();
      }, 800);
    }

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      msg.textContent = `${o.summary} · Their category: ${p[KEY.B]}`;
      ctx.complete(o);
    }

    el.replaceChildren(
      h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, 'You and the rival each hold a secret category. Call wrestlers to see who fits THEIR category, then guess it before they guess yours.'),
      score, cols, h('h4', null, 'Call a wrestler'), poolEl, guessBox, msg);
    render();
    afterMove();
  },
};
