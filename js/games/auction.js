// Blind $20 Head-to-Head Match Card Auction.
// Matches are revealed one at a time. Both sides bid blind (sealed); the higher bid wins and pays its own bid.
// When one side hits $0 or fills every slot, the other side may claim each remaining match for $1 or pass it
// (a pass hands it to the locked-out side if they still have an open slot).
import { h } from '../core/dom.js';
import { seededShuffle, mulberry32, hashString } from '../core/daily.js';
import { clamp } from '../core/rating.js';

export const DARK = { id: 'dark', name: 'Dark Match', rating: 55, idealSlot: -9, aiMaxBid: 0, dark: true };
const R = (p, k) => mulberry32(hashString(`${p.id}:${k}`))();
export const slotCount = (p) => p.slotsPerPlayer || 5;

// ---------- pure logic (unit-tested) ----------
export function createState(p) {
  const n = slotCount(p);
  return {
    order: seededShuffle(p.pool.map((_, i) => i), `${p.id}:order`), i: 0,
    money: { you: p.budget, rival: p.budget },
    cards: { you: Array(n).fill(null), rival: Array(n).fill(null) },
    phase: 'bid', pending: null, log: [],
  };
}
export const openCount = (st, side) => st.cards[side].filter((c) => !c).length;
export const isLocked = (st, side) => st.money[side] <= 0 || openCount(st, side) === 0;
export const currentItem = (p, st) => (st.i < st.order.length ? p.pool[st.order[st.i]] : null);

export function bestSlot(st, side, item) {
  let best = -1; let bd = 99;
  st.cards[side].forEach((c, s) => { if (!c) { const d = Math.abs(s - item.idealSlot); if (d < bd) { bd = d; best = s; } } });
  return best;
}
const put = (st, side, slot, item) => { st.cards[side][slot] = item; };

// Rival bid: its max for the match +/-1 (seeded), never more than its cash. May overspend and hit $0.
export function aiBid(p, st, item) {
  if (!openCount(st, 'rival') || st.money.rival < 1) return 0;
  const jitter = Math.floor(R(p, `j${st.i}`) * 3) - 1;
  return clamp((item.aiMaxBid || 0) + jitter, 0, st.money.rival);
}

function finalize(p, st) {
  for (const side of ['you', 'rival']) st.cards[side] = st.cards[side].map((c) => c || { ...DARK });
  st.phase = 'done'; st.pending = null;
}

// Moves to the next match and settles any rival-only decisions until the human must act (or the game ends).
function advance(p, st) {
  st.i++;
  for (;;) {
    const item = currentItem(p, st);
    const ly = isLocked(st, 'you'); const lr = isLocked(st, 'rival');
    if (!item || (ly && lr)) { finalize(p, st); return; }
    if (!ly && !lr) { st.phase = 'bid'; return; }
    if (!ly) { st.phase = 'claim'; return; } // rival locked out: you decide
    // you are locked out: the rival decides
    const remaining = st.order.length - st.i;
    const take = (item.rating >= 82 || openCount(st, 'rival') >= remaining) && st.money.rival >= 1;
    if (take) {
      st.money.rival -= 1; put(st, 'rival', bestSlot(st, 'rival', item), item);
      st.log.push({ type: 'claim', by: 'rival', item, price: 1 });
    } else if (openCount(st, 'you') > 0) {
      put(st, 'you', bestSlot(st, 'you', item), item);
      st.log.push({ type: 'pass', by: 'rival', item, to: 'you' });
    } else st.log.push({ type: 'pass', by: 'rival', item, to: null });
    st.i++;
  }
}

export function resolveBid(p, st, rawBid) {
  if (st.phase !== 'bid') return { type: 'invalid' };
  const item = currentItem(p, st);
  const bid = clamp(Math.floor(Number(rawBid) || 0), 0, st.money.you);
  const rb = aiBid(p, st, item);
  let winner = null;
  if (bid || rb) winner = bid > rb ? 'you' : rb > bid ? 'rival' : (R(p, `t${st.i}`) < 0.5 ? 'you' : 'rival');
  const ev = { type: 'bid', item, you: bid, rival: rb, winner };
  st.log.push(ev);
  if (winner === 'you') { st.money.you -= bid; st.pending = item; st.phase = 'place'; return ev; }
  if (winner === 'rival') { st.money.rival -= rb; put(st, 'rival', bestSlot(st, 'rival', item), item); }
  advance(p, st);
  return ev;
}

