// Turns the raw Wikipedia pulls (build/facts/) into clean, checked tables (build/db/).  npm run db
// Every fact is typed and has a status: verified (two sources agree), single (one valid source), derived (counted from our own tables), conflict (sources disagree: kept OUT of puzzles).
// Build-only: nothing in build/ is ever loaded by the website.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';
const ROOT = new URL('../', import.meta.url);
export const FROM_YEAR = 1985, TO_YEAR = 2026; // event scope: WrestleMania I era through 2026
export const WORLD = ['WWE Championship', 'World Heavyweight Championship (WWE)', 'Universal Championship', "Women's World Championship", "Women's Championship", "Raw Women's Championship", "SmackDown Women's Championship"];
export const MIDCARD = ['Intercontinental Championship', 'United States Championship'];
export const TAG = ['World Tag Team Championship', "Women's Tag Team Championship"];
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function country(raw) {
  const c = String(raw || '').split(',').pop().replace(/\[.*?\]/g, '').trim(); const k = c.toLowerCase().replace(/\./g, '');
  if (!c) return null; if (['us', 'usa', 'united states', 'united states of america', 'america'].includes(k)) return 'United States'; if (['uk', 'great britain'].includes(k)) return 'United Kingdom'; return c;
}
const decade = (y) => `${Math.floor(y / 10) * 10}s`;
export function buildDb({ superstars, roster, people, infobox, wikidata, labels = {}, titles = {}, events = {} }) {
  const byName = new Map();
  for (const p of superstars) byName.set(p.name, { id: p.slug, name: p.name, brands: p.brands || [], groups: p.groups || [], gender: null });
  for (const r of roster) { const e = byName.get(r.name) || { id: slug(r.name), name: r.name, brands: [], groups: [] }; e.gender = r.gender || null; if (r.brand && !e.brands.includes(r.brand)) e.brands.push(r.brand); byName.set(r.name, e); }
  // wrestlers found only in event results and title lists (no WWE.com page, so no picture): kept for text games like Ladder and Grid
  const have = new Set(Object.values(people).filter((x) => x && x.title && !x.extra).map((x) => x.title));
  for (const [t, pe] of Object.entries(people)) if (pe && pe.extra && pe.title && !have.has(pe.title) && !byName.has(t) && !pe.weak) byName.set(t, { id: slug(pe.title), name: pe.title.replace(/\s*\([^)]*\)\s*$/, ''), brands: [], groups: [], gender: null, ext: true, pkey: t });
  const wrestlers = []; const byNorm = new Map(); // normalized name or Wikipedia title -> ids that claim it
  const claim = (key, id) => { if (!key) return; const s = byNorm.get(key) || new Set(); s.add(id); byNorm.set(key, s); };
  const bare = (t) => norm(String(t).replace(/\s*\((?:[^)]*wrestl[^)]*)\)\s*$/i, '').replace(/"[^"]*"/g, ' '));
  for (const e of byName.values()) {
    const pe = people[e.name] || people[e.pkey] || {}; const w = { ...e, wiki: pe.title || null, qid: pe.qid || null, views: pe.views || 0, weak: !!pe.weak }; wrestlers.push(w);
    for (const t of [pe.title, ...(pe.aliases || []), e.name]) { claim(bare(t), w.id); claim(norm(t || ''), w.id); }
  }
  // a Wikipedia link title -> one wrestler id, or null when two wrestlers claim the same name (never guess)
  const idOfTitle = { get: (t) => { for (const k of [norm(t), bare(t)]) { const s = byNorm.get(k); if (s && s.size === 1) return [...s][0]; } return undefined; } };
  const ranked = wrestlers.filter((w) => w.views).sort((a, b) => a.views - b.views); ranked.forEach((w, i) => { w.fame = Math.round(((i + 1) / ranked.length) * 100); });
  for (const w of wrestlers) { w.fame ??= 0; w.tier = w.fame >= 90 ? 'S' : w.fame >= 65 ? 'A' : w.fame >= 30 ? 'B' : 'C'; }
  const facts = []; const conflicts = [];
  const add = (w, type, value, status, src, volatile = false) => { if (value == null || value === '') return; facts.push({ w: w.id, type, value, status, src, ...(volatile ? { volatile: true } : {}) }); };
  for (const w of wrestlers) {
    const ib = (!w.weak && w.wiki && infobox[w.wiki]) || {}; const wd = (!w.weak && w.qid && wikidata[w.qid]) || {};
    // gender: Wikidata, double-checked by our roster
    const g = wd.gender || w.gender; if (g) { if (wd.gender && w.gender && wd.gender !== w.gender) conflicts.push(`${w.name}: gender ${wd.gender} vs roster ${w.gender}`); else add(w, 'gender', g, wd.gender && w.gender ? 'verified' : 'single', wd.gender ? 'wikidata' : 'roster'); }
    // birth year: infobox vs Wikidata
    const iy = ib.born ? Number(String(ib.born).slice(0, 4)) : null; const wy = wd.born ? Number(wd.born.slice(0, 4)) : null;
    if (iy && wy && Math.abs(iy - wy) > 1) conflicts.push(`${w.name}: born ${iy} (infobox) vs ${wy} (Wikidata)`);
    else { const y = iy || wy; if (y) { const st = iy && wy ? 'verified' : 'single'; add(w, 'born_year', y, st, iy ? 'infobox' : 'wikidata'); add(w, 'born_decade', decade(y), st, iy ? 'infobox' : 'wikidata'); } }
    // birth country (from the infobox birthplace) and citizenship (Wikidata) are two different facts: they are never compared
    const ic = country(ib.birthPlace); if (ic) add(w, 'birth_country', ic, 'single', 'infobox');
    const wc = wd.country ? country(labels[wd.country]) : null; if (wc) add(w, 'citizenship', wc, 'single', 'wikidata');
    if (ib.birthPlace) { const parts = ib.birthPlace.split(',').map((x) => x.trim()).filter(Boolean); if (parts.length >= 2) add(w, 'birth_city', parts[0], 'single', 'infobox'); if (ic === 'United States' && parts.length >= 3) add(w, 'birth_state', parts[parts.length - 2], 'single', 'infobox'); }
    if (ib.heightIn >= 48 && ib.heightIn <= 96) add(w, 'height_in', ib.heightIn, 'single', 'infobox');
    if (ib.debut >= 1900 && ib.debut <= TO_YEAR) { add(w, 'debut_year', ib.debut, 'single', 'infobox'); add(w, 'debut_decade', decade(ib.debut), 'single', 'infobox'); }
    for (const t of String(ib.trainer || '').split(',').map((x) => x.trim()).filter((x) => x && x.length < 40)) add(w, 'trainer', t, 'single', 'infobox');
    for (const f of String(ib.finisher || '').split(',').map((x) => x.trim()).filter((x) => x && x.length < 40)) add(w, 'finisher', f, 'single', 'infobox');
    for (const b of w.brands) add(w, 'brand', b, 'single', 'wwe.com');
    for (const gp of w.groups) add(w, 'group', gp, 'single', 'wwe.com');
  }
  // championship reigns
  const reign = new Map(); // id -> belt -> {n, days, open}
  for (const [belt, v] of Object.entries(titles)) if (!belt.startsWith('_')) for (const r of v.reigns || []) for (const t of r.champions) { const id = idOfTitle.get(t); if (!id) continue; const m = reign.get(id) || new Map(); const x = m.get(belt) || { n: 0, days: 0, open: false }; x.n++; x.days += r.days || 0; if (r.days == null) x.open = true; m.set(belt, x); reign.set(id, m); }
  const wById = new Map(wrestlers.map((w) => [w.id, w]));
  for (const [id, m] of reign) {
    const w = wById.get(id); const sum = (list) => list.reduce((a, b) => a + (m.get(b)?.n || 0), 0); const open = [...m.values()].some((x) => x.open);
    for (const [belt, x] of m) add(w, `reigns:${belt}`, x.n, 'derived', 'titles', x.open);
    const wn = sum(WORLD), mn = sum(MIDCARD), tn = sum(TAG); add(w, 'world_title_reigns', wn || null, 'derived', 'titles', open); add(w, 'midcard_title_reigns', mn || null, 'derived', 'titles', open); add(w, 'tag_title_reigns', tn || null, 'derived', 'titles', open); add(w, 'total_title_reigns', wn + mn + tn || null, 'derived', 'titles', open);
  }
  // events 1985-2026
  const matches = []; const links = new Map(); const ev = Object.entries(events).filter(([k, e]) => e && !k.startsWith('_') && typeof e === 'object'); let inScope = 0, mapped = 0, slots = 0, noDate = 0; const missed = new Map();
  const stat = new Map(); const S = (id) => { let x = stat.get(id); if (!x) stat.set(id, x = { events: new Set(), wins: 0, losses: 0, main: 0, titleWins: 0, opp: new Set() }); return x; };
  for (const [name, e] of ev) {
    const y = e.date ? Number(e.date.slice(0, 4)) : (name.match(/\b(19|20)\d\d\b/) || [])[0] * 1 || null; if (!y) { noDate++; continue; } if (y < FROM_YEAR || y > TO_YEAR) continue; inScope++;
    e.matches.forEach((m, i) => {
      const wi = [...new Set(m.winners.map((t) => idOfTitle.get(t)).filter(Boolean))]; const li = [...new Set(m.losers.map((t) => idOfTitle.get(t)).filter(Boolean))]; slots += m.winners.length + m.losers.length; mapped += wi.length + li.length; for (const t of [...m.winners, ...m.losers]) if (!idOfTitle.get(t)) missed.set(t, (missed.get(t) || 0) + 1);
      const main = i === e.matches.length - 1; matches.push({ event: name, date: e.date, winners: wi, losers: li, title: !!m.titleMatch, stip: m.stipulation, main });
      for (const id of wi) { const s = S(id); s.events.add(name); s.wins++; if (m.titleMatch) s.titleWins++; if (main) s.main++; li.forEach((o) => s.opp.add(o)); }
      for (const id of li) { const s = S(id); s.events.add(name); s.losses++; if (main) s.main++; wi.forEach((o) => s.opp.add(o)); }
    });
  }
  for (const [id, s] of stat) { const w = wById.get(id); add(w, 'ppv_appearances', s.events.size, 'derived', 'events'); add(w, 'ppv_wins', s.wins || null, 'derived', 'events'); add(w, 'ppv_losses', s.losses || null, 'derived', 'events'); add(w, 'main_events', s.main || null, 'derived', 'events', true); add(w, 'ppv_title_wins', s.titleWins || null, 'derived', 'events'); links.set(id, { events: [...s.events], opponents: [...s.opp] }); }
  const usable = new Map(); for (const f of facts) if (f.status !== 'conflict') { const s = usable.get(f.w) || new Set(); s.add(f.type.startsWith('reigns:') ? 'reigns' : f.type); usable.set(f.w, s); }
  for (const w of wrestlers) w.usableFacts = usable.get(w.id)?.size || 0;
  const hist = {}; for (const w of wrestlers) { const k = Math.min(w.usableFacts, 10); hist[k] = (hist[k] || 0) + 1; }
  const report = { wrestlers: wrestlers.length, withWikipedia: wrestlers.filter((w) => w.wiki).length, facts: facts.length, extraWrestlers: wrestlers.filter((w) => w.ext).length, with6PlusFacts: wrestlers.filter((w) => w.usableFacts >= 6).length, factsByType: Object.fromEntries([...facts.reduce((m, f) => m.set(f.type.split(':')[0], (m.get(f.type.split(':')[0]) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])),
    events: { total: ev.length, noDate, inScope1985to2026: inScope, unmatchedNames: [...missed.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25), matches: matches.length, nameMappedPct: slots ? Math.round((mapped / slots) * 100) : 0 }, conflicts: conflicts.length, conflictSamples: conflicts.slice(0, 15), usableFactsHistogram: hist };
  return { wrestlers, facts, matches, links: Object.fromEntries(links), report };
}
function main() {
  const rd = (f, d = {}) => { try { return JSON.parse(fs.readFileSync(new URL(f, ROOT), 'utf8')); } catch { return d; } };
  const out = buildDb({ superstars: rd('data/wwe_superstars.json', []), roster: rd('data/roster.json', { people: [] }).people, people: rd('build/facts/people.json'), infobox: rd('build/facts/infobox.json'), wikidata: rd('build/facts/wikidata.json'), labels: rd('build/facts/wd_labels.json'), titles: rd('build/facts/titles.json'), events: rd('build/facts/events.json') });
  fs.mkdirSync(new URL('build/db/', ROOT), { recursive: true });
  for (const k of ['wrestlers', 'facts', 'matches', 'links', 'report']) fs.writeFileSync(new URL(`build/db/${k}.json`, ROOT), JSON.stringify(out[k]));
  const r = out.report; console.log(`Wrestlers ${r.wrestlers} (${r.extraWrestlers} extra, not on WWE.com) (${r.withWikipedia} matched Wikipedia) | facts ${r.facts} | wrestlers with 6+ usable facts: ${r.with6PlusFacts}`);
  console.log(`Events 1985-2026 in scope: ${r.events.inScope1985to2026} of ${r.events.total} read (${r.events.noDate} with no year) | matches ${r.events.matches} | names matched to wrestlers ${r.events.nameMappedPct}% | conflicts kept out: ${r.conflicts}`);
  console.log('Most common names not matched to a wrestler (managers, retired legends outside the 763...):', r.events.unmatchedNames.slice(0, 12).map(([n, c]) => `${n} (${c})`).join('; '));
  console.log('Facts by type:', JSON.stringify(r.factsByType)); if (r.conflicts) console.log('Conflict samples:', r.conflictSamples.slice(0, 5).join(' | '));
}
if (process.argv[1]?.endsWith('build_db.mjs')) main();
