// Keep / Cut — blind, one card at a time. Dynamic keepLimit / cutLimit per puzzle.
// You must tap Keep or Cut on every card; a full side simply disables its button.
// Score = 10 points for each card you place the way the room did.
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';
import { portrait } from '../core/portrait.js';

// ---------- pure logic (unit-tested) ----------
export const revealOrder = (p) => seededShuffle(p.items.map((_, i) => i), p.id);

export function createState(p) {
  return { order: revealOrder(p), pos: 0, picks: {} };
}
export const isDone = (st) => st.pos >= st.order.length;
export function counts(st) {
  const v = Object.values(st.picks);
  return { keep: v.filter((x) => x === 'keep').length, cut: v.filter((x) => x === 'cut').length };
}

// choice: 'keep' | 'cut' for the card currently on screen. Decisions are final; nothing is auto-assigned.
export function decide(p, st, choice) {
  if (isDone(st)) return { type: 'done' };
  const lim = { keep: p.keepLimit, cut: p.cutLimit };
  if (choice !== 'keep' && choice !== 'cut') return { type: 'invalid' };
  if (counts(st)[choice] >= lim[choice]) return { type: 'full' };
  const idx = st.order[st.pos];
  st.picks[idx] = choice;
  st.pos++;
  const c = counts(st);
  if (c.keep >= p.keepLimit && c.cut >= p.cutLimit) st.pos = st.order.length; // both sides filled
  return { type: 'ok', idx, choice };
}

export function validateSelection(p, picks) {
  const v = Object.values(picks);
  const keeps = v.filter((x) => x === 'keep').length; const cuts = v.filter((x) => x === 'cut').length;
  const errors = [];
  if (keeps !== p.keepLimit) errors.push(`Keep exactly ${p.keepLimit} (you have ${keeps}).`);
  if (cuts !== p.cutLimit) errors.push(`Cut exactly ${p.cutLimit} (you have ${cuts}).`);
  return { ok: errors.length === 0, keeps, cuts, errors };
}

export function consensusKeepSet(p) {
  return new Set(p.items.map((it, i) => [i, it.consensusKeep]).sort((a, b) => b[1] - a[1]).slice(0, p.keepLimit).map((x) => x[0]));
}

export function tierFor(aligned, total) {
  if (aligned === total) return 'Main Event';
  if (aligned === total - 1) return 'Pay-Per-View';
  if (aligned >= total * 0.6) return 'Midcard';
  return 'Jobber';
}

export function scoreKeepCut(p, picks) {
  const set = consensusKeepSet(p);
  const per = p.items.map((it, i) => {
    const aligned = (picks[i] === 'keep') === set.has(i);
    return { aligned, pts: aligned ? 10 : 0 };
  });
  const total = p.items.length;
  const aligned = per.filter((x) => x.aligned).length;
  const score = per.reduce((s, x) => s + x.pts, 0);
  const max = total * 10;
  const winAt = p.winAt ?? Math.ceil((total * 2) / 3);
  return { per, aligned, total, score, max, points: clamp(Math.round((score / max) * 100), 0, 100), win: aligned >= winAt, tier: tierFor(aligned, total) };
}

export function buildOutcome(p, st) {
  const s = scoreKeepCut(p, st.picks);
  const grid = st.order.map((i) => (s.per[i].aligned ? '🟩' : '🟥')).join('');
  return { win: s.win, points: s.points, score: s.score, max: s.max, tier: s.tier, summary: `${s.aligned}/${s.total} matched the room`, grid: [grid] };
}

// ---------- UI ----------
export default {
  id: 'keepcut',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const isThings = /finisher|move|hold|promo|catchphrase|entrance/i.test(p.title || ''); const asItem = (x) => (isThings ? { ...x, kind: 'thing' } : x);
    const st = createState(p);
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const stage = h('div', { class: 'kc-stage' });
    const top = h('div', { class: 'kc-top' });
    let reported = false;

    const slots = (side, limit) => {
      const placed = st.order.filter((i) => st.picks[i] === side);
      return h('ol', { class: 'kc-slots' }, Array.from({ length: limit }, (_, n) => {
        const i = placed[n];
        const last = st.pos > 0 ? st.order[st.pos - 1] : null;
        return h('li', { class: i != null ? `filled${i === last ? ' just' : ''}` : '' }, h('b', null, `${n + 1}.`),
          i != null ? portrait(asItem(p.items[i]), 'mini') : null, h('span', null, i != null ? p.items[i].name : ''));
      }));
    };

    function render() {
      const c = counts(st);
      top.replaceChildren(
        h('div', { class: `kc-side keep${c.keep >= p.keepLimit ? ' full' : ''}` }, h('h4', null, `KEEP ${c.keep}/${p.keepLimit}`), slots('keep', p.keepLimit)),
        h('div', { class: `kc-side cut${c.cut >= p.cutLimit ? ' full' : ''}` }, h('h4', null, `CUT ${c.cut}/${p.cutLimit}`), slots('cut', p.cutLimit)));
      if (!isDone(st)) {
        const it = p.items[st.order[st.pos]];
        const keepBtn = h('button', { class: 'btn keepbtn big', type: 'button', disabled: c.keep >= p.keepLimit }, '✅ KEEP');
        const cutBtn = h('button', { class: 'btn cutbtn big', type: 'button', disabled: c.cut >= p.cutLimit }, '✂️ CUT');
        keepBtn.addEventListener('click', () => act('keep'));
        cutBtn.addEventListener('click', () => act('cut'));
        stage.replaceChildren(
          h('div', { class: 'kc-card' }, portrait(asItem(it), 'big'), h('div', null, h('strong', null, it.name), h('span', { class: 'sub' }, it.tag || ''))),
          h('div', { class: 'actions two' }, keepBtn, cutBtn));
      } else finish();
    }

    function act(choice) {
      const r = decide(p, st, choice);
      msg.textContent = r.type === 'full' ? `${choice === 'keep' ? 'Keep' : 'Cut'} is full — pick the other side.` : '';
      render();
    }

    function finish() {
      const s = scoreKeepCut(p, st.picks);
      const set = consensusKeepSet(p);
      stage.replaceChildren(h('ul', { class: 'kc-reveal' }, st.order.map((i) => {
        const it = p.items[i]; const r = s.per[i];
        return h('li', { class: r.aligned ? 'right' : 'wrong' },
          h('div', { class: 'rv-head' }, h('strong', null, it.name), h('span', null, `${r.aligned ? '✅' : '❌'} Room: ${set.has(i) ? 'KEEP' : 'CUT'} · ${it.consensusKeep}% keep`)),
          h('div', { class: 'bar' }, h('i', { style: `width:${it.consensusKeep}%` })));
      })));
      msg.textContent = `${s.aligned}/${s.total} matched the room · ${s.score}/${s.max} pts · ${s.tier}`;
      if (!reported) { reported = true; ctx.complete(buildOutcome(p, st)); }
    }

    el.replaceChildren(h('p', { class: 'prompt' }, p.title), top, stage, msg);
    render();
  },
};
