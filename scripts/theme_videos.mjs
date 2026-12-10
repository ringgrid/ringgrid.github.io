// Add YouTube links to the theme tracks.
//   node scripts/theme_videos.mjs export   -> writes data/theme_videos.csv (open in Excel/Sheets)
//   node scripts/theme_videos.mjs apply    -> reads the CSV back into data/puzzles.json
//   node scripts/theme_videos.mjs find     -> (needs YOUTUBE_API_KEY) fills blank links with best guesses; REVIEW them
import fs from 'node:fs';
const P = 'data/puzzles.json', C = 'data/theme_videos.csv';
const cmd = process.argv[2];
const db = JSON.parse(fs.readFileSync(P, 'utf8'));
const tracks = db._shared.theme_tracks;
const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
function parse(t) { const rows = []; let r = [], f = '', inq = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (inq) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') inq = false; else f += c; } else if (c === '"') inq = true; else if (c === ',') { r.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f); f = ''; if (r.some(x => x)) rows.push(r); r = []; } else f += c; } if (f || r.length) { r.push(f); rows.push(r); } return rows; }
const idOf = (u) => { const m = String(u).match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/); return m ? m[1] : /^[\w-]{11}$/.test(u) ? u : ''; };
if (cmd === 'export') {
  const lines = ['row,tier,answer,themeTitle,videoUrl,startSec'];
  tracks.forEach((t, i) => lines.push([i, t.tier, q(t.answer), q(t.themeTitle), q(t.videoUrl), t.startSec || 0].join(',')));
  fs.writeFileSync(C, lines.join('\n') + '\n'); console.log(`Wrote ${C} (${tracks.length} rows, ${tracks.filter(t => !t.videoUrl).length} blank)`);
} else if (cmd === 'apply') {
  const rows = parse(fs.readFileSync(C, 'utf8')).slice(1); let n = 0, bad = 0;
  for (const r of rows) { const t = tracks[+r[0]]; if (!t || t.answer !== r[2]) { bad++; continue; } const id = idOf(r[4]); if (r[4] && !id) { console.log('Not a YouTube link:', r[2]); bad++; continue; } t.videoUrl = id ? `https://www.youtube.com/watch?v=${id}` : ''; t.startSec = Math.max(0, +r[5] || 0); if (id) n++; }
  fs.writeFileSync(P, JSON.stringify(db)); console.log(`Applied ${n} links. Skipped ${bad}. Still blank: ${tracks.filter(t => !t.videoUrl).length}`);
} else if (cmd === 'find') {
  const key = process.env.YOUTUBE_API_KEY; if (!key) { console.log('Set YOUTUBE_API_KEY first.'); process.exit(1); }
  for (const t of tracks) { if (t.videoUrl) continue; const u = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q=${encodeURIComponent(t.themeTitle + ' ' + t.answer + ' WWE theme')}&key=${key}`; const j = await (await fetch(u)).json(); const v = j.items?.[0]; if (v) { t.videoUrl = `https://www.youtube.com/watch?v=${v.id.videoId}`; console.log(t.answer, '->', v.snippet.title); } }
  fs.writeFileSync(P, JSON.stringify(db)); console.log('Done. Review the picks, then run export to fix any wrong ones.');
} else console.log('Use: export | apply | find');
