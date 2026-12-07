// RingGrid data pipeline. Free, no API keys. Run it on YOUR computer (it needs internet access):
//   node scripts/populate_data.mjs               -> portraits + YouTube links
//   node scripts/populate_data.mjs portraits     -> only data/portraits.json
//   node scripts/populate_data.mjs youtube       -> only theme-song links (needs yt-dlp on PATH)
//   add --dry to print what would change without writing files
// Portraits come from the Wikipedia MediaWiki "pageimages" API (free-licensed images only, 500px).
// Theme links come from `yt-dlp ytsearch3:` and are kept only when YouTube's oEmbed endpoint says 200 (public + embeddable).
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
const UA = 'RingGridDataBuilder/1.0 (https://ringgrid.github.io; free fan project)';

// "Ring name" or ["Ring name", "Wikipedia article title"] when the plain name is ambiguous.
export const ROSTER = [
  'John Cena', 'The Undertaker', 'Roman Reigns', 'Chris Jericho', ['Stone Cold Steve Austin', 'Stone Cold Steve Austin'], 'Brock Lesnar', 'Triple H', ['Edge', 'Edge (wrestler)'], 'Randy Orton',
  ['The Rock', 'Dwayne Johnson'], ['Batista', 'Batista (wrestler)'], 'Ric Flair', ['Kane', 'Kane (wrestler)'], 'Shawn Michaels', 'CM Punk', 'Daniel Bryan', 'Seth Rollins',
  ['Dean Ambrose', 'Jon Moxley'], 'Cody Rhodes', 'Drew McIntyre', ['Christian', 'Christian (wrestler)'], 'Bret Hart', ['Randy Savage', 'Randy Savage'], 'Hulk Hogan',
  ['Andre the Giant', 'André the Giant'], 'Ultimate Warrior', 'Kurt Angle', ['JBL', 'John Layfield'], ['Big Show', 'Big Show'], 'Rey Mysterio', 'Eddie Guerrero', 'Chris Benoit',
  'Rob Van Dam', 'Shelton Benjamin', 'Kofi Kingston', 'Umaga', 'Sheamus', 'AJ Styles', 'Finn Bálor', 'Gunther', ['Gunther', 'Gunther (wrestler)'], 'LA Knight', 'Jey Uso', 'Jimmy Uso',
  'Solo Sikoa', 'Jacob Fatu', 'Bron Breakker', 'Oba Femi', 'Trick Williams', 'Grayson Waller', 'Austin Theory', 'Carmelo Hayes', 'Sami Zayn', 'Kevin Owens', 'Damian Priest',
  'Dominik Mysterio', 'Bobby Lashley', 'Karrion Kross', 'Santos Escobar', 'Shinsuke Nakamura', 'Andrade', 'Ludwig Kaiser', 'Bronson Reed', 'Ivar', ['Ivar', 'Ivar (wrestler)'], 'Omos',
  'Pat McAfee', 'JD McDonagh', 'R-Truth', 'The Miz', 'Ricochet', 'Carlito', 'Akira Tozawa', 'Kit Wilson', 'Braun Strowman', 'Bray Wyatt', 'Luke Harper', 'Erick Rowan', 'Jeff Hardy',
  'Matt Hardy', 'Dolph Ziggler', 'Rusev', 'Alberto Del Rio', 'Jack Swagger', 'Wade Barrett', 'Heath Slater', 'Justin Gabriel', 'David Otunga', 'Darren Young', 'Mark Henry',
  ['Booker T', 'Booker T (wrestler)'], 'Goldberg', ['Sting', 'Sting (wrestler)'], 'Kevin Nash', 'Scott Hall', 'Scott Steiner', 'Buff Bagwell', 'Konnan', 'Eric Bischoff',
  'Diamond Dallas Page', 'Lex Luger', 'Arn Anderson', 'Tully Blanchard', 'Ole Anderson', 'Barry Windham', 'Dean Malenko', 'Curt Hennig', 'Jim Neidhart', 'Davey Boy Smith',
  'Owen Hart', 'Brian Pillman', 'Faarooq', "D'Lo Brown", 'Kama Mustafa', 'Mick Foley', ['Mankind', 'Mick Foley'], 'Dusty Rhodes', 'Rikishi', 'Yokozuna', 'Razor Ramon', ['X-Pac', 'Sean Waltman'],
  'Road Dogg', 'Billy Gunn', 'Chyna', 'Test', ['Big Boss Man', 'Ray Traylor'], 'Ken Shamrock', 'Vince McMahon', 'Shane McMahon', 'Paul Heyman', 'Jim Duggan', 'Big John Studd',
  'Ted DiBiase', 'Ted DiBiase Jr.', 'Goldust', 'Ron Simmons', 'Tama Tonga', ['Tonga Loa', 'Tanga Loa'], 'Rhea Ripley', 'Becky Lynch', 'Charlotte Flair', 'Bayley', 'Asuka', 'Bianca Belair',
  'Liv Morgan', 'IYO SKY', 'Tiffany Stratton', 'Jade Cargill', 'Naomi', 'Natalya', 'Nia Jax', 'Trish Stratus', 'Lita', 'Sasha Banks', 'Alexa Bliss', 'Ronda Rousey', 'Mickie James',
  'Stephanie McMahon', 'Jey Uso', 'Matt Riddle', 'Tommaso Ciampa', 'Johnny Gargano', 'Adam Cole', 'Kyle O\'Reilly', 'Bobby Fish', 'Roderick Strong', 'Samoa Joe', 'Apollo Crews',
  'Montez Ford', 'Angelo Dawkins', 'Cedric Alexander', 'Rey Fenix', 'Penta', 'Chad Gable', 'Otis', 'Sheamus', 'Ridge Holland', 'Butch', 'Tyler Bate', 'Pete Dunne', 'Ilja Dragunov',
  'Axiom', 'Nathan Frazer', 'Ethan Page', 'Wes Lee', 'Bron Breakker', 'Ava', 'Hurricane Helms', 'Billy Kidman', 'Rhyno', 'Tazz', 'Tommy Dreamer', 'Sabu', 'Raven', 'Terry Funk',
  'Taz', 'Stevie Richards', 'Shane Douglas', 'Bam Bam Bigelow', 'Hacksaw Jim Duggan', 'Jake Roberts', 'Rick Rude', 'Ravishing Rick Rude', 'Mr. Perfect', 'Ricky Steamboat', 'Greg Valentine',
  'Bob Backlund', 'Superstar Billy Graham', 'Sgt. Slaughter', 'Iron Sheik', 'Nikolai Volkoff', 'Honky Tonk Man', 'Koko B. Ware', 'Tito Santana', 'Roddy Piper', 'Junkyard Dog',
  'Papa Shango', 'Doink the Clown', 'Diesel', 'Tatanka', 'Bob Holly', 'Al Snow', 'Val Venis', 'Edge', 'Lance Storm', 'Edge', 'Christian Cage', 'Trish Stratus',
].map((x) => (Array.isArray(x) ? { name: x[0], title: x[1] } : { name: x, title: x }));

