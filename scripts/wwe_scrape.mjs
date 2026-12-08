// Collects every wwe.com superstar once (no duplicates): name, brands (a person can be on several, e.g. SmackDown + AAA), groups (Hall of Fame, alumni...), tile image link.
// Run on YOUR computer (Node 18+, no installs):  node scripts/wwe_scrape.mjs
// Saves links only (no image downloads). Safe to stop and re-run: it resumes from scripts/.wwe_cache.json.
import fs from 'node:fs';
import { norm } from '../js/core/match.js';

const BASE = 'https://www.wwe.com';
const UA = { 'user-agent': 'Mozilla/5.0 (RingGrid fan project; link collection only)' };
const CACHE = new URL('./.wwe_cache.json', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Names the games use that WWE.com spells differently.
export const ALIASES = { 'The Undertaker': 'Undertaker', 'Rowdy Roddy Piper': 'Roddy Piper', Mankind: 'Mick Foley', Riddle: 'Matt Riddle', 'Sid Vicious': 'Sid', 'Ted DiBiase Jr.': 'Ted DiBiase' };
export const BRANDS = [['smackdown', 'SmackDown'], ['raw', 'Raw'], ['nxt', 'NXT'], ['aaa', 'AAA']];
// Filter tabs on the superstars page, and which of them are brands vs groups.
export const FILTERS = ['Raw', 'SmackDown', 'NXT', 'AAA', 'Hall of Fame', 'WWE Alumni', 'WCW Alumni', 'ECW Alumni', 'Current Superstars', 'Free Agent'];
const BRAND_NAMES = ['Raw', 'SmackDown', 'NXT', 'AAA'];
export const isBrand = (f) => BRAND_NAMES.includes(f);
const decode = (t) => t.replace(/&amp;/g, '&').replace(/&quot;|&#0?34;|&ldquo;|&rdquo;/g, '"').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
// The tabs are one dropdown named field_superstar_type_target_id; each tab is an option id.
export const FILTER_PARAM = 'field_superstar_type_target_id';
export function findFilters(html) {
  const out = {};
  for (const m of html.matchAll(/<option[^>]+value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)) { const t = decode(m[2]); const f = FILTERS.find((x) => x.toLowerCase() === t.toLowerCase()); if (f && !out[f] && /^\d+$/.test(m[1])) out[f] = m[1]; }
  return out;
}
export const ajaxUrl = (id, page) => `${BASE}/views/ajax?_wrapper_format=drupal_ajax&view_name=current_superstar&view_display_id=block_1&view_args=&view_path=%2Fnode%2F50000002&view_base_path=&pager_element=0${id ? `&${FILTER_PARAM}=${id}` : ''}&page=${page}&_drupal_ajax=1`;
export const listUrl = (id) => `${BASE}/superstars${id ? `?${FILTER_PARAM}=${id}` : ''}`;
// WWE answers the "load more" feed with JSON commands; the HTML sits in the "insert" ones.
// Page 0 also carries champion/featured links outside the grid. Only the grid counts: it starts at the view container and holds 30 people.
export const GRID_PAGE = 30;
export const gridOnly = (html) => { const i = html.indexOf('view-current-superstar'); return i < 0 ? html : html.slice(i); };
export const htmlFromAjax = (text) => { try { return Object.values(JSON.parse(text)).filter((c) => c && c.command === 'insert' && c.data).map((c) => c.data).join('\n'); } catch { return ''; } };
// One entry per person on a list page: slug, name, headshot. WWE's grid pictures are transparent PNGs ("composite" style);
// the page lists several sizes in srcset, and we keep the light 320px one.
export const IMG_STYLE = 'wwe_1_1_m__composite';
export function parseTiles(html) {
  const tiles = new Map();
  for (const m of html.matchAll(/<a\b[^>]*href="(?:https:\/\/www\.wwe\.com)?\/superstars\/([a-z0-9][a-z0-9-]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const slug = m[1].toLowerCase(); const body = m[2];
    const urls = [...body.matchAll(/(?:https:\/\/www\.wwe\.com)?(\/f\/styles\/[a-z0-9_]+\/public\/[^\s"',)<>]+\.(?:png|jpe?g|webp))/gi)].map((x) => x[1]);
    let img = urls.find((u) => u.includes(`/${IMG_STYLE}/`)) || urls[0] || '';
    if (img) img = img.replace(/\/f\/styles\/[a-z0-9_]+\//i, `/f/styles/${IMG_STYLE}/`); // same file, light 320px transparent version
    const title = (m[0].match(/title="([^"]+)"/i) || [])[1];
    const name = decode(title || body.replace(/<img[^>]*>|<source[^>]*>|<picture[\s\S]*?<\/picture>/gi, ''));
    const t = tiles.get(slug) || { slug, name: '', image: '' };
    if (!t.image && img) t.image = BASE + img;
    if (!t.name && name && name.length < 80 && !/^image$/i.test(name)) t.name = name;
    tiles.set(slug, t);
  }
  return [...tiles.values()];
}
export function brandsOf(html) { // every show logo above the name
  const head = html.slice(0, Math.max(0, html.search(/<h1/i)) || 20000); const set = new Set();
  for (const m of head.matchAll(/wwe_show_logo[^"' )]*\/([^"' )?]+)/gi)) { const f = m[1].toLowerCase(); for (const [k, v] of BRANDS) if (f.includes(k)) set.add(v); }
  return [...set];
}


export const profileLinks = (html) => [...new Set([...html.matchAll(/href="(?:https:\/\/www\.wwe\.com)?\/superstars\/([a-z0-9][a-z0-9-]*)"/gi)].map((m) => m[1].toLowerCase()))];
export const metaContent = (html, prop) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]+)"`, 'i')) || html.match(new RegExp(`<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="${prop}"`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&') : '';
};
export function brandOf(html) { // the show logo image sits just above the name; look at the part of the page before the first <h1>
  const head = html.slice(0, Math.max(0, html.search(/<h1/i)) || 20000);
  const logo = [...head.matchAll(/wwe_show_logo[^"' )]*\/([^"' )?]+)/gi)].pop();
  if (!logo) return '';
  const f = logo[1].toLowerCase();
  for (const [k, v] of BRANDS) if (f.includes(k)) return v;
  return '';
}
export const nameOf = (html) => { const m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); return m ? m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").trim() : ''; };
// Prefer a clean render/headshot-looking file; otherwise the large share image.
export function pickImage(html) {
  const all = [...new Set([...html.matchAll(/https:\/\/www\.wwe\.com\/f\/styles\/[a-z0-9_]+\/public\/[^"' )<>]+\.(?:png|jpe?g|webp)/gi)].map((m) => m[0]))].filter((u) => !/show_logo|logo|sponsor/i.test(u));
  const clean = all.find((u) => /render|headshot|profile|bio|roster/i.test(u));
  const tw = metaContent(html, 'twitter:image'); const og = metaContent(html, 'og:image');
  return { image: clean || tw || og || '', kind: clean ? 'render' : tw || og ? 'share-photo' : 'none', candidates: all.slice(0, 8) };
}
async function get(url) { for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r.text(); if (r.status === 404) return ''; } catch {} await sleep(1500 * (i + 1)); } return null; }
let BASELINE = []; // the plain page's first 46 slugs: a filter with no results falls back to showing this same list
async function crawl(id, label, people) { // page 0 is the normal page; the rest come from the "load more" feed until it runs dry
  const seen = new Set(); let dry = 0;
  for (let page = 0; page < 80; page++) {
    const text = await get(page === 0 ? listUrl(id) : ajaxUrl(id, page)); if (text == null) { console.log(`\nBlocked or offline: ${label} page ${page}`); return false; }
    const tiles = page === 0 ? parseTiles(gridOnly(text)).slice(0, GRID_PAGE) : parseTiles(htmlFromAjax(text)); const fresh = tiles.filter((t) => !seen.has(t.slug));
    if (page === 0) { if (!id) BASELINE = tiles.map((t) => t.slug); else if (BASELINE.length && tiles.map((t) => t.slug).join() === BASELINE.join()) { const more = await get(ajaxUrl(id, 1)); if (more != null && !parseTiles(htmlFromAjax(more)).length) { console.log(`${label}: 0 names (WWE's filter is empty)`); return true; } } }
    if (!tiles.length) break; if (!fresh.length && ++dry >= 2) break;
    for (const t of fresh) {
      seen.add(t.slug); const p = people[t.slug] || (people[t.slug] = { slug: t.slug, name: t.name, image: t.image, brands: [], groups: [] });
      if (!p.image && t.image) p.image = t.image; if (!p.name && t.name) p.name = t.name;
      const list = isBrand(label) ? p.brands : p.groups; if (label !== 'Everyone' && !list.includes(label)) list.push(label);
    }
    process.stdout.write(`${label}: ${seen.size} names\r`); await sleep(500);
  }
  console.log(`${label}: ${seen.size} names`); return true;
}

async function main() {
  const probe = process.argv.includes('--probe');
  const first = await get(`${BASE}/superstars`); if (!first) { console.log('Could not reach wwe.com/superstars (blocked or offline).'); return; }
  const filters = findFilters(first);
  console.log('Filters found:', filters);
  if (probe) { fs.writeFileSync(new URL('./.wwe_list_page.html', import.meta.url), first); console.log('Saved scripts/.wwe_list_page.html (send me the lines around "Raw" if filters are empty).'); return; }
  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
  const people = cache.people || {};
  if (!cache.listed) {
    await crawl('', 'Everyone', people);                        // every name once, with its transparent headshot
    for (const f of FILTERS) if (filters[f]) await crawl(filters[f], f, people);   // tag brands and groups
    cache.listed = true; cache.people = people; fs.writeFileSync(CACHE, JSON.stringify(cache));
  }
  const missing = Object.values(people).filter((p) => !p.brands.length && !p.groups.length || !p.image);
  console.log(`${Object.keys(people).length} unique names. Reading ${missing.length} profiles to fill gaps...`);
  let n = 0;
  for (const p of missing) { // profile fallback: brand logos and image for anyone the filters missed
    if (p.read) continue; const html = await get(`${BASE}/superstars/${p.slug}`); if (html == null) continue;
    if (!p.name) p.name = nameOf(html) || p.slug;
    if (!p.image) p.image = pickImage(html).image;
    for (const b of brandsOf(html)) if (!p.brands.includes(b)) p.brands.push(b);
    p.read = true; if (++n % 25 === 0) { fs.writeFileSync(CACHE, JSON.stringify(cache)); process.stdout.write(`profiles ${n}/${missing.length}\r`); } await sleep(700);
  }
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  const list = Object.values(people).filter((p) => p.name).sort((a, b) => a.name.localeCompare(b.name));
  const map = {}; for (const p of list) if (p.image) {
    map[norm(p.name)] = p.image; map[norm(p.slug.replace(/-/g, ' '))] ||= p.image;
    const nick = p.name.match(/["“]([^"”]+)["”]/); // Dwayne "The Rock" Johnson also answers to Dwayne Johnson and The Rock
    if (nick) { map[norm(p.name.replace(/["“][^"”]+["”]\s*/, ''))] ||= p.image; map[norm(nick[1])] ||= p.image; }
  }
  for (const [alias, real] of Object.entries(ALIASES)) { const hit = list.find((p) => norm(p.name) === norm(real)); if (hit && hit.image) map[norm(alias)] ||= hit.image; }
  fs.writeFileSync(new URL('../data/portraits.json', import.meta.url), JSON.stringify({ _meta: { note: 'Built by scripts/wwe_scrape.mjs from wwe.com grid images (links only).', count: list.length }, map }));
  fs.writeFileSync(new URL('../data/wwe_superstars.json', import.meta.url), JSON.stringify(list.map(({ slug, name, brands, groups, image }) => ({ slug, name, brands, groups, image }))));
  const card = (p) => `<figure><img src="${p.image}" referrerpolicy="no-referrer" loading="lazy" alt=""><figcaption>${p.name}<br><small>${[...p.brands, ...p.groups].join(' + ') || 'unsorted'}</small></figcaption></figure>`;
  fs.writeFileSync(new URL('../data/wwe_audit.html', import.meta.url), `<!doctype html><meta charset=utf-8><title>WWE image audit</title><style>body{background:#1f1f1f;color:#eee;font:13px sans-serif;display:flex;flex-wrap:wrap;gap:8px;padding:8px}figure{margin:0;width:150px;text-align:center}img{width:150px;height:150px;object-fit:contain;object-position:top}</style>${list.map(card).join('')}`);
  const by = {}; for (const p of list) for (const k of [...p.brands, ...p.groups]) by[k] = (by[k] || 0) + 1;
  console.log('\nUnique names:', list.length, '| By tab:', by, '| No image:', list.filter((p) => !p.image).length, '| Unsorted:', list.filter((p) => !p.brands.length && !p.groups.length).length);
  console.log('Open data/wwe_audit.html in your browser to check the pictures.');
}
if (process.argv[1]?.endsWith('wwe_scrape.mjs')) main();
