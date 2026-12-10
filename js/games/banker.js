// Deal or No Deal — Deal or No Deal for a weekly roster. Four stages (Men's Singles, Women's Singles, Men's Tag / Duo, Mixed Tag / Duo),
// each a 12-card board. Hold one card, flip 4, 3, 2, then 1 more, taking or refusing the Banker's call after each round.
// If every call is refused you are left with two cards and a final Keep or Swap. Nobody already on the roster appears on a later board.
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';
import { norm } from '../core/match.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

export const BOARD_SIZE = 12;
export const ROUNDS = [4, 3, 2, 1]; // cards flipped before each Banker call

// ---------- pure logic (unit-tested) ----------
export const membersOf = (w) => (w.members && w.members.length ? w.members : [w.name]);

export function buildSlots(p) {
  return p.stages.map((s) => ({ stage: s.stageId, label: s.label, kind: s.kind || 'single', pool: s.pool, offers: s.bankerOffers || [] }));
}

// Flips per round for a board of `size`: 4, 3, 2, 1 on 12 cards. Smaller boards shrink round 1 only (always leaves a held card + 1 other).
export function planRounds(size) {
  const rest = ROUNDS.slice(1).reduce((a, b) => a + b, 0);
  const r1 = Math.max(1, size - 2 - rest);
  return [r1, ...ROUNDS.slice(1)];
}

export const createRun = (p) => ({ p, slots: buildSlots(p), idx: 0, roster: [], deals: [], board: null, done: false });
export const ownedNames = (run) => new Set(run.roster.flatMap((w) => membersOf(w).map(norm)));
const free = (owned, w) => !membersOf(w).some((m) => owned.has(norm(m)));

export function startBoard(run) {
  const slot = run.slots[run.idx];
  const owned = ownedNames(run);
  const avail = slot.pool.filter((w) => free(owned, w));
  const cards = seededShuffle(avail.map((w) => w.id), `${run.p.id}:${run.idx}`).slice(0, BOARD_SIZE).map((id) => avail.find((w) => w.id === id));
  const offers = [...slot.offers, ...avail].filter((w, k, a) => free(owned, w) && !cards.some((c) => c.id === w.id) && a.findIndex((x) => x.id === w.id) === k);
  run.board = { slot, cards, offers, usedOffers: [], held: null, out: new Set(), rounds: planRounds(cards.length), round: 0, left: 0, phase: 'hold', offer: null, result: null, dealt: false };
  return run.board;
}

export const remaining = (b) => b.cards.map((c, i) => i).filter((i) => !b.out.has(i));
export const r1 = (x) => Math.round(x * 10) / 10;
export const pts = (w) => w.weeklyFantasyPts;

// Only the top three cards on the board get a medal: gold, silver, bronze (by projected points). Everyone else is 'base'.
export function tierOf(b, i) {
  const order = b.cards.map((_, k) => k).sort((x, y) => pts(b.cards[y]) - pts(b.cards[x]));
  const rank = order.indexOf(i);
  return rank === 0 ? 'gold' : rank === 1 ? 'silver' : rank === 2 ? 'bronze' : 'base';
}

export function hold(b, i) {
  if (b.phase !== 'hold' || i < 0 || i >= b.cards.length) return false;
  b.held = i; b.phase = 'elim'; b.left = b.rounds[0];
  return true;
}

// The Banker's call: the unused offer closest to the rounded average of the cards still in play.
export function makeOffer(b) {
  const rem = remaining(b);
  const vals = rem.map((i) => pts(b.cards[i]));
  const avg = r1(vals.reduce((s, v) => s + v, 0) / rem.length);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const open = b.offers.filter((o) => !b.usedOffers.includes(o.id));
  const near = (list) => list.reduce((best, o) => (!best || Math.abs(pts(o) - avg) < Math.abs(pts(best) - avg) ? o : best), null);
  // The offer must sit inside the range of cards still in play (so it never beats the best card or undercuts the worst).
  const inRange = open.filter((o) => pts(o) >= lo && pts(o) <= hi);
  const best = near(inRange) || near(open);
  return best ? { wrestler: best, avg } : null;
}