export const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');
export const isWikimediaUrl = (u) => /^https:\/\/upload\.wikimedia\.org\//.test(String(u || ''));

// Pure: turn one MediaWiki response into { requestedTitle: thumbnailUrl }.
export function parsePageImages(json, requested) {
  const q = json?.query || {};
  const alias = {};
  for (const n of q.normalized || []) alias[n.from] = n.to;
  for (const r of q.redirects || []) alias[r.from] = r.to;
  const resolve = (t) => { let c = t; for (let i = 0; i < 4 && alias[c]; i++) c = alias[c]; return c; };
  const byTitle = {};
  for (const pg of Object.values(q.pages || {})) if (pg.thumbnail && isWikimediaUrl(pg.thumbnail.source)) byTitle[pg.title] = pg.thumbnail.source;
  const out = {};
  for (const t of requested) { const u = byTitle[resolve(t)]; if (u) out[t] = u; }
  return out;
}

async function getJSON(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

export async function fetchPortraits(entries, log = console.log) {
  const uniq = [...new Map(entries.map((e) => [e.title, e])).values()];
  const found = {};
  for (let i = 0; i < uniq.length; i += 20) {
    const batch = uniq.slice(i, i + 20).map((e) => e.title);
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=free&titles=${encodeURIComponent(batch.join('|'))}`;
    try { Object.assign(found, parsePageImages(await getJSON(url), batch)); } catch (e) { log(`  batch ${i / 20 + 1} failed: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 250)); // be polite
  }
  return found;
}