export function claim(p, st, take) {
  if (st.phase !== 'claim') return { type: 'invalid' };
  const item = currentItem(p, st);
  if (take) {
    if (st.money.you < 1 || !openCount(st, 'you')) return { type: 'invalid' };
    st.money.you -= 1; st.pending = item; st.phase = 'place';
    const ev = { type: 'claim', by: 'you', item, price: 1 };
    st.log.push(ev); return ev;
  }
  let to = null;
  if (openCount(st, 'rival') > 0) { put(st, 'rival', bestSlot(st, 'rival', item), item); to = 'rival'; }
  const ev = { type: 'pass', by: 'you', item, to };
  st.log.push(ev);
  advance(p, st);
  return ev;
}

export function place(p, st, slot) {
  if (st.phase !== 'place' || st.cards.you[slot]) return false;
  put(st, 'you', slot, st.pending);
  st.pending = null;
  advance(p, st);
  return true;
}

// Rating plus slot bonus: +10 in the ideal slot, +5 one slot away.
export function cardScore(cards) {
  let total = 0;
  const per = cards.map((c, s) => {
    if (!c) return 0;
    const d = Math.abs(s - c.idealSlot);
    const v = c.rating + (c.dark ? 0 : d === 0 ? 10 : d === 1 ? 5 : 0);
    total += v; return v;
  });
  return { total, per };
}

export function result(p, st) {
  const you = cardScore(st.cards.you).total; const rival = cardScore(st.cards.rival).total;
  const win = you > rival || (you === rival && st.money.you > st.money.rival);
  let points = clamp(Math.round(50 + (you - rival) * 1.5), 0, 100);
  points = win ? Math.max(points, 55) : Math.min(points, 49);
  return { you, rival, win, margin: you - rival, points };
}

const tierEmoji = (c) => (c.dark ? '⬛' : c.rating >= 90 ? '🟪' : c.rating >= 85 ? '🟦' : c.rating >= 80 ? '🟩' : c.rating >= 70 ? '🟨' : '🟧');

export function buildOutcome(p, st) {
  const r = result(p, st);
  return {
    win: r.win, points: r.points, score: r.you, max: r.you + r.rival,
    tier: r.win ? (r.margin >= 40 ? 'Dominant Booking' : 'Better Card') : 'Outbooked',
    summary: `${r.you}-${r.rival} · $${st.money.you} left`,
    grid: [`YOU ${st.cards.you.map(tierEmoji).join('')}`, `RIV ${st.cards.rival.map(tierEmoji).join('')}`],
  };
}

export function describe(ev, p) {
  const who = (s) => (s === 'you' ? 'You' : p.opponentName || 'Rival');
  if (ev.type === 'bid') {
    if (!ev.winner) return `Nobody bid on ${ev.item.name}. It goes unsold.`;
    return `${ev.item.name}: you bid $${ev.you}, ${p.opponentName || 'Rival'} bid $${ev.rival} → ${who(ev.winner)} win${ev.winner === 'you' ? '' : 's'} it.`;
  }
  if (ev.type === 'claim') return `${who(ev.by)} claimed ${ev.item.name} for $1.`;
  if (ev.type === 'pass') return `${who(ev.by)} passed on ${ev.item.name}${ev.to ? ` — ${who(ev.to)} got it free` : ' — nobody could take it'}.`;
  return '';
}