function afterRound(b, revealed) {
  b.round++;
  const offer = makeOffer(b);
  if (offer) { b.offer = offer; b.usedOffers.push(offer.wrestler.id); b.phase = 'offer'; return { type: 'offer', revealed, offer }; }
  if (b.round >= b.rounds.length) { b.phase = 'final'; return { type: 'final', revealed, noOffer: true }; }
  b.left = b.rounds[b.round];
  return { type: 'out', revealed, noOffer: true };
}

export function eliminate(b, i) {
  if (b.phase !== 'elim' || i === b.held || b.out.has(i) || i < 0 || i >= b.cards.length) return null;
  b.out.add(i); b.left--;
  const revealed = b.cards[i];
  if (b.left > 0) return { type: 'out', revealed };
  return afterRound(b, revealed);
}

export function deal(b) {
  if (b.phase !== 'offer') return null;
  b.result = b.offer.wrestler; b.dealt = true; b.phase = 'done';
  return b.result;
}
export function noDeal(b) {
  if (b.phase !== 'offer') return false;
  b.offer = null;
  if (b.round >= b.rounds.length) { b.phase = 'final'; return true; } // 2 cards left: Keep or Swap
  b.phase = 'elim'; b.left = b.rounds[b.round];
  return true;
}
export function finalChoice(b, swap) {
  if (b.phase !== 'final') return null;
  const other = remaining(b).find((i) => i !== b.held);
  b.result = b.cards[swap ? other : b.held]; b.dealt = false; b.phase = 'done';
  return b.result;
}

// Put the board's result on the roster and move on. Returns true when all four stages are done.
export function lockIn(run) {
  const b = run.board;
  run.roster.push({ ...b.result, slot: b.slot.label, kind: b.slot.kind });
  run.deals.push(b.dealt);
  run.idx++; run.board = null;
  run.done = run.idx >= run.slots.length;
  return run.done;
}

export const maxScore = (p) => r1(p.stages.reduce((s, st) => s + Math.max(...st.pool.map(pts)), 0));

export function buildOutcome(p, run) {
  const score = r1(run.roster.reduce((s, w) => s + pts(w), 0));
  const max = maxScore(p);
  const points = clamp(Math.round((100 * score) / max), 0, 100);
  const em = (w) => (pts(w) >= 24 ? '🟨' : pts(w) >= 14 ? '⬜' : '🟫');
  return { win: points >= 60, points, score, max,
    tier: points >= 80 ? 'Dream Roster' : points >= 60 ? 'Strong Roster' : points >= 40 ? 'Solid Roster' : 'Bargain Bin',
    summary: `${score} fantasy pts`,
    grid: [run.roster.map((w, i) => (run.deals[i] ? '🏦' : '🃏') + em(w)).join(' ')] };
}

