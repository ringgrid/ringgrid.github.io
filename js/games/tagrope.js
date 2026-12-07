// Tag Rope — Hot Tag Relay. Crawl from the Start wrestler through real tag partners to the corner before Stamina runs out.
import { h } from '../core/dom.js';
import { findEntry, norm } from '../core/match.js';
import { portrait } from '../core/portrait.js';
import { pyro, ringFlash } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const MISS_COST = 15;      // % stamina lost on a real wrestler who is not a partner
export const DRAIN_PER_SEC = 0.5; // % stamina lost per second once the crawl starts
export const HARD_BONUS = 5;      // extra points when hints are off
export const withGraph = (p, shared = {}) => (p.graph ? p : { ...p, graph: shared[p.graphRef || 'tag_graph'] });
export const nodeIndex = (p, text) => findEntry(p.graph.nodes, text, (n) => [n.name, ...(n.aliases || [])]);
export const edgeBetween = (p, a, b) => p.graph.edges.find((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)) || null;
export const degree = (p, id) => p.graph.edges.filter((e) => e[0] === id || e[1] === id).length;
// Rarity: a partner with few known pairings is a deeper cut. 1 pairing = 1.0, 6+ = 0.2.
export const rarity = (p, id) => Math.max(0.2, 1 - (degree(p, id) - 1) * 0.16);
export const createState = (p) => ({ path: [p.start], labels: [], rare: [], stamina: 100, misses: 0, over: false, won: false });

export function drain(st, ms) {
  if (st.over) return st;
  st.stamina = Math.max(0, +(st.stamina - (DRAIN_PER_SEC * ms) / 1000).toFixed(3));
  if (st.stamina <= 0) st.over = true;
  return st;
}
export function step(p, st, text) {
  if (st.over) return { type: 'over' };
  const i = nodeIndex(p, text);
  if (i < 0) return { type: 'unknown' }; // not in the dataset: no penalty
  const node = p.graph.nodes[i]; const last = st.path[st.path.length - 1];
  if (st.path.includes(node.id)) return { type: 'repeat', node };
  const e = edgeBetween(p, last, node.id);
  if (!e) {
    st.misses++; st.stamina = Math.max(0, st.stamina - MISS_COST);
    if (st.stamina <= 0) st.over = true;
    return { type: 'nolink', node, out: st.over };
  }
  st.path.push(node.id); st.labels.push(e[2]); st.rare.push(rarity(p, node.id));
  if (st.labels.length >= p.goalLinks) { st.over = true; st.won = true; }
  return { type: 'link', node, label: e[2], won: st.won };
}
export const giveUp = (st) => { st.over = true; };
export const suggest = (p, text, limit = 6) => {
  const t = norm(text); if (t.length < 1) return [];
  return p.graph.nodes.filter((n) => [n.name, ...(n.aliases || [])].some((a) => norm(a).startsWith(t) || norm(a).split(' ').some((w) => w.startsWith(t)))).slice(0, limit);
};
export function buildOutcome(p, st, hard = false) {
  const links = st.labels.length;
  const grid = [`${'🟩'.repeat(links)}${'⬜'.repeat(Math.max(0, p.goalLinks - links))}${st.misses ? '🟥'.repeat(st.misses) : ''}${st.won ? '🔔' : ''}`];
  if (!st.won) return { win: false, points: 0, score: links, max: p.goalLinks, tier: 'Collapsed in the Ring', summary: `${links}/${p.goalLinks} links · stamina ran out`, grid };
  const avgRare = st.rare.reduce((a, b) => a + b, 0) / st.rare.length;
  const points = Math.min(100, Math.round(0.6 * st.stamina + 40 * avgRare + (hard ? HARD_BONUS : 0)));
  return { win: true, points, score: points, max: 100, tier: points >= 85 ? 'Main Event Hot Tag' : points >= 65 ? 'Crowd-Popping Tag' : 'Barely Made It',
    summary: `${Math.round(st.stamina)}% stamina left · rarity ${Math.round(avgRare * 100)}%${hard ? ' · Hard Mode' : ''}`, grid };
}

