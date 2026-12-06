// RingPoints (0-100 per board) and RingRating (average of today's Daily boards), with percentile ESTIMATES.
// There is no server, so percentiles come from a fixed curve (50 pts = median, ~18 pts = one spread). Always labelled "est.".
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function percentile(points) {
  const z = (points - 50) / 18;
  return clamp(Math.round(100 / (1 + Math.exp(-1.702 * z))), 1, 99); // % of players you beat
}
export const topPct = (points) => 100 - percentile(points);

// list: [{ mode, points }]
export function overall(list) {
  if (!list.length) return null;
  const points = Math.round(list.reduce((s, x) => s + x.points, 0) / list.length);
  return { points, top: topPct(points), modes: list.length };
}

export function ratingLines(points, list) {
  const lines = [`RingPoints ${points} · Top ${topPct(points)}% (est.)`];
  const o = overall(list);
  if (o && o.modes >= 2) lines.push(`RingRating ${o.points} · Top ${o.top}% (est.) · ${o.modes} modes today`);
  return lines;
}