// ---------- weekly TV box-score fantasy ----------
export const SCORING_KEY = { appearance: 2, promo: 1.5, finisher: 2, win: 5, titleDefense: 6, titleWin: 10, loss: -2 };
export const KEY_LABELS = [['appearance', '+2 TV appearance'], ['promo', '+1.5 promo'], ['finisher', '+2 finisher'], ['win', '+5 win'], ['titleDefense', '+6 title defense'], ['titleWin', '+10 title win'], ['loss', '−2 pin / DQ loss']];
export const SHOWS = ['Raw', 'NXT', 'SmackDown'];
export function scoreBox(b) {
  const k = SCORING_KEY;
  return (b.appearances || 0) * k.appearance + (b.promos || 0) * k.promo + (b.finishers || 0) * k.finisher + (b.wins || 0) * k.win
    + (b.titleDefenses || 0) * k.titleDefense + (b.titleWins || 0) * k.titleWin + (b.losses || 0) * k.loss;
}
export const actualOf = (w) => Object.values(w.box || {}).reduce((s, b) => s + scoreBox(b), 0);
// The Banker keeps the best projected card in each stage that you did not take (and that is not already on his own lineup).
export function bankerLineup(p, roster) {
  const taken = new Set(roster.flatMap((w) => membersOf(w).map(norm)));
  const out = [];
  for (const st of p.stages) {
    const pick = [...st.pool, ...(st.bankerOffers || [])].filter((w) => !membersOf(w).some((m) => taken.has(norm(m)))).sort((a, b) => pts(b) - pts(a))[0];
    if (pick) { out.push({ ...pick, slot: st.label }); membersOf(pick).forEach((m) => taken.add(norm(m))); }
  }
  return out;
}
// The best the week could have been: the top actual score in every stage, nobody used twice (small exhaustive search).
export function perfectLineup(p) {
  const cands = p.stages.map((st) => [...st.pool, ...(st.bankerOffers || [])].map((w) => ({ ...w, slot: st.label })));
  let best = { total: -Infinity, picks: [] };
  const go = (i, taken, total, picks) => {
    if (i === cands.length) { if (total > best.total) best = { total, picks }; return; }
    for (const w of cands[i]) { const m = membersOf(w).map(norm); if (m.some((x) => taken.has(x))) continue; go(i + 1, new Set([...taken, ...m]), total + actualOf(w), [...picks, w]); }
  };
  go(0, new Set(), 0, []);
  return { picks: best.picks, total: Math.round(best.total * 10) / 10 };
}
export function slateResult(p, roster) {
  const banker = bankerLineup(p, roster);
  const mine = roster.reduce((s, w) => s + actualOf(w), 0); const his = banker.reduce((s, w) => s + actualOf(w), 0);
  const perfect = perfectLineup(p); const pct = perfect.total > 0 ? Math.max(0, Math.min(100, Math.round((100 * mine) / perfect.total))) : 0;
  return { banker, mine, his, win: mine > his, tie: mine === his, perfect, pct };
}
export const boxLine = (b) => [['appearances', 'TV'], ['promos', 'promo'], ['finishers', 'finisher'], ['wins', 'win'], ['titleDefenses', 'defense'], ['titleWins', 'title win'], ['losses', 'loss']]
  .filter(([k]) => b[k]).map(([k, l]) => `${b[k]} ${l}`).join(' · ');


// ---------- the Banker's call: full-screen takeover ----------
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function openCall(root, b, onAccept, onDecline) {
  const o = b.offer.wrestler; const names = membersOf(o);
  const lines = ['> INCOMING CALL FROM THE BANK...', '> LINE SECURED. ENCRYPTING OFFER...', `> ${b.rounds && b.round != null ? `CALL ${b.round} OF ${b.rounds.length - 1}` : 'THE BOARD IS TIGHTENING'}: ${remaining(b).length} CARDS STILL IN PLAY`, '> DO YOU ACCEPT THIS OFFER FROM THE BANK?'];
  const text = h('pre', { class: 'bb-type' }); const offer = h('div', { class: 'bb-offercard', hidden: true });
  const ans = h('button', { type: 'button', class: 'btn primary big bb-answer' }, '📞 ANSWER THE BANKER');
  const phone = h('div', { class: 'bb-ringer' }, h('span', { class: 'bb-phone big', 'aria-hidden': 'true' }, '📞'), h('p', { class: 'bb-calling' }, 'THE BANKER IS CALLING'), ans);
  const term = h('div', { class: 'bb-term', hidden: true }, text, offer);
  const ov = h('div', { class: 'bb-call', role: 'dialog', 'aria-modal': 'true', 'aria-label': "The Banker's offer" }, phone, term);
  let timer = null; const prevOverflow = document.body.style.overflow;
  const close = () => { clearInterval(timer); ov.remove(); document.body.style.overflow = prevOverflow; removeEventListener('hashchange', close); };
  const reveal = () => {
    if (!ov.isConnected) return; // a click that closed the call can bubble here after the offer is gone
    clearInterval(timer); text.textContent = lines.join('\n');
    const diff = Math.round((pts(o) - b.offer.avg) * 10) / 10;
    offer.replaceChildren(h('div', { class: 'bb-offerpics' }, names.map((n) => portrait({ name: n, imageUrl: names.length === 1 ? o.imageUrl : undefined, eager: true }, 'card'))),
      h('h3', null, o.name), o.brand ? h('p', { class: 'muted' }, o.brand) : '',
      h('p', { class: 'bb-big' }, `${pts(o)} projected pts`), h('p', { class: 'muted' }, `Average of the cards left: ${b.offer.avg} (${diff >= 0 ? '+' : ''}${diff})`),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: () => { close(); onAccept(); } }, '✅ ACCEPT'), h('button', { type: 'button', class: 'btn ghost big', onClick: () => { close(); onDecline(); } }, '🚫 DECLINE')));
    offer.hidden = false;
  };
  ans.addEventListener('click', () => {
    phone.hidden = true; term.hidden = false; if (reduced()) return reveal();
    const all = lines.join('\n'); let i = 0;
    timer = setInterval(() => { if (!ov.isConnected) return clearInterval(timer); i += 2; text.textContent = all.slice(0, i) + '█'; if (i >= all.length) reveal(); }, 28);
    term.addEventListener('click', reveal, { once: true });
  });
  document.body.style.overflow = 'hidden'; addEventListener('hashchange', close); (root || document.body).append(ov); ans.focus();
  return close;
}

