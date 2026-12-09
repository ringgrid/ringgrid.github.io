// Finds free pictures (Wikimedia Commons, via Wikidata) for wrestlers that wwe.com has no picture of.  npm run images:fill
// Run AFTER npm run wwe:images -- --all. Saves into folders of 90 (portraits-N), updates data/portraits.json and writes data/image_credits.json (artist + licence).
import fs from 'node:fs';
import { audit, loadPeople } from './audit_images.mjs';
import { pickBatchFolder, fileName } from './wwe_images.mjs';
import { norm } from '../js/core/match.js';
const ROOT = new URL('../', import.meta.url);
const UA = { 'user-agent': 'RingGridFanProject/1.0 (free wrestling quiz; contact via github.com/ringgrid)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { for (let i = 0; i < 5; i++) { const r = await fetch(u, { headers: UA }); if (r.status !== 429) return r; await sleep(3000 * (i + 1)); } throw new Error('rate limited, try again later'); }; // waits and retries when the site says slow down
const J = async (u) => { const r = await get(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
async function commonsFile(name) {
  const s = await J(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&limit=5&format=json&origin=*`);
  for (const hit of s.search || []) {
    if (!/wrestl/i.test(hit.description || '')) continue; // only accept a wrestler, never a namesake
    const e = await J(`https://www.wikidata.org/wiki/Special:EntityData/${hit.id}.json`);
    const f = e.entities?.[hit.id]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value; if (f) return f;
  }
  return null;
}
async function credit(file) {
  const j = await J(`https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(file)}&prop=imageinfo&iiprop=extmetadata&format=json&origin=*`);
  const m = Object.values(j.query.pages)[0]?.imageinfo?.[0]?.extmetadata || {};
  const strip = (t) => String(t || '').replace(/<[^>]+>/g, '').trim();
  return { artist: strip(m.Artist?.value), license: strip(m.LicenseShortName?.value), page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}` };
}
async function main() {
  const pf = new URL('data/portraits.json', ROOT); const data = JSON.parse(fs.readFileSync(pf, 'utf8'));
  const disk = new Set(); const counts = {};
  for (const d of fs.readdirSync(new URL('img/', ROOT), { withFileTypes: true })) if (d.isDirectory() && /^portraits/i.test(d.name)) { const fl = fs.readdirSync(new URL(`img/${d.name}/`, ROOT)); counts[d.name] = fl.length; fl.forEach((f) => disk.add(`img/${d.name}/${f}`)); }
  const r = audit(loadPeople(), data.map, disk); const todo = [...r.none, ...r.broken, ...r.remote];
  const cf = new URL('data/image_credits.json', ROOT); const credits = fs.existsSync(cf) ? JSON.parse(fs.readFileSync(cf, 'utf8')) : {}; const missed = [];
  console.log(`${todo.length} wrestlers need a picture`);
  let got = 0;
  for (const name of todo) {
    try {
      const file = await commonsFile(name); if (!file) { missed.push(name); continue; }
      const folder = pickBatchFolder(counts); fs.mkdirSync(new URL(`img/${folder}/`, ROOT), { recursive: true });
      const res = await get(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=420`); if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const out = fileName(name.replace(/[^a-z0-9]+/gi, '-')).replace(/\.png$/, '.jpg');
      fs.writeFileSync(new URL(`img/${folder}/${out}`, ROOT), Buffer.from(await res.arrayBuffer()));
      counts[folder] = (counts[folder] || 0) + 1; data.map[norm(name)] = `img/${folder}/${out}`; credits[norm(name)] = await credit(file); got++;
    } catch (e) { missed.push(`${name} (${e.message})`); }
    await sleep(400);
  }
  fs.writeFileSync(pf, JSON.stringify(data)); fs.writeFileSync(cf, JSON.stringify(credits, null, 1));
  console.log(`${got} pictures added | ${missed.length} not done (no free picture found, or the site was busy; just run it again): ${missed.slice(0, 20).join('; ')}`);
  console.log('Now run: npm run audit:images');
}
main();