async function portraitsStep(puzzles, dry) {
  const names = new Map(ROSTER.map((e) => [norm(e.name), e]));
  // also pick up every name/alias the puzzles use, so new puzzles need no manual list
  const aliases = new Map(); // normalized alias -> normalized primary
  const add = (n, al = []) => { const k = norm(n); if (!k) return; if (!names.has(k)) names.set(k, { name: n, title: n }); for (const a of al) aliases.set(norm(a), k); };
  for (const g of puzzles.path_to_belt ? [puzzles._shared?.path_graph] : []) for (const n of g?.nodes || []) add(n.name, n.aliases);
  for (const p of puzzles.split_face || []) for (const k of ['top', 'middle', 'bottom']) add(p[k].answer, p[k].aliases);
  for (const p of puzzles.rumble_sweep || []) for (const e of p.entrants) add(e.name);
  for (const t of puzzles._shared?.theme_tracks || []) add(t.answer, t.aliases);
  for (const n of puzzles._shared?.tag_graph?.nodes || []) add(n.name, n.aliases);
  for (const p of puzzles.name_that_theme || []) for (const t of p.tracks || []) add(t.answer, t.aliases);
  console.log(`Portraits: asking Wikipedia about ${names.size} names…`);
  const found = await fetchPortraits([...names.values()]);
  const map = {};
  for (const [k, e] of names) if (found[e.title]) map[k] = found[e.title];
  for (const [a, k] of aliases) if (!map[a] && map[k]) map[a] = map[k];
  console.log(`  ${Object.keys(map).length} portraits found; missing: ${[...names.values()].filter((e) => !found[e.title]).map((e) => e.name).slice(0, 40).join(', ') || 'none'}`);
  if (!dry) await writeFile(path.join(ROOT, 'data/portraits.json'), JSON.stringify({ _meta: { source: 'Wikipedia MediaWiki pageimages API, pilicense=free', built: new Date().toISOString().slice(0, 10), count: Object.keys(map).length }, map }, null, 1) + '\n');
}

// ---- YouTube ----
export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
export async function oembedOk(id, fetchFn = fetch) {
  try { const r = await fetchFn(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(id))}&format=json`, { headers: { 'user-agent': UA } }); return r.status === 200; } catch { return false; }
}
// Pure: parse yt-dlp "id<TAB>title<TAB>duration<TAB>channel" lines.
export function parseSearch(stdout) {
  return String(stdout).split('\n').map((l) => l.split('\t')).filter((a) => a.length >= 3 && /^[\w-]{11}$/.test(a[0]))
    .map(([id, title, dur, channel]) => ({ id, title, duration: Number(dur) || 0, channel: channel || '' }));
}
export function pickBest(results) { // prefer the official WWE channel, then shorter videos
  return [...results].filter((r) => r.duration > 0 && r.duration <= 900).sort((a, b) => (/wwe/i.test(b.channel) - /wwe/i.test(a.channel)) || a.duration - b.duration)[0] || null;
}
async function youtubeStep(puzzles, dry) {
  try { await run('yt-dlp', ['--version']); } catch { console.log('YouTube: yt-dlp not found on PATH (pip install yt-dlp). Skipping.'); return; }
  let done = 0; let miss = 0;
  const lists = [puzzles._shared?.theme_tracks || [], ...(puzzles.name_that_theme || []).map((p) => p.tracks || [])];
  for (const list of lists) for (const t of list) {
    if (t.videoUrl) continue;
    const q = t.ytQuery || `${t.answer} WWE entrance theme ${t.themeTitle}`;
    try {
      const { stdout } = await run('yt-dlp', [`ytsearch3:${q}`, '--flat-playlist', '--print', '%(id)s\t%(title)s\t%(duration)s\t%(channel)s'], { timeout: 60000 });
      const ordered = parseSearch(stdout);
      const best = pickBest(ordered);
      const pool = best ? [best, ...ordered.filter((r) => r.id !== best.id)] : [];
      let ok = null; for (const r of pool) if (await oembedOk(r.id)) { ok = r; break; }
      if (ok) { t.videoUrl = watchUrl(ok.id); t.startSec = t.startSec || 2; t.ytTitle = ok.title; done++; console.log(`  ✔ ${t.answer}: ${ok.title}`); } else { miss++; console.log(`  ✘ ${t.answer}: no embeddable result`); }
    } catch (e) { miss++; console.log(`  ✘ ${t.answer}: ${e.message.split('\n')[0]}`); }
  }
  console.log(`YouTube: ${done} linked, ${miss} not found. Listen to each clip once and tune startSec.`);
}

export async function main(argv = process.argv.slice(2)) {
  const dry = argv.includes('--dry'); const only = argv.find((a) => !a.startsWith('--'));
  const file = path.join(ROOT, 'data/puzzles.json');
  const puzzles = JSON.parse(await readFile(file, 'utf8'));
  if (!only || only === 'portraits') await portraitsStep(puzzles, dry);
  if (!only || only === 'youtube') await youtubeStep(puzzles, dry);
  if (!dry) await writeFile(file, JSON.stringify(puzzles, null, 1) + '\n');
  console.log(dry ? 'Dry run: nothing written.' : 'Done. Review with git diff, then run npm test.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
