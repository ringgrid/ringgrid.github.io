// Banker's Board — Deal or No Deal for a weekly roster. Hold a card, eliminate in rounds, take or refuse the Banker's offers.
// Four stages fill 6 roster spots. Anyone already on the roster is removed from later boards (zero duplicates).
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';

const BOARD_SIZE = 12;
const genderOf = (stage) => (/^women/.test(stage.stageId) ? 'w' : 'm');

// ---------- pure logic (unit-tested) ----------
// One slot = one 12-card board = one roster spot.
export function buildSlots(p) {
  const byId = Object.fromEntries(p.stages.map((s) => [s.stageId, s]));
  const src = {};
  for (const s of p.stages) if (s.pool && !src[genderOf(s)]) src[genderOf(s)] = s;
  const slots = [];
  const add = (stage, g, source) => slots.push({ stage: stage.stageId, label: stage.label, gender: g, pool: source.pool, offers: source.bankerOffers || [], rounds: stage.eliminationRounds });
  for (const s of p.stages) {
    if (s.pool) for (let i = 0; i < s.picksRequired; i++) add(s, genderOf(s), s);
    else if (s.poolSourceStage) for (let i = 0; i < s.picksRequired; i++) add(s, genderOf(byId[s.poolSourceStage]), byId[s.poolSourceStage]);
    else if (s.mixedPool) { add(s, 'm', src.m); add(s, 'w', src.w); }
  }
  return slots;
}

// [r1, r2, r3, final]: with 12 cards this is 4, 4, 1, 1. Fewer cards shrink round 2 only.
export function planRounds(size, rounds = [4, 4, 1]) {
  const r1 = rounds[0] ?? 4; const r3 = rounds[2] ?? 1;
  const r2 = Math.max(1, size - 1 - r1 - r3 - 2);
  return [r1, r2, r3, 1];
}

export const createRun = (p) => ({ p, slots: buildSlots(p), idx: 0, roster: [], deals: [], board: null, done: false });
export const ownedIds = (run) => new Set(run.roster.map((w) => w.id));

export function startBoard(run) {
  const slot = run.slots[run.idx];
  const owned = ownedIds(run);
  const avail = slot.pool.filter((w) => !owned.has(w.id));
  const cards = seededShuffle(avail.map((w) => w.id), `${run.p.id}:${run.idx}`).slice(0, BOARD_SIZE)
    .map((id) => avail.find((w) => w.id === id));
  const offers = slot.offers.filter((w) => !owned.has(w.id));
  run.board = { slot, cards, offers, usedOffers: [], held: null, out: new Set(), rounds: planRounds(cards.length, slot.rounds), round: 0, left: 0, phase: 'hold', offer: null, result: null, dealt: false };
  return run.board;
}

export const remaining = (b) => b.cards.map((c, i) => i).filter((i) => !b.out.has(i));

export function hold(b, i) {
  if (b.phase !== 'hold' || i < 0 || i >= b.cards.length) return false;
  b.held = i; b.phase = 'elim'; b.left = b.rounds[0];
  return true;
}

// Banker: the unused offer whose points are closest to the rounded average of the cards still in play.
export function makeOffer(b) {
  const rem = remaining(b);
  const avg = Math.round(rem.reduce((s, i) => s + b.cards[i].weeklyFantasyPts, 0) / rem.length);
  let best = null;
  for (const o of b.offers) {
    if (b.usedOffers.includes(o.id)) continue;
    if (!best || Math.abs(o.weeklyFantasyPts - avg) < Math.abs(best.weeklyFantasyPts - avg)) best = o;
  }
  return best ? { wrestler: best, avg } : null;
}

export function eliminate(b, i) {
  if (b.phase !== 'elim' || i === b.held || b.out.has(i) || i < 0 || i >= b.cards.length) return null;
  b.out.add(i); b.left--;
  const revealed = b.cards[i];
  if (b.left > 0) return { type: 'out', revealed };
  b.round++;
  if (b.round >= 4) { b.phase = 'final'; return { type: 'final', revealed }; }
  const offer = makeOffer(b);
  if (!offer) { b.left = b.rounds[b.round]; return { type: 'out', revealed, noOffer: true }; }
  b.offer = offer; b.usedOffers.push(offer.wrestler.id); b.phase = 'offer';
  return { type: 'offer', revealed, offer };
}

