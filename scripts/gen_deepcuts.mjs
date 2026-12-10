// Builds the Deep Cuts answer tables and 28 days of puzzles. Run: node scripts/gen_deepcuts.mjs [YYYY-MM-DD]
// Title categories come from the real champion histories in build/facts/titles.json. Royal Rumble, Money in the Bank,
// King of the Ring and WCW lists are curated here. Points are rarity ESTIMATES (see data/SCHEMA.md): names that already
// had a set tier keep it; new names are tiered by how many title reigns / events they have across the whole database.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';

const titles = JSON.parse(fs.readFileSync('build/facts/titles.json', 'utf8'));
const roster = JSON.parse(fs.readFileSync('build/db/wrestlers.json', 'utf8'));
const puzzles = JSON.parse(fs.readFileSync('data/puzzles.json', 'utf8'));

const byWiki = new Map(roster.map((w) => [w.wiki, w])); const byNorm = new Map(roster.map((w) => [norm(w.name), w]));
const clean = (n) => n.replace(/\s*\((wrestler|professional wrestler|entertainer|ring name|footballer|boxer)\)$/i, '').replace(/^"[^"]+"\s+/, '');
const aliasToCanon = new Map(); // filled below from NICK once it exists
const canon = (n) => aliasToCanon.get(norm(n)) || n;
const display = (raw) => canon(clean(raw).replace(/\s+/g, ' ').trim());
const fromTitles = (...keys) => keys.flatMap((k) => (titles[k]?.reigns || []).flatMap((r) => r.champions.map(display))).filter((n) => n && !/vacant|vacated|^\d/i.test(n));

