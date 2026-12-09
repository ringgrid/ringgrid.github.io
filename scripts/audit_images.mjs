// Counts every wrestler and every picture and checks they line up.  npm run audit:images
// People = data/wwe_superstars.json + data/roster.json (no duplicates). A picture counts only if the file really exists in img/portraits*.
// Writes data/image_audit.json (short lists of who is missing) so scripts/fill_images.mjs knows who to look for.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';
const ROOT = new URL('../', import.meta.url);
const key = (s) => norm(String(s).replace(/-/g, ' '));
export function audit(people, map, onDisk) {
  const seen = new Map();
  for (const p of people) { const k = key(p.name); if (!seen.has(k)) seen.set(k, p.name); }
  const local = [], remote = [], broken = [], none = []; const used = new Set();
  for (const [k, name] of seen) {
    const v = map[k] || map[norm(name)];
    if (!v) none.push(name);
    else if (/^https?:/.test(v)) remote.push(name);
    else { const path = decodeURIComponent(v); if (onDisk.has(path)) { local.push(name); used.add(path); } else broken.push(name); }
  }
  const orphans = [...onDisk].filter((f) => !used.has(f));
  return { people: seen.size, local, remote, broken, none, files: onDisk.size, orphans, ok: local.length === seen.size };
}
function disk() {
  const out = new Set(); const dir = new URL('img/', ROOT);
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) if (d.isDirectory() && /^portraits/i.test(d.name)) for (const f of fs.readdirSync(new URL(`img/${d.name}/`, ROOT))) if (/\.(png|jpe?g|webp)$/i.test(f)) out.add(`img/${d.name}/${f}`);
  return out;
}
export function loadPeople() {
  const sup = JSON.parse(fs.readFileSync(new URL('data/wwe_superstars.json', ROOT), 'utf8'));
  const ros = JSON.parse(fs.readFileSync(new URL('data/roster.json', ROOT), 'utf8')).people;
  return [...sup, ...ros];
}
function main() {
  const map = JSON.parse(fs.readFileSync(new URL('data/portraits.json', ROOT), 'utf8')).map;
  const r = audit(loadPeople(), map, disk());
  fs.writeFileSync(new URL('data/image_audit.json', ROOT), JSON.stringify({ people: r.people, files: r.files, local: r.local.length, remote: r.remote, broken: r.broken, none: r.none, orphans: r.orphans }, null, 1));
  console.log(`Wrestlers: ${r.people} | Pictures saved on the site: ${r.local.length} | Still only on wwe.com: ${r.remote.length} | Missing file: ${r.broken.length} | No picture at all: ${r.none.length} | Extra files not used: ${r.orphans.length}`);
  console.log(r.ok ? 'PASS: every wrestler has a saved picture.' : `NOT YET: ${r.people - r.local.length} wrestlers still need a picture. Run: npm run wwe:images -- --all   then: npm run images:fill`);
}
if (process.argv[1]?.endsWith('audit_images.mjs')) main();
