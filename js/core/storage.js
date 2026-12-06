// localStorage persistence. Streaks persist; today's Daily boards reset each new calendar day (pruneDaily).
const KEY = 'ringgrid.v2';

export function createMemoryStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
function pickStore() {
  try {
    const ls = globalThis.localStorage;
    if (ls) { ls.setItem('__rg', '1'); ls.removeItem('__rg'); return ls; }
  } catch { /* blocked */ }
  return createMemoryStore();
}
let store = pickStore();
export function useStore(s) { store = s || createMemoryStore(); } // for tests

const blank = () => ({ v: 2, results: {}, streaks: {}, playDays: [], recent: [] });
const blankStreak = () => ({ current: 0, best: 0, played: 0, wins: 0, lastPlayDay: null });

export function load() {
  try {
    const raw = store.getItem(KEY);
    return raw ? { ...blank(), ...JSON.parse(raw) } : blank();
  } catch { return blank(); }
}
function save(d) { try { store.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ } }

export const getResult = (mode, key) => load().results[`${mode}:${key}`] || null;

// Play streak: consecutive days the mode's Daily was played (win or lose).
export function getStreak(mode, today = null) {
  const s = { ...blankStreak(), ...(load().streaks[mode] || {}) };
  if (today != null && s.lastPlayDay != null && s.lastPlayDay < today - 1) s.current = 0;
  return s;
}

// First completion of a board counts; replays never overwrite. Only today's Daily touches streaks.
export function saveResult(mode, key, outcome, { daily = false, day = null } = {}) {
  const d = load();
  const rk = `${mode}:${key}`;
  if (d.results[rk]) return { saved: false, streak: getStreak(mode) };
  const ts = Date.now();
  d.results[rk] = { ...outcome, ts, day, daily };
  d.recent = [{ mode, label: outcome.label || '', summary: outcome.summary || '', tier: outcome.tier || '', win: !!outcome.win, points: outcome.points ?? 0, ts }, ...d.recent].slice(0, 30);
  const s = { ...blankStreak(), ...(d.streaks[mode] || {}) };
  if (daily && day != null) {
    s.played++;
    if (outcome.win) s.wins++;
    if (s.lastPlayDay !== day) s.current = s.lastPlayDay === day - 1 ? s.current + 1 : 1;
    s.lastPlayDay = day;
    s.best = Math.max(s.best, s.current);
    d.streaks[mode] = s;
    if (!d.playDays.includes(day)) d.playDays.push(day);
  }
  save(d);
  return { saved: true, streak: s };
}

// Daily reset: forget finished Daily boards from before today. Streaks and the recent list are kept.
export function pruneDaily(today) {
  const d = load();
  let n = 0;
  for (const [k, r] of Object.entries(d.results)) {
    if (r.daily && r.day != null && r.day < today) { delete d.results[k]; n++; }
  }
  if (n) save(d);
  return n;
}

// [{ mode, points }] for Dailies finished today.
export function todayPoints(today) {
  return Object.entries(load().results)
    .filter(([, r]) => r.daily && r.day === today)
    .map(([k, r]) => ({ mode: k.split(':')[0], points: r.points ?? 0 }));
}

// Consecutive days (ending today, or yesterday if today isn't played yet) with at least one Daily played.
export function overallStreak(today) {
  const days = new Set(load().playDays);
  let d = days.has(today) ? today : today - 1;
  let n = 0;
  while (days.has(d)) { n++; d--; }
  return n;
}

export const history = (limit = 12) => load().recent.slice(0, limit);
