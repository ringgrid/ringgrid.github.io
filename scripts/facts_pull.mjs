// Pulls the wrestling facts every game needs, in stages. Resumable: stop any time and run again, finished work is kept in data/facts/.
//   npm run facts -- people              find every wrestler's Wikipedia page + fame (page views)         ~25 min (run after events and titles)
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
import { norm } from '../js/core/match.js';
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
// Wrestlers who show up in event results and title lists but are not on WWE.com's list (AJ Styles, Bret Hart, Chris Benoit...): linked 4+ times.
const NOT_A_PERSON = /^(pinfall|submission|disqualification|countout|knockout|technical|raw|smackdown|nxt|wwe|wrestlemania|royal rumble|list of)\b|\((?:wwe brand|professional wrestling term|wrestling term)/i;
const stripTag = (t) => norm(String(t).replace(/\s*\([^)]*\)\s*$/, '').replace(/"[^"]*"/g, ' '));
export function extraNames(known) {
  const n = new Map(); const bump = (t) => n.set(t, (n.get(t) || 0) + 1);
  for (const [k, e] of Object.entries(load('events.json'))) if (e && typeof e === 'object' && !k.startsWith('_')) for (const m of e.matches || []) [...m.winners, ...m.losers].forEach(bump);
  for (const [k, b] of Object.entries(load('titles.json'))) if (!k.startsWith('_')) for (const r of b.reigns || []) r.champions.forEach(bump);
  return [...n].filter(([t, c]) => c >= 4 && !NOT_A_PERSON.test(t) && !known.has(stripTag(t))).map(([t]) => t);
}

const WRESTLING = /wrestl|tag team|stable|faction|manager|announcer|promoter|commentator|referee|valet|executive/i;
// Candidate Wikipedia titles for one WWE.com name, best guess first (exact name, then without the nickname in quotes, then with a "(wrestler)" tag).
export function variants(name) {
  const plain = name.replace(/"/g, '').replace(/\s+/g, ' ').trim(); const noNick = name.replace(/"[^"]*"/g, '').replace(/\s+/g, ' ').trim();
  const bases = [...new Set([plain, noNick, plain.replace(/^The /, ''), noNick.replace(/^The /, '')].filter(Boolean))];
  return [...new Set([...bases, ...bases.flatMap((b) => [`${b} (wrestler)`, `${b} (professional wrestler)`, `${b} (wrestling)`])])].slice(0, 12);
}
const tokens = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w && w !== 'the');
async function resolve(name) {
  const cands = variants(name);
  const r = await J(`${WP}action=query&titles=${encodeURIComponent(cands.join('|'))}&redirects=1&prop=pageprops&ppprop=wikibase-shortdesc|wikibase_item|disambiguation`);
  const to = new Map(); for (const x of [...(r.query?.normalized || []), ...(r.query?.redirects || [])]) to.set(x.from, x.to);
  const final = (t) => { let c = t; for (let i = 0; i < 4 && to.has(c); i++) c = to.get(c); return c; };
  const pages = new Map((r.query?.pages || []).map((p) => [p.title, p]));
  let weak = null;
  for (const c of cands) { // 1) the exact page, whose one-line description must say wrestling
    const pg = pages.get(final(c)); if (!pg || pg.missing || pg.pageprops?.disambiguation !== undefined) continue;
    const sd = pg.pageprops?.['wikibase-shortdesc'] || ''; const hit = { title: pg.title, qid: pg.pageprops?.wikibase_item || null, desc: sd, aliases: cands.filter((x) => pages.get(final(x))?.title === pg.title) };
    if (WRESTLING.test(sd)) return hit; if (!weak && c === cands[0]) weak = { ...hit, weak: true };
  }
  // 2) search, but only accept a page whose name contains every word of ours: never a namesake or a relative
  const s = await J(`${WP}action=query&generator=search&gsrsearch=${encodeURIComponent(name.replace(/"/g, '') + ' professional wrestler')}&gsrlimit=8&prop=pageprops&ppprop=wikibase-shortdesc|wikibase_item`);
  const want = tokens(name.replace(/"[^"]*"/g, '')); const wantNick = tokens(name);
  for (const h of (s.query?.pages || []).sort((a, b) => a.index - b.index)) {
    const sd = h.pageprops?.['wikibase-shortdesc'] || ''; const have = tokens(h.title);
    if (WRESTLING.test(sd) && ((want.length && want.every((w) => have.includes(w))) || (wantNick.length && wantNick.every((w) => have.includes(w))))) return { title: h.title, qid: h.pageprops?.wikibase_item || null, desc: sd, aliases: [] };
  }
  return weak || { title: null };
}
async function people() {
  let db = load('people.json'); if (db._v !== 3) db = { _v: 3 }; // v3: exact-title matching (v2 and older picked wrong pages like Barry Orton for Randy Orton)
  const base = names(); const known = new Set(base.map(stripTag)); const extra = extraNames(known); const todo = [...base, ...extra].filter((n) => !db[n]).slice(0, LIMIT); log(`people: ${todo.length} to look up (${extra.length} extra names from event results and title lists)`); let k = 0;
  for (const name of todo) {
    try { db[name] = await resolve(name); if (extra.includes(name)) db[name].extra = true; } catch (e) { db[name] = { title: null, error: e.message }; }
    if (++k % 25 === 0) { save('people.json', db); process.stdout.write(`  ${k}/${todo.length}\r`); }
  }
  // fame: Wikipedia page views over the last 60 days, 50 pages per request
  const entries = Object.entries(db).filter(([n, x]) => n !== '_v' && x.title); const byTitle = new Map(entries.map(([n, x]) => [x.title, n]));
  const need = entries.filter(([, x]) => x.views == null).map(([, x]) => x.title).slice(0, LIMIT === Infinity ? undefined : LIMIT);
  for (const c of chunk(need, 50)) {
    const r = await J(`${WP}action=query&prop=pageviews&pvipdays=60&titles=${encodeURIComponent(c.join('|'))}&redirects=1`);
    const back = new Map(); for (const x of [...(r.query?.normalized || []), ...(r.query?.redirects || [])]) back.set(x.to, x.from);
    for (const pg of r.query?.pages || []) { const n = byTitle.get(pg.title) || byTitle.get(back.get(pg.title)); if (n) db[n].views = Object.values(pg.pageviews || {}).reduce((a, b) => a + (b || 0), 0); }
  }
  save('people.json', db); const v = Object.entries(db).filter(([n]) => n !== '_v').map(([, x]) => x);
  log(`people: ${v.length} done | exact wrestling page ${v.filter((x) => x.title && !x.weak).length} | weak (non-wrestling page, e.g. a celebrity) ${v.filter((x) => x.weak).length} | not found ${v.filter((x) => !x.title).length} | with fame ${v.filter((x) => x.views).length}`);
  const nf = Object.entries(db).filter(([n, x]) => n !== '_v' && !x.title).map(([n]) => n); if (nf.length) log('not found:', nf.slice(0, 25).join('; '));
}
async function infobox() {
  const pe = load('people.json'); const db = load('infobox.json'); const titles = [...new Set(Object.values(pe).filter((x) => x && x.title && !x.weak).map((x) => x.title))].filter((t) => !db[t]).slice(0, LIMIT); log(`infobox: ${titles.length} pages`);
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
  const ids = [...new Set(Object.values(pe).filter((x) => x && x.qid && !x.weak).map((x) => x.qid))].filter((q) => !db[q]).slice(0, LIMIT); log(`wikidata: ${ids.length} items`);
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
  let db = load('titles.json'); if (db._v !== 2) db = { _v: 2 }; const missing = [];
  for (const [belt, page] of Object.entries(BELTS).slice(0, LIMIT)) {
    if (db[belt]) continue;
    try { const j = await J(`${WP}action=parse&page=${encodeURIComponent(page)}&prop=text&redirects=1`); db[belt] = { page, reigns: parseReigns(j.parse.text, null) }; } catch (e) { missing.push(`${belt} (${e.message})`); }
    save('titles.json', db);
  }
  for (const [b, v] of Object.entries(db)) if (b !== '_v') log(`titles: ${b}: ${v.reigns.length} reigns`); if (missing.length) log('titles: page not found (tell Claude the right page name):', missing.join('; '));
}
async function events() {
  let db = load('events.json'); if (db._v !== 2) db = { _v: 2 }; // v2: dates read from the page text, wrestlers per side only, raw match html kept so fixes never need a re-download
  const pe = load('people.json'); const set = new Set(Object.values(pe).flatMap((x) => (x && x.title ? [x.title, ...(x.aliases || [])] : [])));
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
  save('events.json', db); const ev = Object.entries(db).filter(([k, v]) => k !== '_v' && v);
  log(`events: ${ev.length} events with results | ${ev.reduce((a, [, v]) => a + v.matches.length, 0)} matches | ${ev.filter(([, v]) => v.date).length} with a date`);
  const s = ev[0]; if (s) log('sample:', s[0], s[1].date, '| main event:', s[1].mainEvent.winner, 'def.', s[1].mainEvent.loser);
}
const run = { people, infobox, wikidata, titles, events };
for (const st of stage === 'all' ? ['events', 'titles', 'people', 'infobox', 'wikidata'] : [stage]) { if (!run[st]) { log('stages: people, infobox, wikidata, titles, events, all'); break; } await run[st](); }