export function deal(b) {
  if (b.phase !== 'offer') return null;
  b.result = b.offer.wrestler; b.dealt = true; b.phase = 'done';
  return b.result;
}
export function noDeal(b) {
  if (b.phase !== 'offer') return false;
  b.offer = null; b.phase = 'elim'; b.left = b.rounds[b.round];
  return true;
}
export function finalChoice(b, swap) {
  if (b.phase !== 'final') return null;
  const other = remaining(b).find((i) => i !== b.held);
  b.result = b.cards[swap ? other : b.held]; b.dealt = false; b.phase = 'done';
  return b.result;
}

// Put the board's result on the roster and move on. Returns true when all slots are filled.
export function lockIn(run) {
  const b = run.board;
  run.roster.push({ ...b.result, slot: b.slot.label, gender: b.slot.gender });
  run.deals.push(b.dealt);
  run.idx++; run.board = null;
  run.done = run.idx >= run.slots.length;
  return run.done;
}

export function maxScore(p) {
  const byGender = { m: [], w: [] };
  const seen = new Set();
  for (const s of p.stages) if (s.pool) {
    for (const w of [...s.pool, ...(s.bankerOffers || [])]) if (!seen.has(w.id)) { seen.add(w.id); byGender[genderOf(s)].push(w.weeklyFantasyPts); }
  }
  const slots = buildSlots(p);
  const need = { m: slots.filter((s) => s.gender === 'm').length, w: slots.filter((s) => s.gender === 'w').length };
  const top = (arr, n) => arr.sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0);
  return top(byGender.m, need.m) + top(byGender.w, need.w);
}

export function buildOutcome(p, run) {
  const score = run.roster.reduce((s, w) => s + w.weeklyFantasyPts, 0);
  const max = maxScore(p);
  const points = clamp(Math.round((100 * score) / max), 0, 100);
  const em = (pts) => (pts >= 20 ? '🟩' : pts >= 12 ? '🟨' : pts >= 6 ? '🟧' : '🟥');
  return { win: points >= 65, points, score, max,
    tier: points >= 80 ? 'Dream Roster' : points >= 65 ? 'Strong Roster' : points >= 45 ? 'Solid Roster' : 'Bargain Bin',
    summary: `${score} fantasy pts`,
    grid: [run.roster.map((w, i) => (run.deals[i] ? '🏦' : '🃏') + em(w.weeklyFantasyPts)).join(' ')] };
}

