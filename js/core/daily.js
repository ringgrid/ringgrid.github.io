// Date-based daily seeding. A "day" is the number of days since 1970-01-01 of the calendar date in Eastern time.
const MS = 86400000;

// Everyone rolls over to the new puzzle at midnight Eastern time (America/New_York), wherever they are.
const ET = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
export function dayNumber(date = new Date()) {
  if (ET) { const [y, m, d] = ET.format(date).split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / MS); }
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS);
}
export function epochDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS);
}
export const isoFromDay = (n) => new Date(n * MS).toISOString().slice(0, 10);
export function formatDay(n) {
  const dt = new Date(n * MS);
  return new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export function dailyIndex(day, epoch, count) {
  if (!count) return -1;
  return (((day - epoch) % count) + count) % count;
}
export const puzzleNumber = (day, epoch) => Math.max(1, day - epoch + 1);
export function archiveDays(today, epoch, max = 14) {
  const out = [];
  for (let d = today - 1; d >= Math.max(epoch, today - max); d--) out.push(d);
  return out;
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededShuffle(arr, seed) {
  const a = arr.slice();
  const rnd = mulberry32(typeof seed === 'string' ? hashString(seed) : seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
