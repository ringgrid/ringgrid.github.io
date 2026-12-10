// Builds the Grid answer pool from the real title histories (build/facts/titles.json) plus curated Royal Rumble and
// Money in the Bank winner lists (the pull does not cover those yet). Run: node scripts/gen_grid.mjs
// Pick-rate (rarity) for new names is an ESTIMATE from how many categories they fit; the first 15 keep their set values.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';

const titles = JSON.parse(fs.readFileSync('build/facts/titles.json', 'utf8'));
const roster = JSON.parse(fs.readFileSync('build/db/wrestlers.json', 'utf8'));
const puzzles = JSON.parse(fs.readFileSync('data/puzzles.json', 'utf8'));
const puz = puzzles.draft_grid[0];

const RR = ['Jim Duggan', 'Big John Studd', 'Hulk Hogan', 'Ric Flair', 'Yokozuna', 'Lex Luger', 'Bret Hart', 'Shawn Michaels', 'Stone Cold Steve Austin', 'Vince McMahon', 'The Rock', 'Triple H', 'Brock Lesnar', 'Chris Benoit', 'Batista', 'Rey Mysterio', 'The Undertaker', 'John Cena', 'Randy Orton', 'Edge', 'Alberto Del Rio', 'Sheamus', 'Roman Reigns', 'Shinsuke Nakamura', 'Seth Rollins', 'Drew McIntyre', 'Cody Rhodes', 'Jey Uso',
  'Asuka', 'Becky Lynch', 'Charlotte Flair', 'Bianca Belair', 'Ronda Rousey', 'Rhea Ripley', 'Bayley'];
const MITB = ['Edge', 'Rob Van Dam', 'CM Punk', 'Jack Swagger', 'Kane', 'Rey Mysterio', 'Daniel Bryan', 'John Cena', 'Randy Orton', 'Damien Sandow', 'Seth Rollins', 'Sheamus', 'Dean Ambrose', 'Baron Corbin', 'Carmella', 'Braun Strowman', 'Alexa Bliss', 'Brock Lesnar', 'Bayley', 'Otis', 'Asuka', 'Big E', 'Nikki Cross', 'Austin Theory', 'Liv Morgan', 'Damian Priest', 'Iyo Sky', 'Drew McIntyre', 'Tiffany Stratton', 'Seth Rollins'];

// WWF/WWE Tag Team, Raw and SmackDown tag title holders (the pulled list only covers the 2002-2010 World Tag Team belts), curated.
const TAG_EXTRA = ['Stone Cold Steve Austin', 'Mick Foley', 'The Rock', 'Triple H', 'Shawn Michaels', 'The Undertaker', 'Kane', 'Big Show', 'Chris Jericho', 'Christian', 'Matt Hardy', 'Jeff Hardy', 'Bubba Ray Dudley', 'D-Von Dudley', 'Bradshaw', 'Faarooq', 'Road Dogg', 'Billy Gunn', 'X-Pac', 'Owen Hart', 'Bret Hart', 'Davey Boy Smith', 'Kurt Angle', 'Rikishi', 'Albert', 'Test', 'Ric Flair', 'Batista', 'John Cena', 'Rey Mysterio', 'Eddie Guerrero', 'Chavo Guerrero', 'Rob Van Dam', 'Booker T', 'CM Punk', 'Kofi Kingston', 'Seth Rollins', 'Roman Reigns', 'Dean Ambrose', 'Jey Uso', 'Jimmy Uso', 'Kevin Owens', 'Sami Zayn', 'Cesaro', 'Sheamus', 'Big E', 'Xavier Woods', 'Randy Orton', 'Matt Riddle', 'Drew McIntyre', 'Cody Rhodes', 'Daniel Bryan', 'Zack Ryder', 'Primo', 'Epico', 'Santino Marella', 'Curt Hawkins', 'Heath Slater', 'Rhyno', 'Titus O\'Neil', 'Darren Young', 'Tyson Kidd', 'Natalya', 'Goldust', 'Cody Rhodes', 'Finn Balor', 'Karl Anderson', 'Luke Gallows', 'Damian Priest', 'Dominik Mysterio', 'Rey Fenix', 'Penta', 'LA Knight', 'Bronson Reed', 'Tama Tonga', 'Tanga Loa', 'Montez Ford', 'Angelo Dawkins', 'Otis', 'Chad Gable', 'Ricochet', 'Braun Strowman', 'Erik', 'Ivar', 'The Miz', 'John Morrison', 'Shelton Benjamin', 'Cedric Alexander', 'Bobby Lashley', 'Brock Lesnar', 'JBL', 'Chris Benoit', 'Tajiri', 'Brutus Beefcake', 'Greg Valentine', 'Jim Neidhart', 'Ted DiBiase', 'Typhoon', 'Earthquake', 'Tito Santana', 'Rick Martel', 'Iron Sheik', 'Nikolai Volkoff', 'Dolph Ziggler', 'Drew Gulak', 'Mustafa Ali', 'Alexa Bliss', 'Nikki Cross', 'Asuka', 'Jimmy Uso'];
const byNorm = new Map();
for (const w of roster) { byNorm.set(norm(w.name), w); byNorm.set(norm(w.wiki), w); }
const byWiki = new Map(roster.map((w) => [w.wiki, w]));
const clean = (n) => n.replace(/\s*\((wrestler|professional wrestler|entertainer)\)$/i, '');
const entries = new Map(); // display name -> Set(tags)
const add = (display, tag) => { if (!entries.has(display)) entries.set(display, new Set()); entries.get(display).add(tag); };
const fromTitle = (key, tag) => titles[key].reigns.forEach((r) => r.champions.forEach((c) => { const w = byWiki.get(c) || byNorm.get(norm(clean(c))); add(w ? w.name.replace(/^"Stone Cold" /, 'Stone Cold ') : clean(c), tag); }));
fromTitle('WWE Championship', 'WWE'); fromTitle('World Tag Team Championship', 'TAG');
fromTitle('Intercontinental Championship', 'IC'); fromTitle('United States Championship', 'US');
const fromList = (list, tag) => list.forEach((n) => { const w = byNorm.get(norm(n)); add(w ? w.name.replace(/^"Stone Cold" /, 'Stone Cold ') : n, tag); });
fromList(TAG_EXTRA, 'TAG'); fromList(RR, 'RR'); fromList(MITB, 'MITB');
// Women's Tag Team / women's world champions also count for the Tag + title columns where the match-up makes sense
fromTitle('Women\'s Tag Team Championship', 'TAG');