// Nicknames and spellings people actually type. Anything here is added as an alias of that person wherever they appear.
const NICK = {
  'The Miz': ['Miz', 'Mike Mizanin'], 'Jey Uso': ['Jey', 'Main Event Jey', 'Jey Uso'], 'Jimmy Uso': ['Jimmy'], 'Charlotte Flair': ['Charlotte', 'Ashley Fliehr'], 'Becky Lynch': ['Becky', 'Rebecca Quin'],
  'Stone Cold Steve Austin': ['Austin', 'Steve Austin', 'Stone Cold', '3:16'], 'Triple H': ['HHH', 'Hunter Hearst Helmsley', 'Hunter', 'Paul Levesque'], 'The Undertaker': ['Undertaker', 'Taker', 'Deadman'],
  'Shawn Michaels': ['HBK', 'Heartbreak Kid', 'Michaels'], 'Chris Jericho': ['Jericho', 'Y2J'], 'Booker T': ['Booker', 'Booker Huffman'], 'Rob Van Dam': ['RVD', 'Van Dam'], 'CM Punk': ['Punk', 'Phil Brooks'],
  'Dean Ambrose': ['Jon Moxley', 'Moxley', 'Ambrose'], 'Edge': ['Adam Copeland', 'Copeland'], 'Rey Mysterio': ['Rey', 'Mysterio', 'Rey Mysterio Jr'], 'Hulk Hogan': ['Hogan', 'Hollywood Hogan', 'Terry Bollea'],
  'Ric Flair': ['Flair', 'Naitch', 'Nature Boy'], 'The Rock': ['Rock', 'Dwayne Johnson', 'Dwayne The Rock Johnson', 'Rocky Maivia'], 'Big Show': ['The Big Show', 'Paul Wight', 'The Giant', 'Giant'], 'Mick Foley': ['Mankind', 'Cactus Jack', 'Dude Love'],
  'Kane': ['Glenn Jacobs', 'Big Red Machine'], 'Sasha Banks': ['Mercedes Mone', 'Mercedes Kaestner-Varnado', 'Mercedes Varnado'], 'Asuka': ['Kana'], 'Bayley': ['Pamela Martinez'], 'AJ Styles': ['Styles', 'Phenomenal One'],
  'Shinsuke Nakamura': ['Nakamura'], 'Seth Rollins': ['Rollins', 'Tyler Black', 'Seth Freakin Rollins'], 'Roman Reigns': ['Roman', 'Reigns', 'Joe Anoai', 'OTC', 'Tribal Chief'], 'Brock Lesnar': ['Brock', 'Lesnar'], 'John Cena': ['Cena'],
  'Randy Orton': ['Orton', 'Viper'], 'Randy Savage': ['Macho Man', 'Macho Man Randy Savage', 'Savage'], 'Ultimate Warrior': ['Warrior'], 'Bret Hart': ['Hitman', 'Bret Hitman Hart'], 'Owen Hart': ['Owen'], 'Batista': ['Dave Batista', 'Bautista'],
  'Alberto Del Rio': ['Alberto El Patron', 'Del Rio', 'Dos Caras Jr'], 'Daniel Bryan': ['Bryan Danielson', 'Danielson', 'Bryan'], 'Kofi Kingston': ['Kofi', 'Kingston'], 'Big E': ['Big E Langston', 'Langston'],
  'Kevin Owens': ['KO', 'Kevin Steen', 'Steen'], 'Finn Balor': ['Balor', 'Prince Devitt', 'Devitt'], 'Samoa Joe': ['Joe'], 'Tommaso Ciampa': ['Ciampa'], 'Johnny Gargano': ['Gargano'], 'Bron Breakker': ['Breakker', 'Bronson Rechsteiner'],
  'Gunther': ['Walter', 'Gunter'], 'Liv Morgan': ['Liv', 'Gionna Daddio'], 'Rhea Ripley': ['Rhea', 'Mami'], 'Bianca Belair': ['Bianca', 'EST', 'EST of WWE'], 'Trish Stratus': ['Trish'], 'Mickie James': ['Mickie'], 'Beth Phoenix': ['Beth', 'Glamazon'],
  'Alexa Bliss': ['Alexa'], 'Nikki Bella': ['Nikki'], 'Paige': ['Saraya'], 'Lex Luger': ['Luger', 'Lex Lugar'], 'Jim Duggan': ['Hacksaw', 'Hacksaw Jim Duggan', 'Duggan'], 'Diamond Dallas Page': ['DDP', 'Dallas Page', 'Page'],
  'Kevin Nash': ['Nash', 'Diesel', 'Big Sexy'], 'Scott Steiner': ['Big Poppa Pump', 'Steiner'], 'Big Van Vader': ['Vader', 'Leon White'], 'Oba Femi': ['Femi'], 'Penta': ['Penta El Zero Miedo', 'Pentagon'], 'Naomi': ['Trinity Fatu'], 'Sid Vicious': ['Sid', 'Sycho Sid', 'Sid Eudy'], 'Sting': ['Steve Borden'], 'Goldberg': ['Bill Goldberg'], 'Mr. Perfect': ['Curt Hennig', 'Mr Perfect Curt Hennig', 'Perfect', 'Mr Perfect'],
  'Rowdy Roddy Piper': ['Roddy Piper', 'Piper', 'Hot Rod'], 'Razor Ramon': ['Scott Hall', 'Razor'], 'Honky Tonk Man': ['Honky Tonk', 'Honky'], 'Ricky Steamboat': ['Steamboat', 'The Dragon'], 'Mr. Kennedy': ['Mr Kennedy', 'Kennedy', 'Ken Kennedy'],
  'Wade Barrett': ['Bad News Barrett', 'Barrett', 'Stu Bennett'], 'Xavier Woods': ['Woods', 'Austin Creed'], 'Drew McIntyre': ['McIntyre', 'Drew Galloway'], 'Damian Priest': ['Priest', 'Damien Priest'], 'Austin Theory': ['Theory'], 'Iyo Sky': ['Iyo', 'Io Shirai'],
  'Tiffany Stratton': ['Tiffy', 'Tiffany'], 'Carmella': ['Leah Van Dale'], 'Braun Strowman': ['Strowman', 'Monster Among Men'], 'Dolph Ziggler': ['Ziggler', 'Nic Nemeth', 'Nic Nemeth'], 'Sheamus': ['Stephen Farrelly', 'Celtic Warrior'], 'Rick Rude': ['Ravishing Rick Rude'], 'Natalya': ['Nattie', 'Natalya Neidhart'], 'Dwayne The Rock Johnson': [],
  'Cody Rhodes': ['Cody', 'American Nightmare', 'Stardust'], 'Yokozuna': ['Yoko'], 'Chris Benoit': ['Benoit'], 'Vince McMahon': ['Vince', 'Mr McMahon', 'Mr. McMahon'], 'Kurt Angle': ['Angle', 'Olympic Hero'], 'Lita': ['Amy Dumas'], 'Jeff Jarrett': ['Jarrett', 'Double J'],
};
const nickOf = new Map(Object.entries(NICK).map(([k, v]) => [norm(k), v]));
for (const [k, v] of Object.entries(NICK)) for (const a of v) if (norm(a).includes(' ') || ['miz', 'sid', 'nattie'].includes(norm(a))) aliasToCanon.set(norm(a), k.trim());