// ---------- UI ----------
export default {
  id: 'auction',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState(p);
    const n = slotCount(p);
    let reported = false;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const board = h('div', { class: 'au-board' });
    const action = h('div', { class: 'au-action' });
    const score = h('div', { class: 'scoreboard compact' });

    const slotBtn = (side, s) => {
      const c = st.cards[side][s];
      const canPlace = side === 'you' && st.phase === 'place' && !c;
      const b = h('button', { type: 'button', class: `slot${c ? ' filled' : ''}${canPlace ? ' pick-me' : ''}`, disabled: !canPlace,
        'aria-label': `${side === 'you' ? 'Your' : 'Rival'} slot ${s + 1}${c ? `: ${c.name}` : ''}` },
        h('em', null, `#${s + 1}${s === n - 1 ? ' main event' : s === 0 ? ' opener' : ''}`), c ? h('strong', null, c.name) : h('span', null, canPlace ? 'Place here' : '—'));
      if (canPlace) b.addEventListener('click', () => { place(p, st, s); render(); });
      return b;
    };

    function render() {
      score.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'YOU'), h('strong', null, `$${st.money.you}`)),
        h('div', { class: 'stat' }, h('span', null, st.phase === 'done' ? 'FINAL' : `MATCH ${Math.min(st.i + 1, st.order.length)}/${st.order.length}`)),
        h('div', { class: 'stat' }, h('span', null, (p.opponentName || 'RIVAL').toUpperCase()), h('strong', null, `$${st.money.rival}`)));
      board.replaceChildren(
        h('div', { class: 'au-col' }, h('h4', null, 'YOUR CARD'), ...Array.from({ length: n }, (_, s) => slotBtn('you', s))),
        h('div', { class: 'au-col' }, h('h4', null, 'RIVAL CARD'), ...Array.from({ length: n }, (_, s) => slotBtn('rival', s))));
      action.replaceChildren();
      if (st.phase === 'done') return finish();
      if (st.phase === 'place') {
        action.append(h('p', { class: 'prompt' }, `Place “${st.pending.name}” in an open slot on your card.`));
        return;
      }
      const item = currentItem(p, st);
      const card = h('div', { class: 'kc-card' }, h('strong', null, item.name), h('span', { class: 'sub' }, `Rating ${item.rating} · upcoming matches stay hidden`));
      if (st.phase === 'bid') {
        const input = h('input', { class: 'input', type: 'number', min: '0', max: String(st.money.you), value: '1', inputmode: 'numeric', 'aria-label': 'Your bid in dollars' });
        const form = h('form', { class: 'guess-form' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Bid'),
          h('button', { class: 'btn ghost', type: 'button', onClick: () => bid(0) }, 'Pass'));
        form.addEventListener('submit', (e) => { e.preventDefault(); bid(input.value); });
        action.append(card, h('p', { class: 'muted small' }, 'Sealed bids. The higher bid wins and pays its own price. Bid $0 to pass.'), form);
      } else {
        action.append(card, h('p', { class: 'muted small' }, `${p.opponentName || 'Rival'} is locked out. Claim for $1 or pass it to them.`),
          h('div', { class: 'actions two' },
            h('button', { class: 'btn primary', type: 'button', disabled: st.money.you < 1, onClick: () => { say(claim(p, st, true)); render(); } }, 'Claim for $1'),
            h('button', { class: 'btn ghost', type: 'button', onClick: () => { say(claim(p, st, false)); render(); } }, 'Pass')));
      }
    }
    const say = (ev) => { msg.textContent = describe(ev, p); };
    function bid(v) { say(resolveBid(p, st, v)); render(); }

    function finish() {
      const r = result(p, st);
      action.append(h('p', { class: 'prompt' }, `${r.win ? '🏆' : '💥'} Your card ${r.you} vs ${p.opponentName || 'Rival'} ${r.rival}${r.you === r.rival ? ' (tie broken by cash)' : ''}`));
      if (!reported) { reported = true; ctx.complete(buildOutcome(p, st)); }
    }

    el.replaceChildren(
      h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Each side has $${p.budget} and ${n} slots. Slot bonus: +10 if a match lands in its ideal slot, +5 one away. Empty slots become Dark Matches (55).`),
      score, board, action, msg);
    render();
  },
};
