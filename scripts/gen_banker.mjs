// Builds fresh Deal or No Deal puzzles (one per day) from data/roster.json.  npm run banker [-- 90]
// Same date -> same board for everyone (seeded). Top names stay near the top but jitter, and the pool is a different weighted draw every day.
// A duo is ANY two people on TV (not a real team); its projection is the sum of the two singles. Mixed = one man + one woman.
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
export const KEY = { appearance: 2, promo: 1.5, finisher: 2, win: 5, titleDefense: 6, titleWin: 10, loss: -2 };
export const r1 = (x) => Math.round(x * 10) / 10;
export function rng(seed) { let h = 1779033703 ^ seed.length; for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export const scoreBox = (b) => b.appearances * KEY.appearance + b.promos * KEY.promo + b.finishers * KEY.finisher + b.wins * KEY.win + b.titleDefenses * KEY.titleDefense + b.titleWins * KEY.titleWin + b.losses * KEY.loss;
function drawBox(p, R) { // sample weekly TV box score that roughly follows the projection
  const k = p.base / 14; const n = (m) => Math.max(0, Math.round(m * (0.4 + R() * 1.2)));
  const b = { appearances: Math.max(1, n(1 + k * 1.6)), promos: n(k * 1.6), finishers: n(k), wins: n(k * 1.8), titleDefenses: p.base >= 20 ? n(0.8) : 0, titleWins: p.base >= 20 && R() < 0.1 ? 1 : 0, losses: R() < 0.3 ? 1 : 0 };
  return { [p.brand === 'NXT' || R() < 0.15 ? 'NXT' : p.brand]: b };
}
const mergeBox = (a, b) => { const o = JSON.parse(JSON.stringify(a)); for (const [s, v] of Object.entries(b)) { o[s] = o[s] || Object.fromEntries(Object.keys(v).map((x) => [x, 0])); for (const x of Object.keys(v)) o[s][x] += v[x]; } return o; };
const actual = (box) => r1(Object.values(box).reduce((s, b) => s + scoreBox(b), 0));
const pick = (list, n, R, w) => { const pool = list.map((p) => ({ p, k: Math.pow(R(), 1 / w(p)) })).sort((a, b) => b.k - a.k); return pool.slice(0, n).map((x) => x.p); };
const uniq = (arr) => { const seen = new Set(); for (const w of arr) { while (seen.has(w.weeklyFantasyPts)) w.weeklyFantasyPts = r1(w.weeklyFantasyPts + 0.1); seen.add(w.weeklyFantasyPts); } return arr; };

export function generate(date, people, n = 1) {
  const R = rng(`bb-${date}`);
  const today = new Map(); // this day's projection per person: base +-22% with one decimal, so order shuffles a little
  // Tiers keep the stars on top and the bench at the bottom; inside a tier the order is random every day.
  const band = (b) => (b >= 18 ? [20, 31] : b >= 9 ? [9, 20] : [1, 9]);
  const proj = (p) => { if (!today.has(p.name)) { const [lo, hi] = band(p.base); const v = r1(lo + R() * (hi - lo)); today.set(p.name, { ...p, proj: v, box: drawBox({ ...p, base: v * 0.95 }, R) }); } return today.get(p.name); };
  people.forEach(proj);
  const sing = (p) => { const t = today.get(p.name); return { id: slug(p.name), name: p.name, members: [p.name], brand: p.brand, weeklyFantasyPts: t.proj, box: t.box, actualPts: actual(t.box) }; };
  const duo = (a, b) => { const x = today.get(a.name), y = today.get(b.name); const box = mergeBox(x.box, y.box); const brands = [...new Set([a.brand, b.brand])]; return { id: `${slug(a.name)}-${slug(b.name)}`, name: `${a.name} & ${b.name}`, members: [a.name, b.name], brand: brands.join('/'), weeklyFantasyPts: r1(x.proj + y.proj), box, actualPts: actual(box) }; };
  const wt = (p) => Math.pow(p.base, 1.4); // top names are far more likely to appear
  const singles = (gender) => { const g = people.filter((p) => p.gender === gender); const pool = pick(g, 12, R, wt); const rest = g.filter((p) => !pool.includes(p)); const off = pick(rest, 6, R, wt); return { pool: uniq(pool.map(sing)), bankerOffers: uniq(off.map(sing)) }; };
  const duos = (gA, gB) => { const A = people.filter((p) => p.gender === gA), B = people.filter((p) => p.gender === gB); const same = gA === gB;
    const pairs = [];
    if (same) { const src = pick(A, 44, R, wt).sort(() => R() - 0.5); for (let i = 0; i < 22; i++) pairs.push(duo(src[2 * i], src[2 * i + 1])); }
    else { const pa = pick(A, 22, R, wt).sort(() => R() - 0.5), pb = pick(B, 22, R, wt).sort(() => R() - 0.5); for (let i = 0; i < 22; i++) pairs.push(duo(pa[i], pb[i])); }
    return { pool: uniq(pairs.slice(0, 16)), bankerOffers: uniq(pairs.slice(16)) }; };
  const stages = [
    { stageId: 'mens_singles', label: "Stage 1: Men's Singles", kind: 'single', ...singles('M') },
    { stageId: 'womens_singles', label: "Stage 2: Women's Singles", kind: 'single', ...singles('F') },
    { stageId: 'mens_duo', label: "Stage 3: Men's Tag / Duo", kind: 'duo', ...duos('M', 'M') },
    { stageId: 'mixed_duo', label: 'Stage 4: Mixed Tag / Duo', kind: 'duo', ...duos('M', 'F') }];
  return { id: `bb-${date}`, date, title: "Daily TV Fantasy: Deal or No Deal", stages, scoringKey: { ...KEY }, boxScoreSource: 'Projections and box scores are SAMPLE numbers generated from data/roster.json; swap in real stats when you have them.' };
}
export const addDays = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function main() {
  const days = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) || 60);
  const people = JSON.parse(fs.readFileSync(new URL('data/roster.json', ROOT), 'utf8')).people;
  const pf = new URL('data/puzzles.json', ROOT); const all = JSON.parse(fs.readFileSync(pf, 'utf8'));
  const start = '2026-12-06'; all.bankers_board = Array.from({ length: days }, (_, i) => generate(addDays(start, i), people));
  fs.writeFileSync(pf, JSON.stringify(all)); console.log(`wrote ${days} Deal or No Deal days from ${start}`);
}
if (process.argv[1]?.endsWith('gen_banker.mjs')) main();