const RR = ['Jim Duggan', 'Big John Studd', 'Hulk Hogan', 'Ric Flair', 'Yokozuna', 'Lex Luger', 'Bret Hart', 'Shawn Michaels', 'Stone Cold Steve Austin', 'Vince McMahon', 'The Rock', 'Triple H', 'Brock Lesnar', 'Chris Benoit', 'Batista', 'Rey Mysterio', 'The Undertaker', 'John Cena', 'Randy Orton', 'Edge', 'Alberto Del Rio', 'Sheamus', 'Roman Reigns', 'Shinsuke Nakamura', 'Seth Rollins', 'Drew McIntyre', 'Cody Rhodes', 'Jey Uso', 'Asuka', 'Becky Lynch', 'Charlotte Flair', 'Bianca Belair', 'Ronda Rousey', 'Rhea Ripley', 'Bayley', 'Liv Morgan'];
const MITB = ['Edge', 'Rob Van Dam', 'Mr. Kennedy', 'CM Punk', 'Jack Swagger', 'Kane', 'The Miz', 'Daniel Bryan', 'Alberto Del Rio', 'Dolph Ziggler', 'John Cena', 'Damien Sandow', 'Randy Orton', 'Seth Rollins', 'Sheamus', 'Dean Ambrose', 'Baron Corbin', 'Braun Strowman', 'Brock Lesnar', 'Otis', 'Big E', 'Austin Theory', 'Damian Priest', 'Drew McIntyre', 'Penta', 'Carmella', 'Alexa Bliss', 'Bayley', 'Asuka', 'Nikki Cross', 'Liv Morgan', 'Iyo Sky', 'Tiffany Stratton', 'Naomi'];
const KOTR = ['Don Muraco', 'Harley Race', 'Randy Savage', 'Ted DiBiase', 'Tito Santana', 'Bret Hart', 'Owen Hart', 'Mabel', 'Stone Cold Steve Austin', 'Triple H', 'Ken Shamrock', 'Billy Gunn', 'Kurt Angle', 'Edge', 'Brock Lesnar', 'Booker T', 'William Regal', 'Sheamus', 'Wade Barrett', 'Baron Corbin', 'Xavier Woods', 'Gunther', 'Cody Rhodes', 'Oba Femi'];
const WCW = ['Ric Flair', 'Lex Luger', 'Sting', 'Big Van Vader', 'Ron Simmons', 'Hulk Hogan', 'Big Show', 'Randy Savage', 'Goldberg', 'Kevin Nash', 'Diamond Dallas Page', 'Bret Hart', 'Chris Benoit', 'Sid Vicious', 'Jeff Jarrett', 'David Arquette', 'Booker T', 'Vince Russo', 'Scott Steiner', 'Kurt Angle', 'The Rock', 'Chris Jericho'];
const CATS = [
  ['rr', 'Name a Royal Rumble winner.', RR], ['mitb', 'Name a Money in the Bank briefcase winner.', MITB], ['kotr', 'Name a King of the Ring winner.', KOTR],
  ['wcw', 'Name a WCW World Heavyweight Champion.', WCW],
  ['womens', "Name a WWE Women's or Divas Champion.", fromTitles("Women's Championship", "Raw Women's Championship", "SmackDown Women's Championship", "Women's World Championship")],
  ['ic', 'Name an Intercontinental Champion.', fromTitles('Intercontinental Championship')], ['nxt', 'Name an NXT Champion.', fromTitles('NXT Championship')],
  ['wwe', 'Name a WWE Champion.', fromTitles('WWE Championship')], ['us', 'Name a United States Champion.', fromTitles('United States Championship')],
  ['tag', 'Name a World Tag Team Champion.', fromTitles('World Tag Team Championship')],
 // Universal, European, Hardcore, Cruiserweight, World Heavyweight (WWE) and Women's Tag are left out until the full facts run covers them (the partial pull is too thin).
];

