// Heat Meter — a crowd psychology tug-of-war. You are one superstar in the ring. Over 4 promo / spot turns pick 1 of 3 moves.
// Each move shifts the crowd heat (-100 Dead Silence to +100 Nuclear Heat / DQ) by an amount that depends on the superstar's
// alignment and era. End inside the gold "This Is Awesome" sweet spot on Turn 4 without touching +100.
import { h } from '../core/dom.js';
import { clamp } from '../core/rating.js';
import { portrait } from '../core/portrait.js';
import { pyro, ringFlash } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const MIN = -100; export const MAX = 100; export const TURNS = 4;
export const ARCHETYPES = {
  insult_team: { icon: '🏟️', label: 'Insult the local sports team', face: -14, heel: 24 },
  tease_cashin: { icon: '💼', label: 'Tease a cash-in', face: 6, heel: 20 },
  cheapshot_face: { icon: '👊', label: 'Cheap-shot a babyface', face: -22, heel: 30 },
  callout_champ: { icon: '📣', label: 'Call out the champion', face: 22, heel: 18 },
  hometown_pop: { icon: '🏠', label: 'Praise the hometown', face: 26, heel: -20 },
  catchphrase: { icon: '🗣️', label: 'Drop the catchphrase', face: 16, heel: 12 },
  mock_fans: { icon: '🤡', label: 'Mock the fans', face: -30, heel: 26 },
  thank_fans: { icon: '🙏', label: 'Thank the fans', face: 18, heel: -16 },
  tease_retire: { icon: '🎤', label: 'Tease retirement', face: 20, heel: 8 },
  surprise_attack: { icon: '💥', label: 'Surprise attack', face: -8, heel: 28 },
  fake_handshake: { icon: '🤝', label: 'Fake handshake', face: 0, heel: 22 },
  stare_down: { icon: '😤', label: 'Silent stare-down', face: 10, heel: 14 },
};
export const ERA_MOD = {
  attitude: { mock_fans: 8, cheapshot_face: 6, surprise_attack: 4, thank_fans: -6 },
  classic: { catchphrase: 6, hometown_pop: 6, mock_fans: -8, cheapshot_face: -4 },
  ruthless: { callout_champ: 4, stare_down: 4, tease_retire: -4 },
  modern: { tease_cashin: 6, insult_team: 4, fake_handshake: 4, hometown_pop: -4 },
};
export const deltaOf = (p, arch) => {
  const a = ARCHETYPES[arch]; const s = p.superstar;
  return a[s.alignment] + ((ERA_MOD[s.era] || {})[arch] || 0);
};
export const createState = (p) => ({ heat: p.start ?? 0, turn: 0, picks: [], over: false, dq: false });
export const choicesFor = (p, turn) => p.turns[turn];

export function choose(p, st, idx) {
  if (st.over) return { type: 'over' };
  const arch = p.turns[st.turn][idx]; if (!arch) return { type: 'invalid' };
  const delta = deltaOf(p, arch);
  st.picks.push(arch); st.heat = clamp(st.heat + delta, MIN, MAX); st.turn++;
  if (st.heat >= MAX) { st.dq = true; st.over = true; return { type: 'dq', delta, heat: st.heat, arch }; }
  if (st.turn >= TURNS) { st.over = true; return { type: 'final', delta, heat: st.heat, arch, inSweet: inSweet(p, st.heat) }; }
  return { type: 'turn', delta, heat: st.heat, arch };
}
export const inSweet = (p, heat) => heat >= p.sweet[0] && heat <= p.sweet[1];
export const distanceToSweet = (p, heat) => (heat < p.sweet[0] ? p.sweet[0] - heat : heat > p.sweet[1] ? heat - p.sweet[1] : 0);

