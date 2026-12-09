// First, small fact pull so you can check the data before we pull everything.  npm run facts:probe
// Pulls 5 wrestlers (Wikidata + Wikipedia page views) and ONE event (WrestleMania 40 results). Writes data/facts_sample.json and prints a short summary.
// Run on your PC (Node 18+). Needs internet. Nothing is changed on the site.
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url);
const UA = { 'user-agent': 'RingGridFanProject/1.0 (free wrestling quiz; https://ringgrid.github.io; contact mja29 via github)', 'api-user-agent': 'RingGridFanProject/1.0' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One request at a time, at least 1.2 s apart; when a site says "slow down" (429) it waits as long as it asks and tries again.
let last = 0;
async function get(u) {
  for (let i = 0; i < 6; i++) {
    const wait = last + 1200 - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now(); const r = await fetch(u, { headers: UA });
    if (r.status !== 429 && r.status !== 503) return r;
    const ra = Number(r.headers.get('retry-after')); await sleep((ra > 0 ? ra : 10 * (i + 1)) * 1000);
  }
  throw new Error(`still rate limited: ${u}`);
}
const J = async (u) => { const r = await get(u); if (!r.ok) throw new Error(`HTTP ${r.status} ${u}`); return r.json(); };
const W = 'https://en.wikipedia.org/w/api.php?format=json&';
const WIKIDATA = 'https://www.wikidata.org/w/api.php?format=json&';
const claim = (e, p) => (e.claims?.[p] || []).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
const year = (t) => (t?.time ? Number(t.time.slice(1, 5)) : null);
async function labels(ids) {
  if (!ids.length) return {};
  const j = await J(`${WIKIDATA}action=wbgetentities&ids=${ids.join('|')}&props=labels&languages=en`);
  return Object.fromEntries(Object.entries(j.entities).map(([k, v]) => [k, v.labels?.en?.value || k]));
}
export async function wrestlerFacts(name) {
  // Search, then take the first hit whose one-line description says wrestler (so "Cody Rhodes" is the man, not the tag team).
  const s = await J(`${W}action=query&generator=search&gsrsearch=${encodeURIComponent(name + ' professional wrestler')}&gsrlimit=6&prop=pageprops&ppprop=wikibase-shortdesc|wikibase_item`);
  const hits = Object.values(s.query?.pages || {}).sort((x, y) => x.index - y.index);
  const pick = hits.find((h) => /wrestl|manager|announcer/i.test(h.pageprops?.['wikibase-shortdesc'] || '') && !/tag team|stable|faction/i.test(h.pageprops?.['wikibase-shortdesc'] || '')) || hits[0];
  if (!pick) return { name, error: 'no Wikipedia page' };
  const title = pick.title; const qid = pick.pageprops?.wikibase_item; const sum = { description: pick.pageprops?.['wikibase-shortdesc'] };
  if (!qid) return { name, wikipedia: title, error: 'no Wikidata item' };
  const e = (await J(`${WIKIDATA}action=wbgetentities&ids=${qid}&props=claims|sitelinks&languages=en`)).entities[qid];
  const ids = [...claim(e, 'P19'), ...claim(e, 'P27')].map((v) => v.id); const lab = await labels(ids);
  let views = null;
  try { const v = await J(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title.replace(/ /g, '_'))}/monthly/20250101/20251201`); views = v.items.reduce((a, x) => a + x.views, 0); } catch { /* page views are optional */ }
  const h = claim(e, 'P2048')[0]; const b = claim(e, 'P569')[0];
  return { name, wikipedia: title, qid, description: sum.description || null, born: b ? b.time.slice(1, 11) : null, birthPlace: claim(e, 'P19')[0] ? lab[claim(e, 'P19')[0].id] : null, country: claim(e, 'P27')[0] ? lab[claim(e, 'P27')[0].id] : null,
    heightCm: h ? Math.round(Number(h.amount) * (/Q11573\b/.test(h.unit || '') ? 100 : /Q174728\b/.test(h.unit || '') ? 1 : 100)) : null, debutYear: year(claim(e, 'P2031')[0]), languages: Object.keys(e.sitelinks || {}).length, views2025: views, source: `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}` };
}
const strip = (h) => h.replace(/<sup[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// Match rows from the "Results" table of an event page: "A (c) defeated B (stipulation)".
export function parseResults(html) {
  const out = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => strip(c[1]));
    const text = cells.find((c) => / defeated | def\. /.test(c)); if (!text) continue;
    const m = text.match(/^(.*?)\s+(?:defeated|def\.)\s+(.*?)(?:\s+\((?:by|via)\b.*)?$/); if (!m) continue;
    out.push({ winner: m[1].replace(/\s*\(c\)/g, '').trim(), loser: m[2].replace(/\s*\(c\)/g, '').replace(/\s*\(.*$/, '').replace(/\s+(?:by|via)\s+.*$/i, '').trim(), titleMatch: /\(c\)/.test(text), raw: text.slice(0, 160) });
  }
  return out;
}
export async function eventFacts(title) {
  const j = await J(`${W}action=parse&page=${encodeURIComponent(title)}&prop=text&disabletoc=1`);
  const matches = parseResults(j.parse.text['*']);
  return { event: title, source: `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}`, matchCount: matches.length, mainEvent: matches.at(-1) || null, matches };
}
async function main() {
  const names = ['Cody Rhodes', 'Rhea Ripley', 'Bret Hart', 'Roman Reigns', 'Jey Uso']; const wrestlers = [];
  for (const n of names) { try { wrestlers.push(await wrestlerFacts(n)); } catch (e) { wrestlers.push({ name: n, error: e.message }); } }
  let event; try { event = await eventFacts('WrestleMania 40'); } catch (e) { event = { error: e.message }; }
  fs.writeFileSync(new URL('data/facts_sample.json', ROOT), JSON.stringify({ wrestlers, event }, null, 1));
  for (const w of wrestlers) console.log(w.error ? `${w.name}: ${w.error}` : `${w.name}: born ${w.born} in ${w.birthPlace}, ${w.country}; ${w.heightCm} cm; debut ${w.debutYear}; ${w.languages} languages; ${w.views2025} views in 2025`);
  console.log(event.error ? `Event: ${event.error}` : `${event.event}: ${event.matchCount} matches found. Main event: ${event.mainEvent?.winner} def. ${event.mainEvent?.loser}`);
  console.log('Full result saved in data/facts_sample.json. Send me that file if anything looks wrong.');
}
if (process.argv[1]?.endsWith('facts_probe.mjs')) main();