// ---------- UI ----------
export default {
  id: 'banker',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const run = createRun(p);
    let reported = false;
    let view = null; let callKey = ''; let closeCall = () => {}; let callTimer = null; let finalTimer = null; let finalPop = null;
    const closeFinal = () => { clearTimeout(finalTimer); if (finalPop) { finalPop.remove(); finalPop = null; } };
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const head = h('div', { class: 'scoreboard compact' });
    const area = h('div', { class: 'bb' });
    const rosterEl = h('div', { class: 'bb-roster' });
    el.replaceChildren(h('p', { class: 'bb-key small muted' }, `Scoring: ${KEY_LABELS.map((k) => k[1]).join(' · ')}`),
      head, area, rosterEl, msg);

    const short = (label) => label.replace(/^Stage \d: /, '');

    function drawRoster() {
      rosterEl.replaceChildren(h('h4', null, 'YOUR WEEKLY ROSTER'), h('ul', { class: 'bb-list' },
        run.slots.map((s, i) => {
          const w = run.roster[i];
          return h('li', { class: w ? 'on' : i === run.idx ? 'now' : '' }, h('span', null, short(s.label)), h('strong', null, w ? `${w.name} · ${pts(w)}` : i === run.idx ? 'On the board…' : '—'));
        })));
    }
    function drawHead() {
      const total = r1(run.roster.reduce((s, w) => s + pts(w), 0));
      head.replaceChildren(
        h('div', { class: 'stat gold' }, h('span', null, 'FANTASY PTS'), h('strong', null, String(total))),
        h('div', { class: 'stat' }, h('span', null, 'STAGE'), h('strong', null, `${Math.min(run.idx + 1, run.slots.length)}/${run.slots.length}`)));
    }

    function buildView(b) {
      const lo = Math.min(...b.cards.map(pts)); const hi = Math.max(...b.cards.map(pts));
      const cards = b.cards.map((w, i) => {
        const tier = tierOf(b, i);
        const back = h('div', { class: 'bb-face back' }, h('span', { class: 'bb-top' }, 'RING'), h('span', { class: 'bb-bolt', 'aria-hidden': 'true' }), h('span', { class: 'bb-bot' }, 'GRID'), h('span', { class: 'bb-no' }, String(i + 1)));
        const front = h('div', { class: `bb-face front ${tier}` }, h('span', { class: 'bb-pts' }, String(pts(w))),
          tier !== 'base' ? h('span', { class: `bb-badge ${tier}` }, tier.toUpperCase()) : null,
          portrait({ name: membersOf(w)[0], imageUrl: w.imageUrl, eager: true }, 'card'), h('strong', null, w.name), h('small', null, w.brand || ''));
        const btn = h('button', { type: 'button', class: 'bb-card', 'aria-label': `Card ${i + 1}` }, h('div', { class: 'bb-inner' }, back, front), h('span', { class: 'bb-mine' }, 'YOUR PICK'));
        btn.addEventListener('click', () => onCard(i));
        return btn;
      });
      const sorted = b.cards.map((_, i) => i).sort((x, y) => pts(b.cards[y]) - pts(b.cards[x]));
      const items = sorted.map((i) => h('li', { class: tierOf(b, i) }, portrait({ name: membersOf(b.cards[i])[0], imageUrl: b.cards[i].imageUrl }, 'chip'), h('span', null, b.cards[i].name), h('b', null, String(pts(b.cards[i])))));
      const panel = h('div', { class: 'bb-panel' });
      const chips = sorted.map((i) => h('span', { class: `bb-chip ${tierOf(b, i)}` }, String(pts(b.cards[i]))));
      area.replaceChildren(h('h3', { class: 'bb-title' }, b.slot.label), h('div', { class: 'bb-chips', 'aria-hidden': 'true' }, h('small', null, 'IN PLAY'), chips),
        h('div', { class: 'bb-layout' }, h('div', { class: 'bb-grid' }, cards),
          h('aside', { class: 'bb-side' }, h('h4', null, 'PLAYERS REMAINING'), h('ul', { class: 'bb-check' }, items))),
        panel);
      view = { b, cards, items, sorted, panel, chips };
    }

    function onCard(i) {
      const b = view.b;
      if (b.phase === 'hold') { hold(b, i); msg.textContent = `Card ${i + 1} is your pick. Now flip ${b.left}.`; }
      else if (b.phase === 'elim') {
        const r = eliminate(b, i);
        if (!r) return;
        msg.textContent = `Out: ${r.revealed.name} (${pts(r.revealed)} pts)`;
      } else return;
      paint();
    }

    function paint() {
      const { b, cards, items, sorted, panel, chips } = view;
      if (b.phase !== 'final') closeFinal();
      if (b.phase !== 'offer') clearTimeout(callTimer);
      chips.forEach((c, k) => c.classList.toggle('out', b.out.has(sorted[k])));
      cards.forEach((btn, i) => {
        const out = b.out.has(i);
        btn.classList.toggle('flipped', out || b.phase === 'done');
        btn.classList.toggle('held', b.held === i);
        btn.classList.toggle('out', out && b.phase !== 'done');
        btn.disabled = !(b.phase === 'hold' || (b.phase === 'elim' && !out && b.held !== i));
      });
      items.forEach((li, k) => li.classList.toggle('out', b.out.has(sorted[k])));
      if (b.phase === 'hold') {
        panel.replaceChildren(h('p', { class: 'prompt' }, 'Pick the card you want to hold. Hidden inside is your roster spot.'));
      } else if (b.phase === 'elim') {
        panel.replaceChildren(h('p', { class: 'prompt' }, `Flip ${b.left} more card${b.left === 1 ? '' : 's'}.`));
      } else if (b.phase === 'offer') {
        panel.replaceChildren(h('p', { class: 'prompt' }, '📞 The Banker is calling...'));
        const key = `${b.round}:${b.offer.wrestler.id}`;
        if (callKey !== key) {
          callKey = key; closeCall(); clearTimeout(callTimer);
          // wait ~1.5 seconds so you can see the card you just flipped before the phone rings
          callTimer = setTimeout(() => {
            if (!view || view.b !== b || b.phase !== 'offer' || callKey !== key) return;
            closeCall = openCall(document.body, b, () => { callKey = ''; deal(b); msg.textContent = ''; paint(); }, () => { callKey = ''; noDeal(b); msg.textContent = ''; paint(); });
          }, 1500);
        }
      } else if (b.phase === 'final') {
        const other = remaining(b).find((i) => i !== b.held);
        panel.replaceChildren(h('p', { class: 'prompt' }, `Two cards left: yours (${b.held + 1}) and card ${other + 1}.`));
        if (!finalPop && !finalTimer) {
          finalTimer = setTimeout(() => {
            finalTimer = null;
            if (!view || view.b !== b || b.phase !== 'final') return;
            const go = (swap) => { closeFinal(); finalChoice(b, swap); msg.textContent = ''; paint(); };
            finalPop = h('div', { class: 'bb-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keep or swap' },
              h('div', { class: 'bb-popbox' }, h('h3', null, 'KEEP OR SWAP?'), h('p', { class: 'prompt' }, `Your card (${b.held + 1}) or card ${other + 1}?`),
                h('div', { class: 'actions' },
                  h('button', { type: 'button', class: 'btn primary big', onClick: () => go(false) }, '🃏 Keep my card'),
                  h('button', { type: 'button', class: 'btn ghost big', onClick: () => go(true) }, `🔁 Swap for card ${other + 1}`))));
            document.body.append(finalPop);
          }, 1000);
        }
      } else if (b.phase === 'done') {
        const r = b.result;
        msg.textContent = `${b.dealt ? '🏦 Deal!' : '🃏 Final card:'} ${r.name} joins your roster (${pts(r)} pts).`;
        panel.replaceChildren(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: () => { const done = lockIn(run); msg.textContent = ''; render(); return done; } }, run.idx + 1 >= run.slots.length ? 'Finish roster ➜' : 'Next stage ➜')));
      }
    }

    function render() {
      drawHead(); drawRoster();
      if (run.done) return finish();
      if (!run.board) { startBoard(run); buildView(run.board); }
      paint();
    }

    function finish() {
      if (reported) return; reported = true;
      closeFinal(); clearTimeout(callTimer);
      const o = buildOutcome(p, run);
      area.replaceChildren(h('h3', { class: 'bb-title' }, `Roster complete: ${o.summary}`));
      msg.textContent = `${o.summary} · ${o.tier} (best possible ${o.max}).`;
      const slateBtn = h('button', { type: 'button', class: 'btn primary big' }, '📺 Simulate Weekly TV Slate');
      const slate = h('div', { class: 'bb-slate' });
      slateBtn.addEventListener('click', () => { slateBtn.hidden = true; showSlate(slate); });
      area.append(h('div', { class: 'actions' }, slateBtn), slate);
      ctx.complete(o);
    }
    function row(w, who) {
      const shows = Object.entries(w.box || {});
      return h('li', { class: 'bb-box' }, h('div', { class: 'bb-box-head' }, h('strong', null, w.name), h('span', null, `${who} · proj ${pts(w)} → actual ${actualOf(w)}`)),
        h('ul', null, shows.map(([show, b]) => h('li', null, h('em', null, show), h('span', null, boxLine(b) || 'no action'), h('b', null, `${scoreBox(b)}`)))));
    }
    function showSlate(host) {
      const r = slateResult(p, run.roster);
      host.replaceChildren(h('h3', { class: 'bb-title' }, 'Weekly TV Box Score'),
        h('p', { class: 'muted small' }, p.boxScoreSource || ''),
        h('div', { class: 'bb-vs' },
          h('div', null, h('h4', null, 'YOUR LINEUP'), h('ul', { class: 'bb-boxes' }, run.roster.map((w) => row(w, w.slot ? short(w.slot) : ''))), h('p', { class: 'gold' }, `Total ${r.mine}`)),
          h('div', null, h('h4', null, "THE BANKER'S LINEUP"), h('ul', { class: 'bb-boxes' }, r.banker.map((w) => row(w, short(w.slot)))), h('p', { class: 'gold' }, `Total ${r.his}`))),
        h('div', { class: 'bb-perfect' }, h('h4', null, '⭐ PERFECT ROSTER'), h('p', { class: 'muted small' }, 'The best card in every stage. This is what a 100% roster looks like.'),
          h('div', { class: 'bb-pctbar', role: 'img', 'aria-label': `${r.pct} percent of a perfect roster` }, h('i', { style: `width:${r.pct}%` }), h('b', null, `${r.pct}%`)),
          h('p', { class: 'gold' }, `You scored ${r.mine} of a possible ${r.perfect.total}`),
          h('ul', { class: 'bb-boxes' }, r.perfect.picks.map((w) => row(w, short(w.slot))))),
        h('p', { class: 'prompt' }, r.tie ? '🤝 Dead heat with the Banker.' : r.win ? `🏆 You beat the Banker by ${r.mine - r.his}.` : `🏦 The Banker wins by ${r.his - r.mine}.`));
      if (r.win) pyro(host, 50);
    }
    render();
  },
};
