// Pulls the wrestling facts every game needs, in stages. Resumable: stop any time and run again, finished work is kept in data/facts/.
//   npm run facts -- people              find every wrestler's Wikipedia page + fame (page views)         ~15 min
//   npm run facts -- infobox             birthplace, birth date, height, debut, trainer, finisher...        ~2 min
//   npm run facts -- wikidata           gender, citizenship and a second birth date to double-check the infobox   ~1 min
//   npm run facts -- titles              every championship's list of reigns (who held it, when, how long)  ~3 min
//   npm run facts -- events              every WWE event: date, venue, every match result, main event       ~20 min
//   npm run facts -- all                 all four in order
//   add  --refresh  for the weekly top-up (new events and current champions only)
//   add  --limit 5  to test with only a few.  Source: Wikipedia (CC BY-SA), credit shown on the site.
// Results live in build/facts/ (build-only: the live site never downloads it).
import fs from 'node:fs';
import { strip, wrestlerFromInfobox, parseResults, parseEventInfo, parseReigns } from './facts_lib.mjs';
const ROOT = new URL('../', import.meta.url); const DIR = new URL('build/facts/', ROOT); fs.mkdirSync(DIR, { recursive: true });
const UA = { 'user-agent': 'RingGridFanProject/1.0 (free wrestling quiz; https://ringgrid.github.io; contact mja29 via github)', 'api-user-agent': 'RingGridFanProject/1.0' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(u) { // one request at a time, 1.2 s apart; waits when told to slow down
  for (let i = 0; i < 6; i++) {
    const w = last + 1200 - Date.now(); if (w > 0) await sleep(w); last = Date.now();
    const r = await fetch(u, { headers: UA }); if (r.status !== 429 && r.status !== 503) return r;
    const ra = Number(r.headers.get('retry-after')); await sleep((ra > 0 ? ra : 10 * (i + 1)) * 1000);
  }
  throw new Error('still rate limited');
}
const J = async (u) => { const r = await get(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const WP = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&';
const load = (f, d = {}) => { try { return JSON.parse(fs.readFileSync(new URL(f, DIR), 'utf8')); } catch { return d; } };
const save = (f, o) => fs.writeFileSync(new URL(f, DIR), JSON.stringify(o));
const args = process.argv.slice(2); const stage = args.find((a) => !a.startsWith('--')) || 'all'; const li = args.indexOf('--limit'); const LIMIT = li >= 0 ? Number(args[li + 1]) : Infinity;
if (args.includes('--refresh')) { // weekly top-up: re-read title lists and this year's events, keep everything else
  const yr = String(new Date().getFullYear());
  for (const f of ['titles.json', 'event_list.json']) fs.rmSync(new URL(f, DIR), { force: true });
  const ev = load('events.json'); for (const k of Object.keys(ev)) if (k.includes(yr)) delete ev[k]; save('events.json', ev);
}
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const names = () => { const s = JSON.parse(fs.readFileSync(new URL('data/wwe_superstars.json', ROOT), 'utf8')); const r = JSON.parse(fs.readFileSync(new URL('data/roster.json', ROOT), 'utf8')).people; return [...new Map([...s, ...r].map((p) => [p.name, p])).values()].map((p) => p.name); };
const log = (...a) => console.log(...a);

async function people() {
  const db = load('people.json'); const todo = names().filter((n) => !db[n]).slice(0, LIMIT); log(`people: ${todo.length} to look up`); let k = 0;
  for (const name of todo) {
    try {
      const s = await J(`${WP}action=query&generator=search&gsrsearch=${encodeURIComponent(name + ' professional wrestler')}&gsrlimit=6&prop=pageprops&ppprop=wikibase-shortdesc|wikibase_item`);
      const hits = (s.query?.pages || []).sort((a, b) => a.index - b.index); const sd = (h) => h.pageprops?.['wikibase-shortdesc'] || '';
      const isTeam = /^the |&| and /i.test(name);
      const pick = hits.find((h) => /wrestl|manager|announcer|promoter|executive|commentator/i.test(sd(h)) && (isTeam || !/tag team|stable|faction/i.test(sd(h)))) || hits[0];
      db[name] = pick ? { title: pick.title, qid: pick.pageprops?.wikibase_item || null, desc: sd(pick) } : { title: null };
    } catch (e) { db[name] = { title: null, error: e.message }; }
    if (++k % 25 === 0) { save('people.json', db); process.stdout.write(`  ${k}/${todo.length}\r`); }
  }
  // fame: Wikipedia page views over the last 60 days, 50 pages per request
  const titles = Object.values(db).map((x) => x.title).filter(Boolean); const need = titles.filter((t) => !Object.values(db).find((x) => x.title === t && x.views != null));
  const byTitle = new Map(Object.entries(db).filter(([, x]) => x.title).map(([n, x]) => [x.title, n]));
  for (const c of chunk(need.slice(0, LIMIT === Infinity ? undefined : LIMIT), 50)) {
    const r = await J(`${WP}action=query&prop=pageviews&pvipdays=60&titles=${encodeURIComponent(c.join('|'))}&redirects=1`);
    for (const pg of r.query?.pages || []) { const n = byTitle.get(pg.title); if (n) db[n].views = Object.values(pg.pageviews || {}).reduce((a, b) => a + (b || 0), 0); }
  }
  save('people.json', db); const ok = Object.values(db).filter((x) => x.title).length;
  log(`people: ${Object.keys(db).length} done, ${ok} matched a Wikipedia page, ${Object.values(db).filter((x) => x.views).length} with fame score`);
}
async function infobox() {
  const pe = load('people.json'); const db = load('infobox.json'); const titles = [...new Set(Object.values(pe).map((x) => x.title).filter(Boolean))].filter((t) => !db[t]).slice(0, LIMIT); log(`infobox: ${titles.length} pages`);
  for (const c of chunk(titles, 40)) {
    const r = await J(`${WP}action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&titles=${encodeURIComponent(c.join('|'))}`);
    const back = new Map(); for (const x of [...(r.query?.redirects || []), ...(r.query?.normalized || [])]) back.set(x.to, x.from);
    for (const pg of r.query?.pages || []) { const wt = pg.revisions?.[0]?.slots?.main?.content || ''; const f = wrestlerFromInfobox(wt) || { none: true }; const key = [pg.title, back.get(pg.title)].filter(Boolean).find((t) => c.includes(t)) || pg.title; db[key] = f; db[pg.title] = f; }
    save('infobox.json', db);
  }
  const v = Object.values(db); log(`infobox: ${v.length} pages | birth date ${v.filter((x) => x.born).length} | birthplace ${v.filter((x) => x.birthPlace).length} | height ${v.filter((x) => x.heightIn).length} | debut ${v.filter((x) => x.debut).length} | trainer ${v.filter((x) => x.trainer).length} | finisher ${v.filter((x) => x.finisher).length}`);
}
async function wikidata() {
  const pe = load('people.json'); const db = load('wikidata.json'); const labels = load('wd_labels.json');
  const ids = [...new Set(Object.values(pe).map((x) => x.qid).filter(Boolean))].filter((q) => !db[q]).slice(0, LIMIT); log(`wikidata: ${ids.length} items`);
  const WD = 'https://www.wikidata.org/w/api.php?format=json&'; const val = (e, p) => (e.claims?.[p] || []).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
  for (const c of chunk(ids, 50)) {
    const r = await J(`${WD}action=wbgetentities&ids=${c.join('|')}&props=claims`);
    for (const q of c) { const e = r.entities?.[q]; if (!e) continue; const g = val(e, 'P21')[0]?.id; const b = val(e, 'P569')[0]?.time; const cit = val(e, 'P27')[0]?.id; const pl = val(e, 'P19')[0]?.id;
      db[q] = { gender: g === 'Q6581097' ? 'M' : g === 'Q6581072' ? 'F' : null, born: b ? b.slice(1, 11) : null, country: cit || null, place: pl || null }; }
    save('wikidata.json', db);
  }
  const need = [...new Set(Object.values(db).flatMap((x) => [x.country, x.place]).filter((q) => q && !labels[q]))];
  for (const c of chunk(need, 50)) { const r = await J(`${WD}action=wbgetentities&ids=${c.join('|')}&props=labels&languages=en`); for (const q of c) labels[q] = r.entities?.[q]?.labels?.en?.value || q; save('wd_labels.json', labels); }
  const v = Object.values(db); log(`wikidata: ${v.length} items | gender ${v.filter((x) => x.gender).length} | birth date ${v.filter((x) => x.born).length} | country ${v.filter((x) => x.country).length}`);
}
const BELTS = { 'WWE Championship': 'List of WWE Champions', 'World Heavyweight Championship (WWE)': 'List of World Heavyweight Champions (WWE)', 'Universal Championship': 'List of WWE Universal Champions', 'Intercontinental Championship': 'List of WWE Intercontinental Champions', 'United States Championship': 'List of WWE United States Champions', "Women's Championship": "List of WWE Women's Champions", "Raw Women's Championship": "List of WWE Raw Women's Champions", "SmackDown Women's Championship": "List of WWE SmackDown Women's Champions", "Women's World Championship": "List of WWE Women's World Champions", "World Tag Team Championship": 'List of WWE World Tag Team Champions', "Women's Tag Team Championship": "List of WWE Women's Tag Team Champions", 'Cruiserweight Championship': 'List of WWE Cruiserweight Champions', 'NXT Championship': 'List of NXT Champions', 'European Championship': 'List of WWE European Champions', 'Hardcore Championship': 'List of WWE Hardcore Champions', 'Money in the Bank winners': 'Money in the Bank ladder match' };
async function titles() {
  const pe = load('people.json'); const set = new Set(Object.values(pe).map((x) => x.title).filter(Boolean)); const db = load('titles.json'); const missing = [];
  for (const [belt, page] of Object.entries(BELTS).slice(0, LIMIT)) {
    if (db[belt]) continue;
    try { const j = await J(`${WP}action=parse&page=${encodeURIComponent(page)}&prop=text&redirects=1`); db[belt] = { page, reigns: parseReigns(j.parse.text, set) }; } catch (e) { missing.push(`${belt} (${e.message})`); }
    save('titles.json', db);
  }
  for (const [b, v] of Object.entries(db)) log(`titles: ${b}: ${v.reigns.length} reigns`); if (missing.length) log('titles: page not found (tell Claude the right page name):', missing.join('; '));
}
async function events() {
  const db = load('events.json'); const pe = load('people.json'); const set = new Set(Object.values(pe).map((x) => x.title).filter(Boolean));
  let list = load('event_list.json', null);
  if (!list) { // every linked event title on Wikipedia's list of WWE supercards
    const l = await J(`${WP}action=parse&page=${encodeURIComponent('List of WWE pay-per-view and livestreaming supercards')}&prop=links&redirects=1`);
    list = (l.parse?.links || []).filter((x) => x.ns === 0 && x.exists && !set.has(x.title) && !/^(List of|WWE|World Wrestling|Professional wrestling|Pay-per-view)/i.test(x.title) && /\b(19|20)\d\d\b|WrestleMania|Royal Rumble|SummerSlam|Survivor Series|In Your House|Money in the Bank|Elimination Chamber|Hell in a Cell|Backlash|Extreme Rules|King of the Ring|Crown Jewel|Night of Champions|Clash|Judgment Day|No Mercy|Armageddon|Unforgiven|Vengeance|Bad Blood|No Way Out|Great American Bash|Insurrection|Rebellion|Fastlane|Payback|Battleground|Starrcade|Halloween Havoc|Bash at the Beach|Saturday Night's Main Event|TLC|Tables, Ladders|Cyber Sunday|Taboo Tuesday|One Night Stand|Breaking Point|Over the Limit|Day 1|Evolution|Stomping Grounds|Super ShowDown|TakeOver|Worlds Collide/i.test(x.title) && !/(Arena|Center|Centre|Stadium|Garden|Dome|Coliseum|Pavilion|Field|Park|Hall|Forum|Theatre)\b/i.test(x.title)).map((x) => x.title); save('event_list.json', list);
  }
  const todo = list.filter((t) => !(t in db)).slice(0, LIMIT); log(`events: ${todo.length} pages to read (${list.length} candidates)`); let k = 0;
  for (const t of todo) {
    try { const j = await J(`${WP}action=parse&page=${encodeURIComponent(t)}&prop=text&redirects=1`); const html = j.parse.text; const matches = parseResults(html); db[t] = matches.length ? { ...parseEventInfo(html), matches, mainEvent: matches.at(-1) } : null; } catch (e) { db[t] = null; }
    if (++k % 20 === 0) { save('events.json', db); process.stdout.write(`  ${k}/${todo.length}\r`); }
  }
  save('events.json', db); const ev = Object.entries(db).filter(([, v]) => v);
  log(`events: ${ev.length} events with results | ${ev.reduce((a, [, v]) => a + v.matches.length, 0)} matches | ${ev.filter(([, v]) => v.date).length} with a date`);
  const s = ev[0]; if (s) log('sample:', s[0], s[1].date, '| main event:', s[1].mainEvent.winner, 'def.', s[1].mainEvent.loser);
}
const run = { people, infobox, wikidata, titles, events };
for (const st of stage === 'all' ? ['people', 'infobox', 'wikidata', 'titles', 'events'] : [stage]) { if (!run[st]) { log('stages: people, infobox, wikidata, titles, events, all'); break; } await run[st](); }
