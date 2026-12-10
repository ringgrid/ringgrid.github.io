// Blind $20 Head-to-Head Draft Auction (Build a Show / Faction / Wrestler).
// Wrestlers are revealed one at a time with their ratings hidden until the final reveal. Open bidding war: you bid, the rival raises or drops, back and forth until one side stops; the winner pays its own last bid.
// When one side hits $0 or fills every slot, the other side may claim each remaining match for $1 or pass it
// (a pass hands it to the locked-out side if they still have an open slot).
import { h } from '../core/dom.js';
import { seededShuffle, mulberry32, hashString } from '../core/daily.js';
import { clamp } from '../core/rating.js';
import { portrait } from '../core/portrait.js';

export const DARK = { id: 'vacant', name: 'Vacant', rating: 55, idealSlot: -9, aiMaxBid: 0, dark: true };
const R = (p, k) => mulberry32(hashString(`${p.id}:${k}`))();
export const roleList = (p) => (p.roles && p.roles.length ? p.roles : Array.from({ length: p.slotsPerPlayer || 5 }, (_, i) => ({ name: `Slot ${i + 1}` })));
export const slotCount = (p) => roleList(p).length;

// ---------- pure logic (unit-tested) ----------
export function createState(p) {
  const n = slotCount(p);
  return {
    order: seededShuffle(p.pool.map((_, i) => i), `${p.id}:order`), i: 0,
    money: { you: p.budget, rival: p.budget },
    cards: { you: Array(n).fill(null), rival: Array(n).fill(null) },
    phase: 'bid', pending: null, log: [], bid: freshBid(),
  };
}
const freshBid = () => ({ high: 0, leader: null, you: 0, rival: 0, rounds: 0 });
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
    if (!ly && !lr) { st.phase = 'bid'; st.bid = freshBid(); return; }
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

// ----- open bidding war -----
// The rival's hidden ceiling for this wrestler: its usual max +/-1, sometimes 2 extra (it can be baited into overpaying), never more than its cash.
export function rivalCeiling(p, st, item) {
  if (!openCount(st, 'rival') || st.money.rival < 1) return 0;
  const jitter = Math.floor(R(p, `j${st.i}`) * 3) - 1; const greed = R(p, `o${st.i}`) < 0.2 ? 2 : 0;
  return clamp((item.aiMaxBid || 0) + jitter + greed, 0, st.money.rival);
}
export const minBid = (st) => st.bid.high + 1;

function settle(p, st, winner) {
  const item = currentItem(p, st);
  const price = winner === 'you' ? st.bid.you : winner === 'rival' ? st.bid.rival : 0;
  const ev = { type: 'bid', item, you: st.bid.you, rival: st.bid.rival, winner, price, rounds: st.bid.rounds };
  st.log.push(ev);
  if (winner === 'you') { st.money.you -= price; st.pending = item; st.phase = 'place'; return ev; }
  if (winner === 'rival') { st.money.rival -= price; put(st, 'rival', bestSlot(st, 'rival', item), item); }
  advance(p, st);
  return ev;
}

// You bid `amount` (at least $1 above the current high bid). The rival raises, or drops out and you win at your price.
export function openBid(p, st, amount) {
  if (st.phase !== 'bid') return { type: 'invalid' };
  const item = currentItem(p, st); const amt = Math.floor(Number(amount));
  if (!Number.isFinite(amt) || amt < minBid(st) || amt > st.money.you) return { type: 'invalid' };
  st.bid.you = amt; st.bid.high = amt; st.bid.leader = 'you'; st.bid.rounds++;
  const max = rivalCeiling(p, st, item);
  if (amt < max && R(p, `b${st.i}:${st.bid.rounds}`) > 0.08) { // a small chance it folds early
    const y = Math.min(max, amt + 1 + (R(p, `r${st.i}:${st.bid.rounds}`) < 0.3 ? 1 : 0));
    st.bid.rival = y; st.bid.high = y; st.bid.leader = 'rival';
    return { type: 'raise', rival: y, high: y };
  }
  return { ...settle(p, st, 'you'), type: 'won' };
}

