// Cartoon Macho Man callout: pops in at the corner with a comic speech bubble, then leaves on its own.
// Never blocks anything (pointer-events: none), respects reduced motion, and lifts above the phone keyboard.
// Fan-made cartoon artwork; lines are lighthearted catchphrase-style callouts, not real quotes.
import { h } from './dom.js';

export const LINES = {
  win: ['Ooooh yeeeah!', 'The cream always rises to the top!', 'Cream of the crop!', 'Too hot to handle, too cold to hold!', 'Snap into a clean sweep, dig it?!', 'Victory is ours!'],
  loss: ['Noooooo!', 'Soared with the eagles and slithered with the snakes!', 'Even the Macho Man takes a hard bump sometimes', 'Left hanging on the top rope!'],
  deep: ['Digging deep into the vault—oh yeeeah!', 'Pure Macho madness—that’s the cream of the crop!', 'Deepest cut in the territory, yeah!'],
};
export const POSES = { win: ['point', 'flex'], deep: ['point', 'flex'], loss: ['shocked'] };
const ASSET = (pose) => `assets/macho/${pose}.png`;

export const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length) % arr.length];
export const kindFor = (outcome) => (outcome && outcome.win ? 'win' : 'loss');

const BUSY_TAGS = /^(P|H1|H2|H3|H4|LI|TD|TH|PRE|STRONG|SPAN|SMALL|B|I|EM|LABEL|BUTTON|A|INPUT|SELECT|TEXTAREA|IMG|CANVAS|SVG|PATH|TABLE)$/;
const isBusy = (el) => !!el && el !== document.documentElement && el !== document.body && (BUSY_TAGS.test(el.tagName) || !!el.closest('.portrait,button,a,input,select'));

// Looks at the page under each candidate spot and returns the emptiest one (fewest text/buttons/pictures under it).
export function emptiest(w, hgt, bottomOnly) {
  const v = window.visualViewport; const vw = v ? v.width : innerWidth; const vh = v ? v.height : innerHeight; const pad = 8;
  const head = document.querySelector('header.top'); const top0 = (head ? head.getBoundingClientRect().bottom : 0) + pad;
  const ys = []; for (let y = top0; y <= vh - hgt + 1; y += 30) ys.push(y); ys.push(Math.max(top0, vh - hgt));
  if (bottomOnly) ys.splice(0, ys.length, Math.max(top0, vh - hgt));
  let best = null;
  for (const y of ys) for (const side of ['left', 'right']) {
    const x = side === 'left' ? 0 : vw - w; let busy = 0; let n = 0;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { n++; const e = document.elementFromPoint(x + ((i + 0.5) * w) / 10, y + ((j + 0.5) * hgt) / 10); if (isBusy(e)) busy += e.closest('button,a,input,select') ? 12 : 1; }
    const score = busy / n;
    if (!best || score < best.score) best = { side, y, score };
  }
  return best || { side: 'left', y: Math.max(top0, vh - hgt), score: 1 };
}

const MOUTH = { flex: [0.48, 0.38], point: [0.36, 0.41], shocked: [0.43, 0.37] }; // where his mouth sits in each picture (fractions)
const NS = 'http://www.w3.org/2000/svg';

let current = null; let timer = null; let tapOff = null;
export function dismiss() { clearTimeout(timer); if (tapOff) { tapOff(); tapOff = null; } if (current) { current.remove(); current = null; } }

