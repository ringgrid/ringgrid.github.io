// Path to the Belt — build a chain of verified wrestling links from the Start superstar to the Target.
// Every bridge is checked against a curated graph in the puzzle data and shows its exact connection.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const MAX_BAD_LINKS = 5;
// Puzzles may carry their own graph or point at the shared one (graphRef) stored once in data/puzzles.json under _shared.
export const withGraph = (p, shared = {}) => (p.graph ? p : { ...p, graph: shared[p.graphRef || 'path_graph'] });
export const nodeIndex = (p, text) => findEntry(p.graph.nodes, text, (n) => [n.name, ...(n.aliases || [])]);
export const edgeBetween = (p, a, b) => p.graph.edges.find((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)) || null;
export const neighbors = (p, id) => p.graph.edges.filter((e) => e[0] === id || e[1] === id).map((e) => (e[0] === id ? e[1] : e[0]));

export function shortest(p, from = p.start, to = p.target) { // fewest links (BFS), or -1
  const dist = { [from]: 0 }; const q = [from];
  while (q.length) {
    const c = q.shift(); if (c === to) return dist[c];
    for (const n of neighbors(p, c)) if (!(n in dist)) { dist[n] = dist[c] + 1; q.push(n); }
  }
  return -1;
}
export const createState = (p) => ({ path: [p.start], links: [], strokes: 0, bad: 0, over: false, reached: false });

export function step(p, st, text) {
  if (st.over) return { type: 'over' };
  const i = nodeIndex(p, text);
  if (i < 0) return { type: 'unknown' }; // not a name in this graph: no penalty
  const node = p.graph.nodes[i]; const last = st.path[st.path.length - 1];
  if (st.path.includes(node.id)) return { type: 'repeat', node };
  const e = edgeBetween(p, last, node.id);
  st.strokes++;
  if (!e) { st.bad++; if (st.bad >= MAX_BAD_LINKS) st.over = true; return { type: 'nolink', node, out: st.over }; }
  st.path.push(node.id); st.links.push(e[2]);
  if (node.id === p.target) { st.over = true; st.reached = true; }
  return { type: 'link', node, label: e[2], reached: st.reached };
}
export const giveUp = (st) => { st.over = true; };

export function rating(strokes, par) {
  const d = strokes - par;
  return d <= -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : 'Double Bogey+';
}
const RATING_POINTS = { Eagle: 100, Birdie: 90, Par: 75, Bogey: 55, 'Double Bogey+': 35 };
export function buildOutcome(p, st) {
  if (!st.reached) return { win: false, points: 0, score: st.strokes, max: p.par, tier: 'Lost in the Ring', summary: `Never reached the belt · ${st.strokes} strokes`, grid: [st.path.map(() => '🟨').join('') + '❌'] };
  const r = rating(st.strokes, p.par);
  return { win: st.strokes <= p.par, points: RATING_POINTS[r], score: st.strokes, max: p.par, tier: r,
    summary: `${st.strokes} strokes vs Par ${p.par}`, grid: [st.links.map(() => '🟩').join('') + (st.bad ? '🟥'.repeat(st.bad) : '') + '🏆'] };
}

// ---------- UI ----------
export default {
  id: 'pathbelt',
  mount(el, ctx) {
    const p = withGraph(ctx.puzzle, ctx.pf && ctx.pf.shared); const st = createState(p); let reported = false;
    const byId = Object.fromEntries(p.graph.nodes.map((n) => [n.id, n]));
    const card = (n, tag) => h('div', { class: `pb-card ${tag}` }, portrait(n, 'big'), h('span', { class: 'pb-tag' }, tag === 'start' ? 'START' : 'TARGET'), h('strong', null, n.name));
    const chain = h('ol', { class: 'pb-chain' });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
    const meter = h('div', { class: 'pb-meter' });
    const input = h('input', { type: 'text', class: 'input', placeholder: 'Next wrestler in the chain…', autocomplete: 'off', 'aria-label': 'Next wrestler' });
    const form = h('form', { class: 'guess-form' }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Link'));
    const quit = h('button', { type: 'button', class: 'btn ghost', onClick: () => { giveUp(st); render(); finish(); } }, 'Give up');

    function render() {
      chain.replaceChildren(...st.path.map((id, i) => h('li', { class: `pb-step${i === 0 ? ' first' : ''}` },
        i ? h('span', { class: 'pb-badge' }, `🔗 ${st.links[i - 1]}`) : null, h('div', { class: 'pb-name' }, portrait(byId[id], 'mini'), h('strong', null, byId[id].name)))));
      meter.replaceChildren(h('span', null, `Par ${p.par}`), h('span', null, `Strokes ${st.strokes}`), h('span', { class: st.bad ? 'bad' : '' }, `Missed links ${st.bad}/${MAX_BAD_LINKS}`));
    }
    function finish() {
      if (reported) return; reported = true; input.disabled = true; form.hidden = true; quit.hidden = true;
      const o = buildOutcome(p, st);
      if (st.reached && st.strokes <= p.par) pyro(chain, 56);
      msg.textContent = `${o.tier}${st.reached ? '' : ` · Shortest chain was ${shortest(p)} links`}`;
      ctx.complete(o);
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value; if (!text.trim()) return;
      const r = step(p, st, text); input.value = '';
      if (r.type === 'unknown') msg.textContent = 'That name is not on this board. Try another superstar.';
      else if (r.type === 'repeat') msg.textContent = `${r.node.name} is already in your chain.`;
      else if (r.type === 'nolink') msg.textContent = `❌ No verified link from ${byId[st.path[st.path.length - 1]].name} to ${r.node.name}. +1 stroke.`;
      else msg.textContent = `✅ ${r.node.name}: ${r.label}`;
      render();
      if (st.over) finish(); else input.focus();
    });
    el.replaceChildren(h('div', { class: 'pb-top' }, card(byId[p.start], 'start'), h('div', { class: 'pb-par' }, h('span', null, 'PAR'), h('strong', null, `${p.par} Links`), h('em', null, 'Eagle · Birdie · Par · Bogey')), card(byId[p.target], 'target')),
      meter, chain, form, h('div', { class: 'actions' }, quit), msg);
    render(); input.focus();
  },
};
