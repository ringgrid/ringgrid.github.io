// Saves the headshots to your own site folder so the games never depend on wwe.com at play time.
//   npm run wwe:images          current superstars only (about 200 pictures, ~20 MB)
//   npm run wwe:images -- --all everyone in data/wwe_superstars.json (~75 MB)
// Safe to re-run: files that already exist are skipped. It then points data/portraits.json at the saved copies.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('../', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const localName = (slug) => `img/portraits/${String(slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.png`;
export const wanted = (people, all = false) => people.filter((p) => p.image && (all || (p.groups || []).includes('Current Superstars') || (p.brands || []).length));
// Swap every map entry that used a person's wwe.com link for the saved copy. `have` = set of slugs whose file exists.
export function rewriteMap(map, people, have) {
  const swap = new Map(people.filter((p) => p.image && have.has(p.slug)).map((p) => [p.image, localName(p.slug)]));
  const out = {}; let changed = 0;
  for (const [k, v] of Object.entries(map)) { if (swap.has(v)) { out[k] = swap.get(v); changed++; } else out[k] = v; }
  return { map: out, changed };
}
async function main() {
  const all = process.argv.includes('--all');
  const people = JSON.parse(fs.readFileSync(new URL('data/wwe_superstars.json', ROOT), 'utf8'));
  const list = wanted(people, all); const have = new Set(); let got = 0, failed = [];
  fs.mkdirSync(new URL('img/portraits/', ROOT), { recursive: true });
  for (const p of list) {
    const file = new URL(localName(p.slug), ROOT);
    if (fs.existsSync(file) && fs.statSync(file).size > 500) { have.add(p.slug); continue; }
    try {
      const r = await fetch(p.image, { headers: { 'user-agent': 'Mozilla/5.0 (RingGrid fan project)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); have.add(p.slug); got++;
      if (got % 20 === 0) process.stdout.write(`saved ${got}\r`);
    } catch (e) { failed.push(`${p.name} (${e.message})`); }
    await sleep(350);
  }
  const pf = new URL('data/portraits.json', ROOT); const data = JSON.parse(fs.readFileSync(pf, 'utf8'));
  const { map, changed } = rewriteMap(data.map, people, have);
  fs.writeFileSync(pf, JSON.stringify({ ...data, map }));
  console.log(`\n${list.length} wanted | ${got} newly saved | ${have.size} on disk | ${changed} portrait entries now point at your own copies | ${failed.length} failed`);
  if (failed.length) console.log('Failed:', failed.slice(0, 15).join('; '));
}
if (process.argv[1]?.endsWith('wwe_images.mjs')) main();
