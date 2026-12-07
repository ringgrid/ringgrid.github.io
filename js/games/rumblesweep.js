// Rumble Sweep — Royal Rumble minesweeper. 30 numbered pods (5 across x 6 down). Four pods hold the Final Four
// "landmines". Opening a safe pod shows the entrant and a radar number (adjacent mines). 3 strikes ends the run.
import { h } from '../core/dom.js';
import { portrait } from '../core/portrait.js';
import { pyro } from '../core/fx.js';

// ---------- pure logic (unit-tested) ----------
export const MAX_STRIKES = 3;
export const neighborsOf = (n, cols, rows) => {
  const r = Math.floor((n - 1) / cols); const c = (n - 1) % cols; const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr; const cc = c + dc;
    if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out.push(rr * cols + cc + 1);
  }
  return out;
};
export const radarOf = (p, n) => neighborsOf(n, p.cols, p.rows).filter((x) => p.mines.includes(x)).length;
export const safeCount = (p) => p.cols * p.rows - p.mines.length;
export const createState = () => ({ opened: new Set(), flags: new Set(), hit: new Set(), strikes: 0, over: false, won: false });

export function open(p, st, n) {
  if (st.over || st.opened.has(n) || st.hit.has(n) || st.flags.has(n)) return { type: 'noop' };
  if (p.mines.includes(n)) {
    st.hit.add(n); st.strikes++;
    if (st.strikes >= MAX_STRIKES) st.over = true;
    return { type: 'mine', strikes: st.strikes, over: st.over };
  }
  const queue = [n]; const opened = [];
  while (queue.length) {
    const c = queue.shift();
    if (st.opened.has(c) || st.flags.has(c) || p.mines.includes(c)) continue;
    st.opened.add(c); opened.push(c);
    if (radarOf(p, c) === 0) queue.push(...neighborsOf(c, p.cols, p.rows));
  }
  if (st.opened.size >= safeCount(p)) { st.over = true; st.won = true; }
  return { type: 'safe', opened, won: st.won };
}
export function toggleFlag(st, n) {
  if (st.over || st.opened.has(n) || st.hit.has(n)) return false;
  if (st.flags.has(n)) st.flags.delete(n); else st.flags.add(n);
  return true;
}
export function buildOutcome(p, st) {
  const cleared = st.opened.size; const total = safeCount(p);
  const goodFlags = [...st.flags].filter((n) => p.mines.includes(n)).length;
  const points = Math.max(0, Math.round((100 * cleared) / total) - 5 * st.strikes);
  return { win: st.won, points: st.won ? Math.max(points, 70) : points, score: cleared, max: total,
    tier: st.won ? (st.strikes === 0 ? 'Rumble Winner' : 'Survivor') : cleared >= total * 0.6 ? 'Final Eight' : 'Early Elimination',
    summary: `${cleared}/${total} pods · ${st.strikes} strike${st.strikes === 1 ? '' : 's'} · ${goodFlags} threat${goodFlags === 1 ? '' : 's'} flagged`,
    grid: [`🟩${cleared}/${total} ` + '💥'.repeat(st.strikes) + (st.won ? '🏆' : '')] };
}

// ---------- UI ----------
export default {
  id: 'rumblesweep',
  mount(el, ctx) {
    const p = ctx.puzzle; const st = createState(); let flagMode = false; let reported = false;
    const by = Object.fromEntries(p.entrants.map((e) => [e.n, e]));
    const grid = h('div', { class: 'rs-grid', style: `--cols:${p.cols}`, role: 'grid' });
    const msg = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, 'Open a pod. Numbers show how many Final Four threats touch it.');
    const stats = h('div', { class: 'rs-stats' });
    const flagBtn = h('button', { type: 'button', class: 'btn ghost', 'aria-pressed': 'false' }, '🚩 Flag mode: off');
    flagBtn.addEventListener('click', () => { flagMode = !flagMode; flagBtn.textContent = `🚩 Flag mode: ${flagMode ? 'on' : 'off'}`; flagBtn.setAttribute('aria-pressed', String(flagMode)); });

    function podEl(n) {
      const e = by[n]; const isMine = p.mines.includes(n);
      const cls = ['rs-pod'];
      if (st.opened.has(n)) cls.push('open', `r${radarOf(p, n)}`);
      if (st.hit.has(n)) cls.push('boom');
      if (st.over && !st.won && isMine && !st.hit.has(n)) cls.push('mine-shown');
      if (st.flags.has(n)) cls.push('flag');
      const b = h('button', { type: 'button', class: cls.join(' '), 'data-n': String(n), 'aria-label': `Pod ${n}` },
        h('span', { class: 'rs-num' }, `#${n}`),
        st.opened.has(n) || st.hit.has(n) || (st.over && isMine) ? [portrait(e, 'mini'), h('span', { class: 'rs-name' }, e.name)] : null,
        st.opened.has(n) ? h('b', { class: 'rs-radar' }, String(radarOf(p, n))) : null,
        st.hit.has(n) ? h('b', { class: 'rs-radar' }, '💥') : st.flags.has(n) ? h('b', { class: 'rs-radar' }, '🚩') : null);
      b.addEventListener('click', () => act(n, flagMode));
      b.addEventListener('contextmenu', (ev) => { ev.preventDefault(); act(n, true); });
      return b;
    }
    function render() {
      grid.replaceChildren(...Array.from({ length: p.cols * p.rows }, (_, i) => podEl(i + 1)));
      stats.replaceChildren(h('span', null, `Pods ${st.opened.size}/${safeCount(p)}`), h('span', null, `Flags ${st.flags.size}/${p.mines.length}`),
        h('span', { class: st.strikes ? 'bad' : '' }, `False finishes ${st.strikes}/${MAX_STRIKES}`));
    }
    function act(n, flag) {
      if (st.over) return;
      if (flag) { toggleFlag(st, n); render(); return; }
      const r = open(p, st, n);
      if (r.type === 'mine') msg.textContent = `💥 FALSE FINISH! ${by[n].name} is a Final Four threat. Strike ${r.strikes}/${MAX_STRIKES}.`;
      else if (r.type === 'safe') msg.textContent = r.opened.length > 1 ? `Cleared ${r.opened.length} pods.` : `${by[n].name} entered at #${n}. Safe.`;
      render();
      if (r.type === 'mine') grid.classList.add('shake'), setTimeout(() => grid.classList.remove('shake'), 500);
      if (st.over) finish();
    }
    function finish() {
      if (reported) return; reported = true;
      const o = buildOutcome(p, st);
      render();
      if (st.won) pyro(grid, 70);
      msg.textContent = `${st.won ? '🏆 ROYAL RUMBLE WINNER!' : '🚨 Eliminated.'} Final Four were ${p.mines.map((m) => by[m].name).join(', ')}.`;
      ctx.complete(o);
    }
    el.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, 'Tap to open. Right-click (or Flag mode on a phone) to flag a suspected Final Four threat. 3 false finishes and you are out.'),
      stats, grid, h('div', { class: 'actions' }, flagBtn), msg);
    render();
  },
};
