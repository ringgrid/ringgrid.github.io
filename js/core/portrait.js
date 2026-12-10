// Headshot slot with a clean monogram fallback (no image URL, or the image fails to load).
import { h } from './dom.js';
import { hashString } from './daily.js';
import { norm, withinOneEdit } from './match.js';

// Auto portraits: data/portraits.json maps a normalized wrestler name to an upload.wikimedia.org image.
// An item's own imageUrl always wins; the map fills in when it is blank.
let MAP = {};
export const setPortraits = (m) => { MAP = m && typeof m === 'object' ? m : {}; };
// Any wrestler we have a picture entry for counts as a known name (used so a real wrestler that just doesn't fit a board is "wrong", not "not recognised").
export function rosterName(text) {
  const t = norm(text || '');
  if (!t) return '';
  let key = MAP[t] !== undefined ? t : '';
  if (!key && t.length >= 6) key = Object.keys(MAP).find((k) => k.length >= 6 && withinOneEdit(k, t)) || '';
  return key ? key.replace(/\b\w/g, (c) => c.toUpperCase()) : '';
}
// Photo folders (portraits, portraits-2 ...) sit at the site root: any old "img/" prefix is dropped, so it never gets in the way.
export const cleanSrc = (u) => String(u || '').replace(/^(\.\/)?img\//, '');
export const imageFor = (name, url) => cleanSrc(isImageUrl(url) ? url : (MAP[norm(name || '')] || ''));

export function monogram(name) {
  const parts = String(name || '').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export const isImageUrl = (u) => typeof u === 'string' && /^(https:\/\/|\.{0,2}\/?[\w\-./]+\.(png|jpe?g|webp|gif|svg)(\?|$))/i.test(u.trim());

export function portrait(item, cls = '') {
  if (item.kind === 'thing' && !imageFor(item.name, item.imageUrl)) return null; // finishers, moves and other non-wrestlers: no letter circle
  const hue = hashString(String(item.name || '')) % 360;
  const box = h('div', { class: `portrait ${cls}`.trim(), style: `--hue:${hue}`, 'aria-hidden': 'true' }, h('span', { class: 'mono' }, monogram(item.name)));
  const src = imageFor(item.name, item.imageUrl);
  if (src) {
    const img = h('img', { src, alt: '', loading: item.eager ? 'eager' : 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove()); // no picture: the letter badge stays (wrestlers only)
    img.addEventListener('load', () => box.classList.add('has-img')); // hide the letter badge once the picture is in
    box.append(img);
  }
  return box;
}
