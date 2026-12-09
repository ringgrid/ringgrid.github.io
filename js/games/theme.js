// Name That Theme — 4 rounds a day: one song each from Easy, Medium, Hard and Extreme.
// Each track can carry a YouTube link (videoUrl) and a start time (startSec). A click starts a 3-2-1 countdown,
// then a short clip (about 4 seconds) plays. The video itself is hidden so the title can't give it away.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';
import { mulberry32, hashString } from '../core/daily.js';
import { embedFor } from '../core/embed.js';

// ---------- pure logic (unit-tested) ----------
export const TIERS = ['Easy', 'Medium', 'Hard', 'Extreme'];
export const WEIGHT = { Easy: 1, Medium: 2, Hard: 3, Extreme: 5 };
export const weightOf = (r) => WEIGHT[r.tier] ?? 1;
export const isCorrect = (round, text) => findEntry([round], text, (r) => [r.answer, ...(r.aliases || [])]) === 0;

export function tierCounts(rounds) {
  const out = {};
  for (const r of rounds) out[r.tier] = (out[r.tier] || 0) + 1;
  return out;
}

// One song per tier, picked by a seed from the puzzle id so every player (and every buddy link) gets the same four.
export function dailyRounds(p, shared = {}) {
  const all = p.tracks || (shared && shared[p.tracksRef]) || [];
  return TIERS.map((t) => {
    const pool = all.filter((x) => x.tier === t);
    if (!pool.length) return null;
    return pool[Math.floor(mulberry32(hashString(`${p.id}:${t}`))() * pool.length)];
  }).filter(Boolean);
}

export function buildOutcome(p, results, rounds) { // results: boolean[] aligned with rounds
  const total = rounds.reduce((s, r) => s + weightOf(r), 0);
  const earned = rounds.reduce((s, r, i) => s + (results[i] ? weightOf(r) : 0), 0);
  const points = clamp(Math.round((100 * earned) / total), 0, 100);
  const right = results.filter(Boolean).length;
  return { win: points >= 60, points, score: earned, max: total,
    tier: points >= 90 ? 'Theme Song Legend' : points >= 60 ? 'Sharp Ears' : points >= 30 ? 'Casual Listener' : 'Tone Deaf',
    summary: `${right}/${rounds.length} themes`, grid: [rounds.map((r, i) => (results[i] ? '🟩' : '🟥')).join('')] };
}

// YouTube id (or null) for a round, plus the start second.
export function youtubeFor(round) {
  const e = embedFor(round.videoUrl);
  if (!e || e.kind !== 'youtube') return null;
  const id = e.src.split('/embed/')[1];
  return { id, start: Math.max(0, Math.floor(Number(round.startSec) || 0)) };
}
export const embedSrc = (yt, origin) => `https://www.youtube-nocookie.com/embed/${yt.id}?${new URLSearchParams({ enablejsapi: '1', start: String(yt.start), controls: '0', rel: '0', playsinline: '1', modestbranding: '1', ...(origin ? { origin } : {}) })}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- UI ----------
export default {
  id: 'theme',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const rounds = dailyRounds(p, ctx.pf && ctx.pf.shared);
    const secs = p.countdownSeconds ?? 3;
    const clipMs = Math.min(5, Math.max(3, p.clipSeconds ?? 4)) * 1000;
    const stage = h('div', { class: 'nt' });
    const gone = () => !stage.isConnected;
    el.replaceChildren(stage);
    const results = [];
    let i = 0;

    const badge = (r) => h('div', { class: `nt-badge ${r.tier.toLowerCase()}` }, `Round ${i + 1}/${rounds.length} · ${r.tier}`);
    const clueCard = (r) => h('div', { class: 'nt-clue' }, h('span', null, 'CLUE'), h('strong', null, r.lyricOrClue || '🎧 Listen…'));
    const revealCard = (r, ok) => h('div', { class: `nt-reveal${ok ? ' good' : ' bad'}` }, h('span', null, 'THE ANSWER'), h('strong', null, r.answer), h('em', null, `“${r.themeTitle}”`));

    // The player lives in a small hidden-looking box. Created inside the click so browsers allow sound.
    function makePlayer(r) {
      const yt = youtubeFor(r);
      if (!yt) return null;
      const frame = h('iframe', { class: 'nt-yt', src: embedSrc(yt, location.origin), title: 'Theme clip (hidden)', allow: 'autoplay; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin', tabindex: '-1', 'aria-hidden': 'true' });
      const cmd = (func) => frame.contentWindow && frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: func === 'seekTo' ? [yt.start, true] : [] }), '*');
      return { frame, yt, play() { cmd('seekTo'); cmd('playVideo'); }, stop() { cmd('pauseVideo'); } };
    }

    function ready() {
      const r = rounds[i];
      const go = h('button', { type: 'button', class: 'btn primary big' }, `▶ Play clip ${i + 1}`);
      go.addEventListener('click', () => run(r)); // user click starts everything
      stage.replaceChildren(h('div', { class: 'nt-box' }, badge(r), h('p', { class: 'muted' }, `Tap play. A ${secs}-second countdown, then about ${Math.round(clipMs / 1000)} seconds of the song.`), go));
    }

    async function run(r) {
      const player = makePlayer(r);
      const box = h('div', { class: 'nt-box' });
      const c = h('div');
      box.replaceChildren(badge(r), c, player ? h('div', { class: 'nt-yt-wrap' }, player.frame) : null);
      stage.replaceChildren(box);
      for (let n = secs; n > 0; n--) { c.replaceChildren(h('div', { class: 'nt-count' }, String(n))); await sleep(1000); if (gone()) return; }
      c.replaceChildren(h('div', { class: 'nt-count go' }, player ? '🎧' : '🎤'));
      if (player) { player.play(); setTimeout(() => player.stop(), clipMs); }
      guess(r, player);
    }

    function guess(r, player) {
      const box = stage.firstChild;
      const input = h('input', { type: 'text', class: 'input', placeholder: 'Who is it?', autocomplete: 'off', 'aria-label': 'Superstar name' });
      const form = h('form', { class: 'guess-form' }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Lock in'));
      form.addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) reveal(r, player, isCorrect(r, input.value)); });
      const replay = player ? h('button', { type: 'button', class: 'btn ghost', onClick: () => { player.play(); setTimeout(() => player.stop(), clipMs); } }, '🔁 Replay clip') : null;
      box.append(...[clueCard(r), replay, form, h('button', { type: 'button', class: 'btn ghost', onClick: () => reveal(r, player, false) }, 'Give up')].filter(Boolean));
      input.focus();
    }

    function reveal(r, player, ok) {
      if (player) player.stop();
      results.push(ok);
      const last = i + 1 >= rounds.length;
      const next = h('button', { type: 'button', class: 'btn primary big' }, last ? 'See score ▶' : 'Next round ▶');
      next.addEventListener('click', () => { if (last) done(); else { i++; ready(); } });
      stage.replaceChildren(h('div', { class: 'nt-box' }, badge(r), h('p', { class: 'status' }, ok ? '✅ Correct!' : '❌ Not this time'), revealCard(r, ok), next));
    }

    function done() {
      const o = buildOutcome(p, results, rounds);
      stage.replaceChildren(h('h3', null, `${o.summary} · ${o.tier}`));
      ctx.complete(o);
    }

    stage.replaceChildren(h('p', { class: 'prompt' }, p.title),
      h('p', { class: 'muted small' }, TIERS.join(' · ')),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: ready }, '🎵 Start')));
  },
};