// Puts the bubble close to his mouth and joins a short, chunky comic tail to the bubble's edge, pointing at the mouth.
function aimTail(wrap, fig, mark, bubble, svg, patch) {
  const wr = wrap.getBoundingClientRect(); const mr = mark.getBoundingClientRect();
  const m = { x: mr.left + mr.width / 2 - wr.left, y: mr.top + mr.height / 2 - wr.top };
  const W = wrap.offsetWidth; const fw = fig.offsetWidth; const right = wrap.classList.contains('from-right'); const GAP = 40;
  if (!right) { const left = Math.max(6, Math.round(m.x + GAP - fw)); bubble.style.marginLeft = `${left}px`; bubble.style.maxWidth = `${Math.max(120, W - fw - left - 4)}px`; }
  else { const rm = Math.max(6, Math.round(W - fw - (m.x - GAP))); bubble.style.marginRight = `${rm}px`; bubble.style.maxWidth = `${Math.max(120, W - fw - rm - 4)}px`; }
  const bw = bubble.offsetWidth; const bh = bubble.offsetHeight;
  bubble.style.marginTop = `${Math.max(0, Math.round(m.y - bh / 2))}px`; // bubble sits level with his mouth
  const bx = bubble.offsetLeft; const by = bubble.offsetTop;
  const cx = bx + bw / 2; const cy = by + bh / 2; const dx = m.x - cx; const dy = m.y - cy;
  const horizontal = Math.abs(dx) / bw >= Math.abs(dy) / bh; const hw = 12; const LEN = 30; let pts; let pr;
  if (horizontal) {
    const sgn = dx < 0 ? -1 : 1; const ex = dx < 0 ? bx : bx + bw; const ey = Math.min(Math.max(m.y, by + 20), by + bh - 20);
    const len = Math.min(LEN, Math.max(14, Math.abs(m.x - ex) - 10)); const tipY = ey + (m.y - ey) * 0.6;
    pts = [[ex - sgn * 2, ey - hw], [ex + sgn * len, tipY], [ex - sgn * 2, ey + hw]]; pr = [ex - 4, ey - hw + 3, 8, hw * 2 - 6];
  } else {
    const sgn = dy < 0 ? -1 : 1; const ey = dy < 0 ? by : by + bh; const ex = Math.min(Math.max(m.x, bx + 20), bx + bw - 20);
    const len = Math.min(LEN, Math.max(14, Math.abs(m.y - ey) - 10)); const tipX = ex + (m.x - ex) * 0.6;
    pts = [[ex - hw, ey - sgn * 2], [tipX, ey + sgn * len], [ex + hw, ey - sgn * 2]]; pr = [ex - hw + 3, ey - 4, hw * 2 - 6, 8];
  }
  svg.replaceChildren(); const poly = document.createElementNS(NS, 'polygon'); poly.setAttribute('points', pts.map((q) => q.join(',')).join(' ')); svg.append(poly);
  patch.replaceChildren(); const r = document.createElementNS(NS, 'rect'); [['x', pr[0]], ['y', pr[1]], ['width', pr[2]], ['height', pr[3]]].forEach(([k, v]) => r.setAttribute(k, v)); patch.append(r); // hides the bubble border where the tail joins
}

export function machoSay(kind, opts = {}) {
  if (!LINES[kind]) return null;
  try { if (localStorage.getItem('ringgrid.macho') === 'off') return null; } catch { /* ignore */ }
  dismiss();
  const line = opts.line || pick(LINES[kind]);
  const pose = opts.pose || pick(POSES[kind]);
  const img = new Image(); img.alt = ''; img.decoding = 'async'; img.className = 'macho-img'; img.src = ASSET(pose);
  const [mx, my] = MOUTH[pose] || [0.45, 0.38];
  const mark = h('span', { class: 'macho-mouth', style: `left:${mx * 100}%;top:${my * 100}%` });
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'macho-tail');
  const patch = document.createElementNS(NS, 'svg'); patch.setAttribute('class', 'macho-tail macho-patch');
  const bubble = h('div', { class: 'macho-bubble' }, h('span', null, line));
  const fig = h('div', { class: 'macho-fig' }, h('div', { class: 'macho-body' }, img, mark));
  const wrap = h('div', { class: `macho ${kind} pose-${pose}`, 'aria-hidden': 'true' }, svg, fig, bubble, patch);
  const show = () => {
    if (wrap.isConnected) return;
    const vw = (window.visualViewport ? window.visualViewport.width : innerWidth); const vh = (window.visualViewport ? window.visualViewport.height : innerHeight);
    const sz = Math.round(Math.min(Math.max(Math.min(vw * 0.74, vh * 0.66), 200), 620)); // big, scaled to the screen
    const w = Math.min(vw, Math.round(sz * 1.5));
    const short = line.length <= 30;
    const mode = opts.mode || (short ? 'up' : 'side'); // short callouts stand up from the bottom; long ones lean out of a side edge
    const spot = mode === 'up' ? emptiest(w, Math.round(sz * 0.62), true) : emptiest(w, Math.round(sz * 0.95));
    wrap.style.setProperty('--sz', `${sz}px`); wrap.style.width = `${w}px`;
    wrap.classList.add(mode, spot.side === 'left' ? 'from-left' : 'from-right'); wrap.style[spot.side] = '0';
    if (mode === 'up') wrap.style.bottom = '0'; else wrap.style.top = `${Math.round(spot.y)}px`;
    document.body.append(wrap); current = wrap;
    aimTail(wrap, fig, mark, bubble, svg, patch); requestAnimationFrame(() => { if (wrap.isConnected) aimTail(wrap, fig, mark, bubble, svg, patch); });
    const bye = () => { if (!wrap.isConnected || wrap.classList.contains('bye')) return; clearTimeout(timer); wrap.classList.add('bye'); timer = setTimeout(dismiss, 500); };
    timer = setTimeout(bye, opts.ms || 7000);
    const arm = setTimeout(() => document.addEventListener('pointerdown', bye, true), 350); // a tap anywhere slides him out (the tap still works normally)
    tapOff = () => { clearTimeout(arm); document.removeEventListener('pointerdown', bye, true); };
  };
  img.addEventListener('load', show, { once: true });
  img.addEventListener('error', () => {}, { once: true }); // no picture, no callout
  return wrap;
}
