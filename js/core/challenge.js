// Challenge a Buddy: a shareable link that carries a mode, a puzzle id and your RingPoints.
// Format: ?challenge=<base64url of "mode|puzzleId|points">. No server, nothing stored.
const enc = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

export function encodeChallenge({ mode, puzzleId, points }) {
  return enc(`${mode}|${puzzleId}|${Math.round(points)}`);
}

export function decodeChallenge(code) {
  try {
    const [mode, puzzleId, pts] = dec(String(code || '')).split('|');
    const points = Number(pts);
    if (!mode || !puzzleId || !Number.isFinite(points) || points < 0 || points > 100) return null;
    return { mode, puzzleId, points };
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
  return `⚔️ RingGrid challenge · ${modeTitle}\nI scored ${points} RingPoints. Think you can beat me? Same board:\n${url}`;
}