const ALIASES = { 'Stone Cold Steve Austin': ['Steve Austin', 'Stone Cold', '"Stone Cold" Steve Austin'], 'Triple H': ['HHH', 'Hunter Hearst Helmsley', 'Paul Levesque'], 'The Rock': ['Rock', 'Dwayne Johnson', 'Rocky Maivia'],
  'Mick Foley': ['Mankind', 'Cactus Jack', 'Dude Love'], 'Big Show': ['The Big Show', 'Paul Wight', 'Giant'], 'The Undertaker': ['Undertaker', 'Taker'], 'Hulk Hogan': ['Hulkster', 'Terry Bollea'],
  'Jey Uso': ['Jey', 'Main Event Jey Uso'], 'Jimmy Uso': ['Jimmy'], 'Kane': ['Glenn Jacobs'], 'Edge': ['Adam Copeland'], 'Rey Mysterio': ['Rey Mysterio Jr'], 'CM Punk': ['Punk', 'Phil Brooks'], 'Cody Rhodes': ['Cody'],
  'Seth Rollins': ['Tyler Black', 'Seth Freakin Rollins'], 'Roman Reigns': ['Roman', 'Joe Anoa\'i'], 'Brock Lesnar': ['Brock'], 'John Cena': ['Cena'], 'The Miz': ['Miz', 'Mike Mizanin'], 'Dean Ambrose': ['Jon Moxley', 'Moxley'],
  'Shawn Michaels': ['HBK', 'Heartbreak Kid'], 'Chris Jericho': ['Jericho'], 'Kurt Angle': ['Angle'], 'Booker T': ['Booker'], 'Ric Flair': ['Naitch', 'Nature Boy Ric Flair'], 'Randy Savage': ['Macho Man', 'Macho Man Randy Savage'],
  'Ultimate Warrior': ['Warrior'], 'Bret Hart': ['Hitman', 'Bret Hitman Hart'], 'Batista': ['Dave Batista'], 'Alberto Del Rio': ['Alberto El Patron'], 'Daniel Bryan': ['Bryan Danielson'], 'Bianca Belair': ['EST'] };

const old = new Map(puz.pool.map((e) => [e.name, e]));
const pool = [];
for (const [name, tagSet] of [...entries].sort((a, b) => a[0].localeCompare(b[0]))) {
  const tags = [...tagSet];
  const prev = old.get(name);
  const pct = prev ? prev.pickPct : Math.max(3, Math.min(40, 3 + 6 * (tags.length - 1) + (tags.length === 1 ? 2 : 0)));
  const e = { name, tags, pickPct: pct };
  if (ALIASES[name]) e.aliases = ALIASES[name];
  pool.push(e);
}
// keep the 15 hand-set entries that are not already covered (tags merge: union of hand-set and data)
for (const [n, prev] of old) { const i = pool.findIndex((e) => e.name === n); if (i >= 0) { pool[i].tags = [...new Set([...pool[i].tags, ...prev.tags])]; pool[i].pickPct = prev.pickPct; if (prev.aliases) pool[i].aliases = [...new Set([...(pool[i].aliases || []), ...prev.aliases])]; } else pool.push(prev); }
puz.pool = pool; puz.poolNote = 'Title lists from Wikipedia (pulled); Royal Rumble and MITB winners curated; pick rates for new names are estimates.';
fs.writeFileSync('data/puzzles.json', JSON.stringify(puzzles));
console.log('pool', pool.length, 'sample', JSON.stringify(pool.filter((e) => /Jey|Foley|Big Show|Miz/.test(e.name))));
