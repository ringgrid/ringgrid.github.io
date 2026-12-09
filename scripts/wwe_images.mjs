// Saves the headshots to your own site folder so the games never depend on wwe.com at play time.
//   npm run wwe:images          current superstars only (about 200 pictures)
//   npm run wwe:images -- --all everyone in data/wwe_superstars.json (Hall of Fame, alumni... about 75 MB)
// Safe to re-run: pictures found in ANY img/portraits* folder are kept, only missing ones are downloaded.
// New pictures go into folders of 90 (img/portraits-3, img/portraits-4 ...) so each folder fits one GitHub upload.
// Finally data/portraits.json is pointed at wherever each picture actually lives.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';

const ROOT = new URL('../', import.meta.url);
const BATCH = 90;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fileName = (slug) => `${String(slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.png`;
export const urlPath = (folder, slug) => `img/${encodeURIComponent(folder).replace(/%2F/g, '/')}/${fileName(slug)}`; // spaces become %20
export const wanted = (people, all = false) => people.filter((p) => p.image && (all || (p.groups || []).includes('Current Superstars') || (p.brands || []).length));
export const isPortraitFolder = (name) => /^portraits/i.test(name);
// Next folder with room: portraits-3, portraits-4 ... (counts = folder name -> files already inside)
export function pickBatchFolder(counts) {
  for (let n = 3; n < 200; n++) { const f = `portraits-${n}`; if ((counts[f] || 0) < BATCH) return f; }
  return 'portraits-200';
}
// found = Map slug -> site path where the picture really is. Swap every map entry that pointed at the wwe.com link or at a guessed path.
export function rewriteMap(map, people, found) {
  const swap = new Map();
  for (const p of people) { const real = found.get(p.slug); if (!real) continue; if (p.image) swap.set(p.image, real); swap.set(`img/portraits/${fileName(p.slug)}`, real); }
  const out = {}; let changed = 0;
  for (const [k, v] of Object.entries(map)) { if (swap.has(v) && swap.get(v) !== v) { out[k] = swap.get(v); changed++; } else out[k] = v; }
  return { map: out, changed };
}
// Makes every wrestler findable: the game looks a name up as norm(name) (leading "The " dropped), and every entry must point at a file that really exists.
export function rebuildMap(map, people, found) {
  const out = { ...map }; let changed = 0; const base = (v) => decodeURIComponent(v).split('/').pop().replace(/\.(png|jpe?g|webp)$/i, '');
  const set = (k, v) => { if (out[k] !== v) { out[k] = v; changed++; } };
  for (const p of people) { const real = found.get(p.slug); if (!real) continue; set(norm(p.name), real); set(norm(p.slug.replace(/-/g, ' ')), real); }
  for (const [k, v] of Object.entries(out)) { const real = /^https?:/.test(v) ? null : found.get(base(v)); if (real && real !== v) set(k, real); }
  return { map: out, changed };
}
function scan() { // slug -> path for every picture already on disk, plus per-folder counts
  const found = new Map(); const counts = {}; const imgDir = new URL('img/', ROOT);
  if (!fs.existsSync(imgDir)) return { found, counts };
  for (const d of fs.readdirSync(imgDir, { withFileTypes: true })) {
    if (!d.isDirectory() || !isPortraitFolder(d.name)) continue;
    const files = fs.readdirSync(new URL(`img/${d.name}/`, ROOT)).filter((f) => /\.png$/i.test(f)); counts[d.name] = files.length;
    for (const f of files) { const slug = f.replace(/\.png$/i, ''); if (!found.has(slug)) found.set(slug, urlPath(d.name, slug)); }
  }
  return { found, counts };
}
async function main() {
  const all = process.argv.includes('--all');
  const people = JSON.parse(fs.readFileSync(new URL('data/wwe_superstars.json', ROOT), 'utf8'));
  const fixOnly = process.argv.includes('--fix-only');
  const { found, counts } = scan(); const list = fixOnly ? [] : wanted(people, all); let got = 0; const failed = [];
  for (const p of list) {
    if (found.has(p.slug)) continue;
    const folder = pickBatchFolder(counts); fs.mkdirSync(new URL(`img/${folder}/`, ROOT), { recursive: true });
    try {
      const r = await fetch(p.image, { headers: { 'user-agent': 'Mozilla/5.0 (RingGrid fan project)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      fs.writeFileSync(new URL(`img/${folder}/${fileName(p.slug)}`, ROOT), Buffer.from(await r.arrayBuffer()));
      counts[folder] = (counts[folder] || 0) + 1; found.set(p.slug, urlPath(folder, p.slug)); got++;
      if (got % 20 === 0) process.stdout.write(`saved ${got} / ${list.length}\r`);
    } catch (e) { failed.push(`${p.name} (${e.message})`); }
    await sleep(350);
  }
  const pf = new URL('data/portraits.json', ROOT); const data = JSON.parse(fs.readFileSync(pf, 'utf8'));
  const r1 = rewriteMap(data.map, people, found); const { map, changed: c2 } = rebuildMap(r1.map, people, found); const changed = r1.changed + c2;
  fs.writeFileSync(pf, JSON.stringify({ ...data, map }));
  console.log(`\n${list.length} wanted | ${got} newly saved | ${found.size} on disk | ${changed} portrait entries repointed | ${failed.length} failed`);
  console.log('Folders:', Object.fromEntries(Object.entries(counts)));
  if (failed.length) console.log('Failed:', failed.slice(0, 15).join('; '));
}
if (process.argv[1]?.endsWith('wwe_images.mjs')) main();
