// Keep / Cut — blind, one card at a time. Dynamic keepLimit / cutLimit per puzzle.
// Score = consensus alignment (10 per card) + deep-cut bonus (a fifth of the card's rarityBonus when you KEEP a card the room cut).
import { h } from '../core/dom.js';
import { seededShuffle } from '../core/daily.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const revealOrder = (p) => seededShuffle(p.items.map((_, i) => i), p.id);

export function createState(p) {
  return { order: revealOrder(p), pos: 0, picks: {}, forced: [] };
}
export const isDone = (st) => st.pos >= st.order.length;
export function counts(st) {
  const v = Object.values(st.picks);
  return { keep: v.filter((x) => x === 'keep').length, cut: v.filter((x) => x === 'cut').length };
}

// When one side is full, the remaining cards are forced to the other side.
function autoFill(p, st) {
  while (!isDone(st)) {
    const c = counts(st);
    const keepFull = c.keep >= p.keepLimit; const cutFull = c.cut >= p.cutLimit;
    if (keepFull && cutFull) { st.pos = st.order.length; break; }
    if (!keepFull && !cutFull) break;
    const idx = st.order[st.pos];
    st.picks[idx] = keepFull ? 'cut' : 'keep';
    st.forced.push(idx);
    st.pos++;
  }
}

// choice: 'keep' | 'cut' for the card currently on screen. Decisions are final.
export function decide(p, st, choice) {
  if (isDone(st)) return { type: 'done' };
  const lim = { keep: p.keepLimit, cut: p.cutLimit };
  if (counts(st)[choice] >= lim[choice]) return { type: 'full' };
  const idx = st.order[st.pos];
  st.picks[idx] = choice;
  st.pos++;
  autoFill(p, st);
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
    const keep = picks[i] === 'keep';
    const aligned = keep === set.has(i);
    const deep = keep && !set.has(i);
    return { aligned, deep, pts: (aligned ? 10 : 0) + (deep ? Math.floor((it.rarityBonus || 0) / 5) : 0) };
  });
  const total = p.items.length;
  const aligned = per.filter((x) => x.aligned).length;
  const score = per.reduce((s, x) => s + x.pts, 0);
  const max = total * 10;
  const winAt = p.winAt ?? Math.ceil((total * 2) / 3);
  return { per, aligned, total, deepCuts: per.filter((x) => x.deep).length, score, max,
    points: clamp(Math.round((score / max) * 100), 0, 100), win: aligned >= winAt, tier: tierFor(aligned, total) };
}

export function buildOutcome(p, st) {
  const s = scoreKeepCut(p, st.picks);
  const grid = st.order.map((i) => (s.per[i].aligned ? '🟩' : s.per[i].deep ? '🟨' : '🟥')).join('');
  return { win: s.win, points: s.points, score: s.score, max: s.max, tier: s.tier,
    summary: `${s.aligned}/${s.total} aligned${s.deepCuts ? ` · 💎${s.deepCuts} deep cut${s.deepCuts > 1 ? 's' : ''}` : ''}`, grid: [grid] };
}

// ---------- UI ----------
export default {
  id: 'keepcut',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const st = createState(p);
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const stage = h('div', { class: 'kc-stage' });
    const cols = h('div', { class: 'kc-cols' });
    const meter = h('div', { class: 'scoreboard compact' });
    let reported = false;

    function pill(i) { return h('li', { class: 'pill' }, p.items[i].name, st.forced.includes(i) ? ' 🔒' : ''); }

    function render() {
      const c = counts(st);
      meter.replaceChildren(
        h('div', { class: 'stat keep' }, h('span', null, `KEEP ${c.keep}/${p.keepLimit}`)),
        h('div', { class: 'stat' }, h('span', null, isDone(st) ? 'DONE' : `CARD ${st.pos + 1}/${st.order.length}`)),
        h('div', { class: 'stat cut' }, h('span', null, `CUT ${c.cut}/${p.cutLimit}`)));
      cols.replaceChildren(
        h('div', { class: 'kc-col keep' }, h('h4', null, 'KEEP'), h('ul', null, st.order.filter((i) => st.picks[i] === 'keep').map(pill))),
        h('div', { class: 'kc-col cut' }, h('h4', null, 'CUT'), h('ul', null, st.order.filter((i) => st.picks[i] === 'cut').map(pill))));
      if (!isDone(st)) {
        const it = p.items[st.order[st.pos]];
        const keepBtn = h('button', { class: 'btn keepbtn big', type: 'button', disabled: c.keep >= p.keepLimit }, '✅ KEEP');
        const cutBtn = h('button', { class: 'btn cutbtn big', type: 'button', disabled: c.cut >= p.cutLimit }, '✂️ CUT');
        keepBtn.addEventListener('click', () => act('keep'));
        cutBtn.addEventListener('click', () => act('cut'));
        stage.replaceChildren(h('div', { class: 'kc-card' }, h('strong', null, it.name), h('span', { class: 'sub' }, it.tag || '')), h('div', { class: 'actions two' }, keepBtn, cutBtn));
      } else {
        finish();
      }
    }

    function act(choice) {
      const before = st.forced.length;
      decide(p, st, choice);
      msg.textContent = st.forced.length > before ? 'One side is full — the remaining cards were assigned automatically 🔒' : '';
      render();
    }

    function finish() {
      const s = scoreKeepCut(p, st.picks);
      const set = consensusKeepSet(p);
      stage.replaceChildren(h('ul', { class: 'kc-reveal' }, st.order.map((i) => {
        const it = p.items[i]; const r = s.per[i];
        return h('li', { class: r.aligned ? 'right' : 'wrong' },
          h('div', { class: 'rv-head' }, h('strong', null, it.name), h('span', null, `${r.aligned ? '✅' : '❌'} Room: ${set.has(i) ? 'KEEP' : 'CUT'} · ${it.consensusKeep}% keep${r.deep ? ` · 💎 +${r.pts - (r.aligned ? 10 : 0)}` : ''}`)),
          h('div', { class: 'bar' }, h('i', { style: `width:${it.consensusKeep}%` })));
      })));
      msg.textContent = `${s.aligned}/${s.total} matched the room · ${s.score}/${s.max} pts · ${s.tier}`;
      if (!reported) { reported = true; ctx.complete(buildOutcome(p, st)); }
    }

    el.replaceChildren(
      h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, `Blind pick: cards appear one at a time, no going back. Keep ${p.keepLimit}, cut ${p.cutLimit}. Rare keeps can earn a 💎 deep-cut bonus.`),
      meter, stage, cols, msg);
    render();
  },
};
