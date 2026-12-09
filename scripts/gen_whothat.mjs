// Builds one "Who's That Wrestler?" puzzle per day (5 rounds, easy to hard) from data/roster.json.  npm run whothat [-- DAYS]
import fs from 'node:fs';
import { rng, addDays } from './gen_banker.mjs';
const ROOT = new URL('../', import.meta.url);
export function generate(date, people) {
  const R = rng(`wt-${date}`); const sorted = [...people].sort((a, b) => b.base - a.base);
  const lastCount = {}; for (const p of people) { const l = p.name.split(' ').pop().toLowerCase(); lastCount[l] = (lastCount[l] || 0) + 1; }
  const tiers = [sorted.slice(0, 20), sorted.slice(10, 45), sorted.slice(25, 70), sorted.slice(40, 90), sorted.slice(50)]; // round 1 is a star, round 5 is a deep cut
  const used = new Set(); const rounds = [];
  for (const t of tiers) { const c = t.filter((x) => !used.has(x.name)); const x = c[Math.floor(R() * c.length)]; used.add(x.name);
    const last = x.name.split(' ').pop(); const aliases = x.name.includes(' ') && last.length >= 4 && lastCount[last.toLowerCase()] === 1 ? [last] : [];
    rounds.push({ answer: x.name, aliases, brand: x.brand }); }
  return { id: `wt-${date}`, date, title: "Who's That Wrestler?", rounds };
}
function main() {
  const days = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) || 90);
  const people = JSON.parse(fs.readFileSync(new URL('data/roster.json', ROOT), 'utf8')).people;
  const pf = new URL('data/puzzles.json', ROOT); const all = JSON.parse(fs.readFileSync(pf, 'utf8'));
  all.who_that = Array.from({ length: days }, (_, i) => generate(addDays('2026-12-06', i), people)); delete all.top5_countdown;
  fs.writeFileSync(pf, JSON.stringify(all)); console.log(`wrote ${days} Who's That Wrestler days`);
}
if (process.argv[1]?.endsWith('gen_whothat.mjs')) main();
