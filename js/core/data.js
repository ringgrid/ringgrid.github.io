// Data loading + resolving "which puzzle am I playing?" (today's Daily / an archive day / any library puzzle).
import { hydrateDeepCuts } from './deepcuts_data.js';
import { dailyIndex, puzzleNumber, archiveDays, formatDay, isoFromDay } from './daily.js';

const cache = {};
export function getJSON(path) {
  if (!cache[path]) {
    cache[path] = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
      return r.json();
    });
  }
  return cache[path];
}
export const loadManifest = () => getJSON('data/manifest.json');
// Wrestler portraits (optional file, built by scripts/populate_data.mjs). Missing or broken file = monograms.
export async function loadPortraits() { try { const d = await getJSON('data/portraits.json'); return d.map || {}; } catch { return {}; } }

// All puzzles live in data/puzzles.json, keyed by each mode's `dataKey`.
export async function loadPuzzles(mode) {
  const d = await getJSON('data/puzzles.json');
  const list = d[mode.dataKey] || [];
  return { puzzles: mode.dataKey === 'tiered_quiz' ? hydrateDeepCuts(list, d._shared) : list, meta: d.meta, shared: d._shared || {}, schemaPreview: (d._preview || {})[mode.dataKey] };
}

export function parseSel(s) {
  if (s && s.startsWith('d:')) return { kind: 'archive', day: Number(s.slice(2)) };
  if (s && s.startsWith('p:')) return { kind: 'library', id: s.slice(2) };
  return { kind: 'daily' };
}

// Daily rule: the puzzle whose `date` equals the day; otherwise rotate through the list by day number.
// Returns { puzzle, key, day, kind: 'daily'|'archive'|'library', label } or null when a mode has no puzzles.
export function resolveSelection(pf, sel, today, epoch) {
  const list = (pf && pf.puzzles) || [];
  if (!list.length) return null;
  const s = parseSel(sel);
  if (s.kind === 'library') {
    const puzzle = list.find((p) => p.id === s.id);
    if (puzzle) return { puzzle, key: `p:${puzzle.id}`, day: null, kind: 'library', label: `Library · ${puzzle.id}` };
  }
  const day = s.kind === 'archive' && s.day >= epoch && s.day < today ? s.day : today;
  const iso = isoFromDay(day);
  const puzzle = list.find((p) => p.date === iso) || list[dailyIndex(day, epoch, list.length)];
  return { puzzle, key: `d${day}`, day, kind: day === today ? 'daily' : 'archive', label: `Daily #${puzzleNumber(day, epoch)}` };
}

export function selectedValue(sel) {
  return sel.kind === 'library' ? `p:${sel.puzzle.id}` : sel.kind === 'archive' ? `d:${sel.day}` : 'daily';
}

// Options for the Daily / Archive / Library selector.
export function selectorOptions(pf, today, epoch) {
  const out = [{ group: 'Daily', value: 'daily', text: `Today's Daily (#${puzzleNumber(today, epoch)})` }];
  for (const d of archiveDays(today, epoch)) {
    out.push({ group: 'Archive', value: `d:${d}`, text: `${formatDay(d)} · Daily #${puzzleNumber(d, epoch)}` });
  }
  return out;
}
