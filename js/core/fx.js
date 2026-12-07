// Small celebration effects shared by the games. Both respect "reduce motion".
import { h } from './dom.js';

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pyro: a burst of sparks from the middle of `host` (host should be position:relative).
export function pyro(host, count = 36) {
  if (calm()) return;
  const box = h('div', { class: 'pyro', 'aria-hidden': 'true' });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2; const d = 90 + Math.random() * 110;
    box.append(h('i', { style: `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--h:${Math.floor(Math.random() * 60) + 10};--dl:${Math.random() * 0.25}s` }));
  }
  host.append(box); setTimeout(() => box.remove(), 1800);
}

// Ring flash: a gold ring that sweeps across `host`.
export function ringFlash(host) {
  if (calm()) return;
  const r = h('div', { class: 'ring-flash', 'aria-hidden': 'true' });
  host.append(r); setTimeout(() => r.remove(), 900);
}

export const MILESTONES = [5, 10, 15, 20];
export const isMilestone = (streak) => MILESTONES.includes(streak);
