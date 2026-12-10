// Pure helpers for the fact puller (no internet): they turn Wikipedia text into plain facts. Tested in tests/logic.test.mjs.
export const decode = (t) => String(t).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#160;|&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const strip = (h) => decode(String(h).replace(/<sup[\s\S]*?<\/sup>/g, '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
export const DATE_RE = new RegExp(`(${MONTHS}) (\\d{1,2})(?:\\s*(?:[–-]|and|&)\\s*\\d{1,2})?, (\\d{4})`); // also two-night dates: "August 2–3, 2025", "August 2 and 3, 2025"
export const isoDate = (s) => { const m = String(s).match(DATE_RE); return m ? `${m[3]}-${String(MONTHS.split('|').indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };

// ---- infobox in wikitext ----
export function infoboxParams(wt) {
  const start = wt.search(/\{\{\s*Infobox (professional )?wrestler/i); if (start < 0) return null;
  let depth = 0, i = start, end = wt.length;
  for (; i < wt.length - 1; i++) { const two = wt.slice(i, i + 2); if (two === '{{') { depth++; i++; } else if (two === '}}') { depth--; i++; if (depth === 0) { end = i + 1; break; } } }
  const body = wt.slice(start + 2, end - 2); const parts = []; let cur = '', d = 0;
  for (let k = 0; k < body.length; k++) {
    const two = body.slice(k, k + 2);
    if (two === '{{' || two === '[[') { d++; cur += two; k++; } else if (two === '}}' || two === ']]') { d--; cur += two; k++; } else if (body[k] === '|' && d === 0) { parts.push(cur); cur = ''; } else cur += body[k];
  }
  parts.push(cur); const out = {};
  for (const p of parts.slice(1)) { const eq = p.indexOf('='); if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim(); }
  return out;
}
export function cleanWiki(v) {
  let s = String(v || '');
  s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  for (let n = 0; n < 4; n++) s = s.replace(/\{\{\s*(?:plainlist|unbulleted list|ubl|flatlist|hlist)\s*\|([^{}]*)\}\}/gi, (_, x) => x.replace(/^\s*\*\s*/gm, '').split(/\n|\|/).map((t) => t.trim()).filter(Boolean).join(', '));
  s = s.replace(/\{\{\s*(?:birth date(?: and age)?|bda|dob)[^|}]*\|([^{}]*)\}\}/gi, (_, a) => { const n = a.split('|').filter((x) => /^\d+$/.test(x.trim())); return n.length >= 3 ? `${n[0]}-${n[1].padStart(2, '0')}-${n[2].padStart(2, '0')}` : (n[0] || ''); });
  s = s.replace(/\{\{\s*height\s*\|([^{}]*)\}\}/gi, (_, a) => { const g = (k) => (a.match(new RegExp(`${k}=(\\d+(?:\\.\\d+)?)`)) || [])[1]; return g('ft') ? `${g('ft')} ft ${g('in') || 0} in` : (g('m') ? `${g('m')} m` : g('cm') ? `${g('cm')} cm` : ''); });
  s = s.replace(/\{\{\s*(?:convert|cvt)\s*\|([^{}|]*)\|([^{}|]*)[^{}]*\}\}/gi, '$1 $2');
  s = s.replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]+>/g, '');
  return decode(s).replace(/^\s*\*\s*/gm, '').replace(/\s+/g, ' ').replace(/,\s*,/g, ',').replace(/^,\s*|,\s*$/g, '').trim();
}
export function heightInches(v) {
  const s = String(v || ''); let m;
  if ((m = s.match(/(\d)\s*(?:ft|')\s*(\d{1,2})?/i))) return Number(m[1]) * 12 + Number(m[2] || 0);
  if ((m = s.match(/(\d(?:\.\d+)?)\s*m\b/i))) return Math.round(Number(m[1]) * 39.37);
  if ((m = s.match(/(\d{3})\s*cm/i))) return Math.round(Number(m[1]) / 2.54);
  return null;
}
export const feetInches = (n) => (n ? `${Math.floor(n / 12)}'${n % 12}"` : '');
export function wrestlerFromInfobox(wt) {
  const p = infoboxParams(wt); if (!p) return null; const c = (k) => cleanWiki(p[k]) || null;
  const born = c('birth_date'); const iso = born && born.match(/\d{4}-\d{2}-\d{2}/);
  return { birthName: c('birth_name'), born: iso ? iso[0] : (born && born.match(/\b(19|20)\d\d\b/) ? born.match(/\b(19|20)\d\d\b/)[0] : null), birthPlace: c('birth_place'), heightIn: heightInches(c('height')), billedFrom: c('billed'), trainer: c('trainer'), debut: (() => { const d = c('debut'); const y = d && d.match(/\b(19|20)\d\d\b/); return y ? Number(y[0]) : null; })(), ringNames: c('names') || c('ring_name') || null, finisher: c('finisher'), signature: c('signature') };
}

// ---- event page (HTML from action=parse) ----
const rows = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t([dh])[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => ({ tag: c[1], html: c[2], text: strip(c[2]) })));
const linkTitles = (h) => [...String(h).matchAll(/<a [^>]*title="([^"#]+)"/g)].map((m) => decode(m[1])).filter((t) => !/^(File|Category|Help|Wikipedia|Template):/.test(t));
// Only the wrestlers on each side: drop "(c)", "(with manager)", "by pinfall" and the like before reading the links.
const sideLinks = (h) => linkTitles(String(h).replace(/(<[^>]*>)|\((?:[^()<]|<[^>]*>|\([^)]*\))*\)/g, (m, tag) => (tag ? tag : ' ')).split(/\s(?:by|via)\s/i)[0]);
export function parseResults(html) {
  const out = [];
  for (const cells of rows(html)) {
    const ri = cells.findIndex((c) => / (defeated|def\.) /.test(c.text)); if (ri < 0) continue;
    const text = cells[ri].text; const [lh, rh] = cells[ri].html.split(/ (?:defeated|def\.) /);
    const m = text.match(/^(.*?)\s+(?:defeated|def\.)\s+(.*)$/); if (!m) continue;
    const loser = m[2].replace(/\s+(?:by|via)\s+.*$/i, '').replace(/\s*\(.*$/, '').trim();
    const stip = cells[ri + 1]?.text || ''; const time = (cells[ri + 2]?.text.match(/\d{1,2}:\d{2}(?::\d{2})?/) || [])[0] || null;
    out.push({ result: text.slice(0, 200), winner: m[1].replace(/\s*\(c\)/g, '').replace(/\s*\(with .*$/, '').trim(), loser, winners: sideLinks(lh), losers: sideLinks(rh || ''), titleMatch: /\(c\)/.test(text) || /championship|title/i.test(stip), stipulation: stip.slice(0, 160), time, html: cells[ri].html.slice(0, 600) });
  }
  return out;
}
export function parseEventInfo(html) {
  const lab = (name) => { const m = html.match(new RegExp(`<th[^>]*>\\s*(?:<[^>]+>\\s*)*${name}\\s*(?:<[^>]+>\\s*)*</th>\\s*<td[^>]*>([\\s\\S]*?)</td>`, 'i')); return m ? strip(m[1]) : null; };
  // the infobox "Date" row first; if the page lays it out differently, the first full date in the opening text
  const date = isoDate(lab('Date') || '') || isoDate(strip(html.slice(0, 60000)).slice(0, 6000));
  return { date, venue: lab('Venue'), city: lab('City'), attendance: lab('Attendance'), tagline: lab('Tagline') };
}
// ---- championship list pages: one row per reign ----
export function parseReigns(html, people) {
  const out = [];
  for (const cells of rows(html)) {
    const di = cells.findIndex((c) => DATE_RE.test(c.text)); if (di < 1) continue;
    const champ = cells.slice(0, di).flatMap((c) => linkTitles(c.html)); const links = people ? champ.filter((t) => people.has(t)) : champ; // people = null keeps every linked name; matching to our wrestlers happens later
    if (!links.length) continue;
    const days = cells.slice(di + 1).map((c) => c.text.replace(/[,+]/g, '')).find((t) => /^\d{1,5}$/.test(t));
    out.push({ champions: [...new Set(links)], won: isoDate(cells[di].text), days: days ? Number(days) : null, cells: cells.slice(0, 7).map((c) => c.text.slice(0, 50)) });
  }
  return out;
}
