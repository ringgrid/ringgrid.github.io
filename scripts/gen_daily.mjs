// Pre-generates ~5 weeks of dated daily puzzles (from launch day) for the modes that had a single puzzle or a short list.
// It only re-mixes data that is already verified (it never invents facts): Grid changes its row/column categories, Higher/Lower and Score Target
// draw different matchups/targets from the verified stat table, Golf picks a different 5 holes, Name That Theme gets one dated puzzle per day,
// and Keep/Cut, Blind Auction and Guess the Wrestler are dated in rotation.
// Run: node scripts/gen_daily.mjs [startIso] [days]. Safe to re-run. Brand-new facts (more stat tables, ladders) come from the full facts run.
import fs from 'node:fs';
import { seededShuffle, hashString, mulberry32 } from '../js/core/daily.js';

const P = 'data/puzzles.json'; const d = JSON.parse(fs.readFileSync(P, 'utf8'));
const START = process.argv[2] || '2026-12-06'; const DAYS = Number(process.argv[3]) || 35;
const dates = Array.from({ length: DAYS }, (_, i) => { const x = new Date(`${START}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + i); return x.toISOString().slice(0, 10); });
const rnd = (seed) => mulberry32(hashString(seed));
const baseOf = (list) => list.filter((p) => !/-d\d{4}-/.test(p.id) && !/-r\d+$/.test(p.id)); // keep the hand-made originals, drop earlier generated copies

// ---- Grid: a different 3x3 of categories every day (all 20 row/column splits, every cell has at least 3 correct names) ----
{
  const base = baseOf(d.draft_grid)[0]; const cats = [...base.rows, ...base.cols];
  const combos = []; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) { if (a === 0) combos.push([a, b, c]); } // fix cat 0 in the rows so each split appears once
  const ok = (rows, cols) => rows.every((r) => cols.every((c) => base.pool.filter((e) => e.tags.includes(r.tag) && e.tags.includes(c.tag)).length >= 3));
  const valid = combos.map(([a, b, c]) => { const rows = [a, b, c].map((i) => cats[i]); const cols = [0, 1, 2, 3, 4, 5].filter((i) => ![a, b, c].includes(i)).map((i) => cats[i]); return { rows, cols }; }).filter((x) => ok(x.rows, x.cols));
  const order = seededShuffle(valid.map((_, i) => i), 'grid-days');
  const out = dates.map((date, i) => { const v = valid[order[i % valid.length]]; const rows = seededShuffle(v.rows, `${date}r`); const cols = seededShuffle(v.cols, `${date}c`);
    return { ...base, id: `dg-3x3-d${date}`, date, title: `3x3 Grid: ${rows.map((r) => r.tag).join(' / ')} vs ${cols.map((r) => r.tag).join(' / ')}`, rows, cols }; });
  d.draft_grid = [base, ...out];
  console.log(`grid: ${valid.length} valid category splits, ${out.length} days`);
}

// ---- Higher or Lower: each day uses a seeded subset of the verified contenders (the game shuffles by id too) ----
{
  const base = baseOf(d.higher_lower)[0];
  d.higher_lower = [base, ...dates.map((date, i) => { const r = rnd(`hl${date}`); const pick = seededShuffle(base.contenders, `hlsub${date}`).slice(0, 14);
    return { ...base, id: `hl-d${date}`, date, title: base.title, contenders: pick }; })];
}

// ---- Score Target: a fresh reachable target each day from a random 8-name subset ----
{
  const base = baseOf(d.score_target)[0];
  const out = dates.map((date, i) => { const sub = seededShuffle(base.pool, `st${date}`).slice(0, 8); const slots = i % 5 === 4 ? 4 : 3; const r = rnd(`stt${date}`);
    const combos = []; const walk = (start, pick, sum) => { if (pick === slots) { combos.push(sum); return; } for (let k = start; k < sub.length; k++) walk(k + 1, pick + 1, sum + sub[k].value); };
    walk(0, 0, 0); const sums = [...new Set(combos)].filter((x) => x >= 20).sort((a, b) => a - b); const target = sums[Math.floor(r() * sums.length)] || sums[0] || 30;
    return { ...base, id: `st-d${date}`, date, title: `Hit ${target} ${base.statLabel ? base.statLabel.replace(/^world title reigns$/, 'World Title Reigns') : ''}`.trim(), target, slots, pool: sub }; });
  d.score_target = [base, ...out];
}

// ---- Golf: 5 of the verified holes in a different order/selection each day ----
{
  const base = baseOf(d.ring_golf)[0];
  d.ring_golf = [base, ...dates.map((date) => { const holes = seededShuffle(base.holes, `golf${date}`).slice(0, 5).map((h, i) => ({ ...h, hole: i + 1 })); return { ...base, id: `rg-d${date}`, date, holes }; })];
}

// ---- Name That Theme: one dated puzzle per day (the song for each tier is seeded by the puzzle id) ----
{
  const base = d.name_that_theme.filter((p) => /^ntt-\d{3}$/.test(p.id)).slice(0, 1)[0] || d.name_that_theme[0];
  d.name_that_theme = dates.map((date, i) => ({ ...base, id: `ntt-${String(i + 1).padStart(3, '0')}`, date }));
}

// ---- Rotating hand-made sets: date them in order so each day is deliberate (more sets need new facts) ----
for (const key of ['keep_cut', 'auction_build', 'two_column_sort']) {
  const base = baseOf(d[key]); const out = dates.map((date, i) => ({ ...base[i % base.length], id: i < base.length ? base[i].id : `${base[i % base.length].id}-r${Math.floor(i / base.length)}`, date }));
  d[key] = out; console.log(`${key}: ${base.length} originals rotate over ${DAYS} days (repeats every ${base.length}); needs more content`);
}
fs.writeFileSync(P, JSON.stringify(d));
console.log('days', dates[0], '→', dates[dates.length - 1]);