// ---------- UI ----------
export default {
  id: 'tagrope',
  mount(el, ctx) {
    const p = withGraph(ctx.puzzle, ctx.pf && ctx.pf.shared); const st = createState(p);
    const byId = Object.fromEntries(p.graph.nodes.map((n) => [n.id, n]));
    let reported = false; let timer = null; let started = false; let hints = true; let last = 0;
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, 'Press Start, then type a tag partner of the wrestler in the ring.');
    const counter = h('strong', { class: 'tr-count' });
    const fill = h('div', { class: 'tr-fill' }); const pct = h('span', { class: 'tr-pct' });
    const bar = h('div', { class: 'tr-bar', role: 'progressbar', 'aria-label': 'Stamina', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
    const crawler = h('div', { class: 'tr-crawler' }); const lane = h('div', { class: 'tr-lane' }, h('div', { class: 'tr-rope' }), crawler, h('div', { class: 'tr-corner' }, h('span', { class: 'tr-hand' }, '🖐️'), h('small', null, 'TAG')));
    const chain = h('ol', { class: 'tr-chain' });
    const list = h('ul', { class: 'tr-hints', hidden: true });
    const input = h('input', { type: 'text', class: 'input', placeholder: 'Tag partner…', autocomplete: 'off', 'aria-label': 'Tag partner', disabled: true });
    const go = h('button', { type: 'submit', class: 'btn primary', disabled: true }, 'Tag');
    const form = h('form', { class: 'guess-form' }, input, go);
    const startBtn = h('button', { type: 'button', class: 'btn primary', onClick: begin }, 'Start the Crawl');
    const quit = h('button', { type: 'button', class: 'btn ghost', onClick: () => { giveUp(st); finish(); } }, 'Give up');
    const hintBtn = h('button', { type: 'button', class: 'btn ghost', 'aria-pressed': 'true', onClick: () => { hints = !hints; hintBtn.setAttribute('aria-pressed', String(hints)); hintBtn.textContent = hints ? 'Hints: On' : 'Hints: Off (Hard Mode +5)'; showHints(); } }, 'Hints: On');

    function showHints() {
      const s = hints && !st.over ? suggest(p, input.value) : [];
      list.replaceChildren(...s.map((n) => h('li', null, h('button', { type: 'button', class: 'tr-hint', onClick: () => { input.value = n.name; input.focus(); showHints(); } }, n.name))));
      list.hidden = !s.length;
    }
    function render() {
      const sPct = Math.round(st.stamina);
      fill.style.width = `${st.stamina}%`; fill.className = `tr-fill${st.stamina < 25 ? ' low' : st.stamina < 50 ? ' mid' : ''}`;
      bar.setAttribute('aria-valuenow', String(sPct)); pct.textContent = `${sPct}%`;
      counter.textContent = `${st.labels.length} / ${p.goalLinks} Links`;
      crawler.style.left = `${(st.labels.length / p.goalLinks) * 82}%`;
      chain.replaceChildren(...st.path.map((id, i) => h('li', { class: 'pb-step' }, i ? h('span', { class: 'pb-badge' }, `🤝 ${st.labels[i - 1]}`) : null,
        h('div', { class: 'pb-name' }, portrait(byId[id], 'mini'), h('strong', null, byId[id].name)))));
    }
    function begin() {
      if (started) return; started = true; startBtn.hidden = true; input.disabled = false; go.disabled = false; last = performance.now(); input.focus();
      msg.textContent = `Who has teamed with ${byId[st.path[0]].name}?`;
      timer = setInterval(() => { const now = performance.now(); drain(st, now - last); last = now; render(); if (st.over) finish(); }, 200);
    }
    function finish() {
      if (reported) return; reported = true; clearInterval(timer); input.disabled = true; go.disabled = true; form.hidden = true; quit.hidden = true; startBtn.hidden = true; list.hidden = true;
      const o = buildOutcome(p, st, !hints);
      if (st.won) { ringFlash(el); pyro(lane, 64); msg.textContent = `🔔 HOT TAG! ${o.summary}`; } else msg.textContent = `${o.tier} · ${o.summary}`;
      render(); ctx.complete(o);
    }
    input.addEventListener('input', showHints);
    form.addEventListener('submit', (e) => {
      e.preventDefault(); const text = input.value; if (!text.trim() || !started) return;
      const r = step(p, st, text); input.value = ''; showHints();
      const cur = byId[st.path[st.path.length - 1]];
      if (r.type === 'unknown') msg.textContent = 'That name is not on this board. Try another wrestler.';
      else if (r.type === 'repeat') msg.textContent = `${r.node.name} is already in your chain.`;
      else if (r.type === 'nolink') { msg.textContent = `❌ ${r.node.name} never tagged with ${cur.name}. −${MISS_COST}% stamina.`; lane.classList.remove('shake'); void lane.offsetWidth; lane.classList.add('shake'); }
      else msg.textContent = `✅ ${r.node.name}: ${r.label}`;
      render(); if (st.over) finish(); else input.focus();
    });
    el.replaceChildren(h('div', { class: 'tr-top' }, h('div', null, h('span', { class: 'tr-tag' }, 'STAMINA'), bar, pct), counter), lane, chain, form, list,
      h('div', { class: 'actions' }, startBtn, hintBtn, quit), msg);
    render();
  },
};
