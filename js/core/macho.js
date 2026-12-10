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

let current = null; let timer = null; let tapOff = null;
export function dismiss() { clearTimeout(timer); if (tapOff) { tapOff(); tapOff = null; } if (current) { current.remove(); current = null; } }

export function machoSay(kind, opts = {}) {
  if (!LINES[kind]) return null;
  try { if (localStorage.getItem('ringgrid.macho') === 'off') return null; } catch { /* ignore */ }
  dismiss();
  const line = opts.line || pick(LINES[kind]);
  const pose = opts.pose || pick(POSES[kind]);
  const img = new Image(); img.alt = ''; img.decoding = 'async'; img.className = 'macho-img'; img.src = ASSET(pose);
  const wrap = h('div', { class: `macho ${kind} pose-${pose}`, 'aria-hidden': 'true' }, h('div', { class: 'macho-fig' }, img), h('div', { class: 'macho-bubble' }, h('span', null, line)));
  const show = () => {
    if (wrap.isConnected) return;
    const vw = (window.visualViewport ? window.visualViewport.width : innerWidth);
    const sz = Math.round(Math.min(Math.max(vw * 0.74, 200), 400)); // big, scaled to the screen
    const w = Math.min(vw, Math.round(sz * 1.45));
    const low = emptiest(w, Math.round(sz * 0.66), true); // standing on the bottom edge
    const mid = emptiest(w, Math.round(sz * 0.95)); // leaning out of a side edge, anywhere down the screen
    const side = low.score <= mid.score - 0.1 || (Math.abs(low.score - mid.score) < 0.1 && Math.random() < 0.5);
    const spot = side ? low : mid; const mode = side ? 'low' : 'side';
    wrap.style.setProperty('--sz', `${sz}px`); wrap.style.width = `${w}px`;
    wrap.classList.add(mode, spot.side === 'left' ? 'from-left' : 'from-right'); wrap.style[spot.side] = '0';
    if (mode === 'side') wrap.style.top = `${Math.round(spot.y)}px`;
    document.body.append(wrap); current = wrap;
    const bye = () => { if (!wrap.isConnected || wrap.classList.contains('bye')) return; clearTimeout(timer); wrap.classList.add('bye'); timer = setTimeout(dismiss, 500); };
    timer = setTimeout(bye, opts.ms || 7000);
    const arm = setTimeout(() => document.addEventListener('pointerdown', bye, true), 350); // a tap anywhere slides him out (the tap still works normally)
    tapOff = () => { clearTimeout(arm); document.removeEventListener('pointerdown', bye, true); };
  };
  img.addEventListener('load', show, { once: true });
  img.addEventListener('error', () => {}, { once: true }); // no picture, no callout
  return wrap;
}
