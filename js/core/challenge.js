// Challenge a Buddy: a shareable link that carries a mode, a puzzle id and your RingPoints.
// Format: ?challenge=<base64url of "mode|puzzleId|points">. No server, nothing stored.
const enc = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

export function encodeChallenge({ mode, puzzleId, points, detail }) {
  const base = `${mode}|${puzzleId}|${points == null ? '' : Math.round(points)}`;
  return enc(detail ? `${base}|${detail}` : base); // detail = optional game card (Ring Golf guesses)
}

export function decodeChallenge(code) {
  try {
    const [mode, puzzleId, pts, detail] = dec(String(code || '')).split('|');
    if (!mode || !puzzleId) return null;
    if (pts === '' || pts === undefined) return { mode, puzzleId, points: null, ...(detail ? { detail } : {}) }; // board-only challenge (no score yet)
    const points = Number(pts);
    if (!Number.isFinite(points) || points < 0 || points > 100) return null;
    return detail ? { mode, puzzleId, points, detail } : { mode, puzzleId, points };
  } catch { return null; }
}

export const challengeUrl = (base, c) => `${base}?challenge=${encodeChallenge(c)}`;

export function readChallengeFromSearch(search) {
  return decodeChallenge(new URLSearchParams(search || '').get('challenge'));
}

// mine / theirs are RingPoints. Higher wins.
export function compareScores(mine, theirs) {
  if (mine > theirs) return { result: 'win', diff: mine - theirs };
  if (mine < theirs) return { result: 'lose', diff: theirs - mine };
  return { result: 'tie', diff: 0 };
}

export function challengeText({ modeTitle, points, url }) {
  if (points == null) return `⚔️ RingGrid challenge · ${modeTitle}\nI dare you to play this exact board. Finish it, then send me your score:\n${url}`;
  return `⚔️ RingGrid challenge · ${modeTitle}\nI scored ${points} RingPoints. Think you can beat me? Same board:\n${url}`;
}