// Let them have it: the rival wins at its last bid. If nobody has bid yet the rival takes it for $1 (if it wants it), otherwise it goes unsold.
export function passBid(p, st) {
  if (st.phase !== 'bid') return { type: 'invalid' };
  const item = currentItem(p, st);
  if (st.bid.leader !== 'rival') {
    if (st.bid.leader === 'you') return { type: 'invalid' };
    if (rivalCeiling(p, st, item) >= 1) { st.bid.rival = 1; st.bid.high = 1; st.bid.leader = 'rival'; st.bid.rounds++; return { ...settle(p, st, 'rival'), type: 'lost' }; }
    return { ...settle(p, st, null), type: 'unsold' };
  }
  return { ...settle(p, st, 'rival'), type: 'lost' };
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
    return `${ev.item.name}: ${who(ev.winner)} win${ev.winner === 'you' ? '' : 's'} it for $${ev.price != null ? ev.price : Math.max(ev.you, ev.rival)}${ev.you && ev.rival ? ` (you $${ev.you}, ${p.opponentName || 'Rival'} $${ev.rival})` : ''}.`;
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
    const roles = roleList(p);
    const n = roles.length;
    const rivalName = p.opponentName || 'Rival Booker';
    const header = p.header || 'BUILD A SHOW';
    let reported = false; let seen = new Set(); let lastMoney = { you: p.budget, rival: p.budget };
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const board = h('div', { class: 'ab-grid' });
    const action = h('div', { class: 'au-action' });

    const cell = (side, s, reveal) => {
      const c = st.cards[side][s];
      const canPlace = side === 'you' && st.phase === 'place' && !c;
      const key = `${side}:${s}`;
      const fresh = c && !seen.has(key);
      const cls = `ab-cell ${side}${c ? ' filled' : ''}${canPlace ? ' pick-me' : ''}${fresh ? ' just' : ''}${c && c.dark ? ' vacant' : ''}`;
      const kids = [];
      if (c) {
        kids.push(c.dark ? h('div', { class: 'portrait mini', 'aria-hidden': 'true' }, h('span', { class: 'mono' }, '–')) : portrait(c, 'mini'), h('strong', null, c.name));
        if (reveal) {
          const d = Math.abs(s - c.idealSlot); const bonus = c.dark ? 0 : d === 0 ? 10 : d === 1 ? 5 : 0;
          kids.push(h('span', { class: 'ab-score' }, h('b', { class: 'ab-rate' }, String(c.rating)), bonus ? h('i', { class: 'ab-bonus' }, `+${bonus}`) : null));
        }
      } else kids.push(h('span', { class: 'ab-empty' }, canPlace ? 'Place here' : '—'));
      const b = h('button', { type: 'button', class: cls, disabled: !canPlace, 'aria-label': `${side === 'you' ? 'Your' : rivalName} ${roles[s].name}${c ? `: ${c.name}` : ''}` }, ...kids);
      if (canPlace) b.addEventListener('click', () => { place(p, st, s); render(); });
      seen.add(key);
      return b;
    };

    function render() {
      const reveal = st.phase === 'done';
      const pop = (side) => (st.money[side] !== lastMoney[side] ? ' pop' : '');
      const rows = [
        h('div', { class: 'ab-head type' }, h('span', null, header), reveal ? null : h('small', null, `WRESTLER ${Math.min(st.i + 1, st.order.length)}/${st.order.length}`)),
        h('div', { class: `ab-head you${pop('you')}` }, h('span', null, 'YOU'), h('strong', null, `$${st.money.you}`)),
        h('div', { class: `ab-head rival${pop('rival')}` }, h('span', null, rivalName.toUpperCase()), h('strong', null, `$${st.money.rival}`)),
      ];
      lastMoney = { you: st.money.you, rival: st.money.rival };
      roles.forEach((r, s) => rows.push(h('div', { class: 'ab-role' }, h('span', null, r.name)), cell('you', s, reveal), cell('rival', s, reveal)));
      if (reveal) {
        const a = cardScore(st.cards.you).total; const b = cardScore(st.cards.rival).total;
        rows.push(h('div', { class: 'ab-role total' }, h('span', null, 'TOTAL')), h('div', { class: `ab-total${a >= b ? ' lead' : ''}` }, a), h('div', { class: `ab-total${b > a ? ' lead' : ''}` }, b));
      }
      board.replaceChildren(...rows);
      action.replaceChildren();
      if (st.phase === 'done') return finish();
      if (st.phase === 'place') {
        action.append(h('div', { class: 'ab-stage' }, portrait(st.pending, 'big'), h('div', null, h('strong', null, st.pending.name), h('span', { class: 'sub' }, 'Won. Tap an open row on your side.'))));
        return;
      }
      const item = currentItem(p, st);
      const stage = h('div', { class: 'ab-stage' }, portrait(item, 'big'), h('div', null, h('strong', null, item.name), h('span', { class: 'sub' }, 'Rating hidden until the final reveal')));
      if (st.phase === 'bid') {
        const lead = st.bid.leader; const min = minBid(st); const cash = st.money.you;
        if (want < min) want = min; if (want > cash) want = cash;
        const can = cash >= min;
        const line = lead === 'rival' ? `${rivalName} bids $${st.bid.high}. Raise it, or let them have it.` : 'Nobody has bid yet. Open at $1, or pass.';
        const step = (d) => { want = Math.min(cash, Math.max(min, want + d)); render(); };
        const bar = h('div', { class: 'au-bidbar' },
          h('button', { class: 'btn ghost au-step', type: 'button', disabled: busy || want <= min, 'aria-label': 'Lower bid', onClick: () => step(-1) }, '\u25bc'),
          h('button', { class: 'btn primary big au-go', type: 'button', disabled: busy || !can, onClick: () => bidNow(want) }, can ? `Bid $${want}` : 'Out of cash'),
          h('button', { class: 'btn ghost au-step', type: 'button', disabled: busy || want >= cash, 'aria-label': 'Raise bid', onClick: () => step(1) }, '\u25b2'));
        const letGo = h('button', { class: 'btn ghost au-pass', type: 'button', disabled: busy, onClick: () => passNow() }, lead === 'rival' ? `Let them have it ($${st.bid.high})` : 'Pass');
        const tag = h('div', { class: `au-high${lead === 'rival' ? ' rival' : ''}` }, h('small', null, 'CURRENT BID'), h('strong', null, st.bid.high ? `$${st.bid.high}` : '\u2014'), h('small', null, lead === 'rival' ? rivalName : lead === 'you' ? 'You' : ''));
        action.append(stage, tag, h('p', { class: 'muted small au-line' }, busy ? `${rivalName} is thinking\u2026` : line), bar, letGo);
      } else {
        action.append(stage, h('p', { class: 'muted small' }, `${rivalName} is locked out. Claim for $1 or pass them the pick.`),
          h('div', { class: 'actions two' },
            h('button', { class: 'btn primary', type: 'button', disabled: st.money.you < 1, onClick: () => { say(claim(p, st, true)); render(); } }, 'Claim for $1'),
            h('button', { class: 'btn ghost', type: 'button', onClick: () => { say(claim(p, st, false)); render(); } }, 'Pass')));
      }
    }
    const say = (ev) => { msg.textContent = describe(ev, p); };
    let want = 1; let busy = false;
    function bidNow(v) {
      busy = true; render();
      setTimeout(() => {
        busy = false; const r = openBid(p, st, v);
        if (r.type === 'raise') { msg.textContent = `${rivalName} raises to $${r.rival}.`; want = r.high + 1; } else { if (r.type === 'won') say(r); want = 1; }
        render();
      }, 650);
    }
    function passNow() { const r = passBid(p, st); say(r); want = 1; render(); }

    function finish() {
      const r = result(p, st);
      action.append(h('p', { class: 'prompt' }, `${r.win ? '🏆' : '💥'} Your roster ${r.you} vs ${rivalName} ${r.rival}${r.you === r.rival ? ' (tie broken by cash)' : ''}. Hidden ratings are now revealed.`));
      if (!reported) { reported = true; ctx.complete(buildOutcome(p, st)); }
    }

    el.replaceChildren(
      h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Each side has $${p.budget} and ${n} rows. Bid $1 or more, and the rival can raise: the last bid standing wins and pays its own price. Ratings stay hidden, so don't overpay! A wrestler in his best row earns +10 (one row away +5). Empty rows score as Vacant (55).`),
      board, action, msg);
    render();
  },
};