// ---------- UI ----------
export default {
  id: 'banker',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const run = createRun(p);
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const head = h('div', { class: 'scoreboard compact' });
    const area = h('div', { class: 'bb' });
    const rosterEl = h('div', { class: 'bb-roster' });
    el.replaceChildren(h('p', { class: 'muted small' }, 'Build 6 wrestlers. Card points stay hidden until a card is eliminated.'), head, area, msg, rosterEl);

    function drawRoster() {
      rosterEl.replaceChildren(h('h4', null, 'YOUR ROSTER'), h('ul', { class: 'bb-list' },
        run.slots.map((s, i) => {
          const w = run.roster[i];
          return h('li', { class: w ? 'on' : '' }, h('span', null, s.label.replace(/^Stage \d: /, '').replace(/ \(.*\)/, '')),
            h('strong', null, w ? `${w.name} · ${w.weeklyFantasyPts}` : '—'));
        })));
    }
    function drawHead() {
      const total = run.roster.reduce((s, w) => s + w.weeklyFantasyPts, 0);
      head.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'FANTASY PTS'), h('strong', null, String(total))),
        h('div', { class: 'stat' }, h('span', null, 'SPOT'), h('strong', null, `${Math.min(run.idx + 1, run.slots.length)}/${run.slots.length}`)));
    }

    function cardBtn(b, i, onPick, label) {
      const w = b.cards[i]; const out = b.out.has(i); const held = b.held === i;
      const btn = h('button', { type: 'button', class: `bb-card${out ? ' out' : ''}${held ? ' held' : ''}`, disabled: out || !onPick },
        h('strong', null, w.name), h('small', null, `${w.brand} · ${w.tier}`),
        h('span', { class: 'rating' }, out ? String(w.weeklyFantasyPts) : held ? '★' : '?'));
      if (label && !out) btn.setAttribute('aria-label', `${label} ${w.name}`);
      if (onPick && !out) btn.addEventListener('click', () => onPick(i));
      return btn;
    }

    function render() {
      drawHead(); drawRoster();
      if (run.done) return finish();
      const b = run.board || startBoard(run);
      const title = h('h3', { class: 'bb-title' }, b.slot.label);
      const grid = (onPick, label) => h('div', { class: 'bb-grid' }, b.cards.map((_, i) => cardBtn(b, i, onPick && i !== b.held ? onPick : (b.phase === 'hold' ? onPick : null), label)));

      if (b.phase === 'hold') {
        msg.textContent = 'Pick the card you want to hold.';
        area.replaceChildren(title, grid((i) => { hold(b, i); render(); }, 'Hold'));
      } else if (b.phase === 'elim') {
        msg.textContent = `Eliminate ${b.left} more card${b.left === 1 ? '' : 's'}.`;
        area.replaceChildren(title, grid((i) => {
          const r = eliminate(b, i);
          if (!r) return;
          msg.textContent = `Out: ${r.revealed.name} (${r.revealed.weeklyFantasyPts} pts)`;
          render();
        }, 'Eliminate'));
      } else if (b.phase === 'offer') {
        const o = b.offer.wrestler;
        area.replaceChildren(title, grid(null),
          h('div', { class: 'bb-offer' }, h('h4', null, '🏦 THE BANKER OFFERS'),
            h('p', { class: 'prompt' }, `${o.name} · ${o.brand}`), h('p', { class: 'gold' }, `${o.weeklyFantasyPts} fantasy pts (average of the cards left: ${b.offer.avg})`),
            h('div', { class: 'actions' },
              h('button', { type: 'button', class: 'btn primary big', onClick: () => { deal(b); render(); } }, '✅ Deal'),
              h('button', { type: 'button', class: 'btn ghost big', onClick: () => { noDeal(b); render(); } }, '🚫 No Deal'))));
        msg.textContent = 'Deal takes the offered wrestler and ends this board.';
      } else if (b.phase === 'final') {
        const other = remaining(b).find((i) => i !== b.held);
        msg.textContent = 'Two cards left. Keep yours or swap.';
        area.replaceChildren(title, grid(null),
          h('div', { class: 'bb-offer' }, h('p', { class: 'prompt' }, `Keep ${b.cards[b.held].name} or swap for ${b.cards[other].name}?`),
            h('div', { class: 'actions' },
              h('button', { type: 'button', class: 'btn primary big', onClick: () => { finalChoice(b, false); render(); } }, '🃏 Keep'),
              h('button', { type: 'button', class: 'btn ghost big', onClick: () => { finalChoice(b, true); render(); } }, '🔁 Swap'))));
      } else if (b.phase === 'done') {
        const r = b.result;
        msg.textContent = `${b.dealt ? '🏦 Deal!' : '🃏 Final card:'} ${r.name} joins your roster (${r.weeklyFantasyPts} pts).`;
        area.replaceChildren(title, grid(null),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: () => { lockIn(run); render(); } }, run.idx + 1 >= run.slots.length ? 'See final score ▶' : 'Next spot ▶')));
      }
    }

    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, run);
      area.replaceChildren(h('h3', { class: 'bb-title' }, `Roster complete: ${o.summary}`));
      msg.textContent = `${o.summary} · ${o.tier} (best possible ${o.max}).`;
      ctx.complete(o);
    }
    render();
  },
};
