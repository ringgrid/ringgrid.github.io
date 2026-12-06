// Answer matching shared by Top 5, The Ladder and the Draft Grid: case/accent-insensitive, aliases, 1-typo tolerance.
export const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '');

// true when Levenshtein distance between a and b is <= 1
export function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function nameMatches(names, text) {
  const t = norm(text);
  if (!t) return false;
  return names.some((n) => { const k = norm(n); return k === t || (k.length >= 6 && withinOneEdit(k, t)); });
}

// Index of the first entry whose names match `text` (exact matches win over typo matches), else -1.
export function findEntry(entries, text, namesOf = (e) => [e.answer, ...(e.aliases || [])]) {
  const t = norm(text);
  if (!t) return -1;
  const exact = entries.findIndex((e) => namesOf(e).some((n) => norm(n) === t));
  if (exact >= 0) return exact;
  return entries.findIndex((e) => namesOf(e).some((n) => { const k = norm(n); return k.length >= 6 && withinOneEdit(k, t); }));
}