// Stopgap while the full facts run finishes: well-known champions the partial pull misses. Re-running this script after the facts
// Action completes replaces these with the real history (remove entries here that the facts already cover).
const EXTRA = {
  wwe: ['Bruno Sammartino', 'Bob Backlund', 'Superstar Billy Graham', 'Hulk Hogan', 'Andre the Giant', 'Ric Flair', 'Bret Hart', 'Kevin Nash', 'Shawn Michaels', 'Sid Vicious', 'Stone Cold Steve Austin', 'Kurt Angle', 'JBL', 'Batista', 'Alberto Del Rio', 'Daniel Bryan', 'AJ Styles', 'Kofi Kingston', 'Bobby Lashley', 'Cody Rhodes'],
  ic: ['Pat Patterson', 'Ken Patera', 'Kerry Von Erich', 'The British Bulldog', 'Owen Hart', 'Bret Hart', 'Shawn Michaels', 'Razor Ramon', 'Stone Cold Steve Austin', 'Jeff Jarrett', 'Christian', 'Test', 'Kurt Angle', 'Dolph Ziggler', 'Cody Rhodes', 'Zack Ryder', 'Dean Ambrose', 'Apollo Crews', 'AJ Styles', 'Sami Zayn'],
  womens: ['The Fabulous Moolah', 'Wendi Richter', 'Sensational Sherri', 'Melina', 'Layla', 'Eve Torres', 'Brie Bella', 'AJ Lee', 'Kelly Kelly'],
};
// Popularity: how many title reigns + curated events a person has across everything (a rarity ESTIMATE, not a pick rate).
const pop = new Map(); const bump = (n) => pop.set(norm(n), (pop.get(norm(n)) || 0) + 1);
CATS.forEach(([cid, , list]) => [...list, ...(EXTRA[cid] || [])].forEach((n) => bump(canon(n))));
const tierFor = (n) => { const c = pop.get(norm(n)) || 1; return c >= 9 ? 10 : c >= 5 ? 30 : c >= 3 ? 60 : c >= 2 ? 85 : 100; };

const cats = {}; let added = 0;
for (let [id, prompt, names] of CATS) {
  const full = [...names, ...(EXTRA[id] || [])].map(canon); const seen = new Map();
  for (const n of full) if (!seen.has(norm(n))) seen.set(norm(n), n);
  const here = new Map(); full.forEach((n) => here.set(norm(n), (here.get(norm(n)) || 0) + 1));
  const lastCount = new Map(); for (const n of seen.values()) { const l = norm(n).split(' ').pop(); lastCount.set(l, (lastCount.get(l) || 0) + 1); }
  const rows = [...seen.entries()].map(([k, n]) => {
    const al = new Set(nickOf.get(k) || []);
    if (/^the /i.test(n)) al.add(n.replace(/^the /i, ''));
    const parts = n.split(' '); if (parts.length > 1 && parts[parts.length - 1].length >= 5 && lastCount.get(norm(parts[parts.length - 1])) === 1 && !/^(jr|sr|ii|iii)$/i.test(parts[parts.length - 1])) al.add(parts[parts.length - 1]);
    al.delete(n); added++;
    return { n, al: [...al].filter(Boolean).join('|'), score: 2 * (here.get(k) || 1) + (pop.get(k) || 1) };
  });
  // Points by rank inside THIS question: the most-named answers (most reigns / wins here and elsewhere) are cheap, the rarest are worth 100.
  rows.sort((x, y) => y.score - x.score || x.n.localeCompare(y.n));
  const cut = [0.15, 0.35, 0.6, 0.8]; const tiers = [10, 30, 60, 85, 100];
  const answers = rows.map((r, i) => { const q = i / rows.length; const t = tiers[cut.findIndex((c) => q < c) < 0 ? 4 : cut.findIndex((c) => q < c)]; return [r.n, t, r.al]; });
  cats[id] = { prompt, complete: id === 'rr' || id === 'mitb' || id === 'kotr' || id === 'wcw', answers };
}

// 35 days of puzzles from launch day (about four weeks past today), 7 categories a day, every category shows up about every other day.
const startIso = process.argv[2] || '2026-12-06'; // Daily #1; the archive needs the days since launch too
const DAYS = Number(process.argv[3]) || 35;
const ids = Object.keys(cats); const list = [];
for (let i = 0; i < DAYS; i++) {
  const d = new Date(`${startIso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + i); const iso = d.toISOString().slice(0, 10);
  const pick = Array.from({ length: 7 }, (_, k) => ids[(i * 5 + k * 2 + (k > 3 ? 1 : 0)) % ids.length]);
  const uniq = [...new Set(pick)]; for (let x = 0; uniq.length < 7; x++) if (!uniq.includes(ids[x])) uniq.push(ids[x]);
  list.push({ id: `dc-${iso}`, date: iso, title: 'Deep Cuts', timeLimit: 25, questions: uniq.map((cat) => ({ cat })) });
}
puzzles._shared = { ...(puzzles._shared || {}), dc_cats: cats };
puzzles.tiered_quiz = list;
fs.writeFileSync('data/puzzles.json', JSON.stringify(puzzles));
console.log(`categories ${ids.length}, answers ${Object.values(cats).reduce((s, c) => s + c.answers.length, 0)}, new ${added}, days ${list.length} from ${startIso}`);