export function winningCombos(p) { // every pick sequence that finishes in the sweet spot without a DQ
  const out = [];
  const go = (turn, heat, picks) => {
    if (turn === TURNS) { if (inSweet(p, heat)) out.push(picks); return; }
    p.turns[turn].forEach((a, i) => { const x = clamp(heat + deltaOf(p, a), MIN, MAX); if (x < MAX) go(turn + 1, x, [...picks, i]); });
  };
  go(0, p.start ?? 0, []);
  return out;
}
export function buildOutcome(p, st) {
  const d = distanceToSweet(p, st.heat);
  const win = !st.dq && st.turn >= TURNS && d === 0;
  const points = st.dq ? 0 : win ? 100 : Math.max(0, 70 - Math.round(d * 2));
  return { win, points, score: st.heat, max: p.sweet[1],
    tier: win ? 'This Is Awesome!' : st.dq ? 'Disqualified' : d <= 10 ? 'Close, Not Quite' : 'Lost the Crowd',
    summary: st.dq ? `DQ at +${st.heat}` : `Heat ${st.heat > 0 ? '+' : ''}${st.heat} · sweet spot ${p.sweet[0]} to ${p.sweet[1]}`,
    grid: [st.picks.map((a, i) => (deltaOf(p, a) >= 20 ? '🔥' : deltaOf(p, a) > 0 ? '🟧' : '🧊')).join('') + (win ? ' ⭐' : st.dq ? ' 💀' : '')] };
}
const crowd = (d) => (d >= 22 ? 'The arena erupts!' : d >= 10 ? 'The crowd comes alive.' : d > 0 ? 'A ripple of noise.' : d === 0 ? 'Nothing. Crickets.' : d > -15 ? 'The crowd cools off.' : 'Dead silence falls.');

// ---------- UI ----------
export default {
  id: 'heatmeter',
  mount(el, ctx) {
    const p = ctx.puzzle; const st = createState(p); let reported = false; let busy = false;
    const s = p.superstar;
    const pct = (v) => `${((v - MIN) / (MAX - MIN)) * 100}%`;
    const needle = h('div', { class: 'hm-needle', style: `left:${pct(st.heat)}` });
    const gauge = h('div', { class: 'hm-gauge', role: 'img', 'aria-label': 'Crowd heat gauge' },
      h('div', { class: 'hm-sweet', style: `left:${pct(p.sweet[0])};width:${((p.sweet[1] - p.sweet[0]) / (MAX - MIN)) * 100}%` }, h('span', null, `THIS IS AWESOME ${p.sweet[0] > 0 ? '+' : ''}${p.sweet[0]} to ${p.sweet[1]}`)), needle);
    const val = h('div', { class: 'hm-val' });
    const turnEl = h('p', { class: 'prompt' });
    const box = h('div', { class: 'hm-choices' });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const sign = (v) => (v > 0 ? `+${v}` : String(v));
    function paint() { needle.style.left = pct(st.heat); val.textContent = sign(st.heat); val.classList.toggle('dq', st.dq || st.heat >= 85); }
    function turn() {
      turnEl.textContent = `Turn ${st.turn + 1} of ${TURNS}: pick your move`;
      box.replaceChildren(...choicesFor(p, st.turn).map((a, i) => {
        const A = ARCHETYPES[a];
        const b = h('button', { type: 'button', class: 'hm-choice' }, `${A.icon} ${A.label}`, h('small', null, s.alignment === 'heel' ? 'Heel tactic' : 'Face tactic'));
        b.addEventListener('click', () => pick(i)); return b;
      }));
    }
    function pick(i) {
      if (busy || st.over) return; busy = true;
      const r = choose(p, st, i);
      paint(); msg.textContent = `${sign(r.delta)} · ${crowd(r.delta)}`;
      [...box.children].forEach((b) => { b.disabled = true; });
      setTimeout(() => {
        busy = false;
        if (r.type === 'turn') turn();
        else finish(r);
      }, 800);
    }
    function finish(r) {
      if (reported) return; reported = true; box.replaceChildren(); turnEl.textContent = '';
      const o = buildOutcome(p, st);
      if (o.win) { pyro(gauge, 64); ringFlash(gauge); }
      msg.textContent = st.dq ? '💀 NUCLEAR HEAT! The match is thrown out: DQ.' : o.win ? '⭐ THIS IS AWESOME! You hit the sweet spot.' : `Final heat ${sign(st.heat)}. The sweet spot was ${p.sweet[0]} to ${p.sweet[1]}.`;
      ctx.complete(o);
    }
    el.replaceChildren(h('div', { class: 'hm-head' }, portrait({ name: s.name, imageUrl: s.imageUrl }, 'big'), h('div', null, h('strong', null, s.name), h('div', null, h('span', { class: `hm-tag ${s.alignment}` }, s.alignment.toUpperCase()), ' ', h('span', { class: 'hm-tag' }, s.eraLabel || s.era)))),
      h('p', { class: 'muted small' }, p.scene || 'Work the crowd. Land in the gold zone after Turn 4. Touch +100 and you are disqualified.'),
      val, gauge, h('div', { class: 'hm-scale' }, h('span', null, 'Dead Silence −100'), h('span', null, '0'), h('span', null, 'Nuclear Heat / DQ +100')),
      turnEl, box, msg);
    paint(); turn();
  },
};
