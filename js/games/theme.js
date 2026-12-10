// Name That Theme — 4 rounds a day: one song each from Easy, Medium, Hard and Extreme.
// Each track can carry a YouTube link (videoUrl) and a start time (startSec). A click starts a 3-2-1 countdown,
// then a short clip (about 4 seconds) plays. The video itself is hidden so the title can't give it away.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';
import { mulberry32, hashString } from '../core/daily.js';
import { embedFor } from '../core/embed.js';
import { portrait } from '../core/portrait.js';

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
    let pool = all.filter((x) => x.tier === t);
    if (pool.some((x) => youtubeFor(x))) pool = pool.filter((x) => youtubeFor(x)); // audio-only game: use tracks with a working video id whenever there are any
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

// Clip length by tier (seconds): the harder the tier, the shorter the snippet.
export const CLIP_SECONDS = { Easy: 6, Medium: 5, Hard: 4, Extreme: 3 };
export const clipSecondsFor = (round) => CLIP_SECONDS[round.tier] ?? 4;

// Load the YouTube IFrame Player API once.
let ytApi = null;
function loadYT() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.onerror = () => { ytApi = null; reject(new Error('YouTube API blocked')); };
    document.head.append(s);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { ytApi = null; reject(new Error('YouTube API timeout')); } }, 8000);
  });
  return ytApi;
}

// ---------- UI ----------
export default {
  id: 'theme',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const rounds = dailyRounds(p, ctx.pf && ctx.pf.shared).filter((r) => youtubeFor(r)); // only rounds with audio
    const stage = h('div', { class: 'nt' });
    const content = h('div'); const holder = h('div', { class: 'nt-yt-wrap', 'aria-hidden': 'true' }); // the player lives here, outside the screens, so Replay still works on the answer screen
    stage.append(content, holder);
    const gone = () => !stage.isConnected;
    el.replaceChildren(stage);
    if (!rounds.length) { // audio-only: with no video ids filled in yet there is nothing fair to play
      stage.replaceChildren(h('div', { class: 'nt-box' }, h('p', { class: 'prompt dup' }, p.title), h('p', null, '🎧 Theme songs are being set up. Audio rounds are coming very soon.'), h('p', { class: 'muted small' }, 'Try another game in the meantime.')));
      return;
    }
    const results = [];
    let i = 0; let player = null; let poll = null;

    const stopAll = () => { clearInterval(poll); poll = null; if (player) { try { player.pauseVideo(); } catch { /* ignore */ } } };
    const killPlayer = () => { stopAll(); if (player) { try { player.destroy(); } catch { /* ignore */ } player = null; } holder.replaceChildren(); };

    const badge = (r) => h('div', { class: `nt-badge ${r.tier.toLowerCase()}` }, `Round ${i + 1}/${rounds.length} · ${r.tier} · ${clipSecondsFor(r)}s clip`);
    const revealCard = (r, ok) => h('div', { class: `nt-reveal${ok ? ' good' : ' bad'}` }, portrait({ name: r.answer, imageUrl: r.imageUrl }, 'big'), h('span', null, 'THE ANSWER'), h('strong', null, r.answer), h('em', null, `“${r.themeTitle}”`));

    // Animated bars + progress line. This is a simulated visual: the YouTube player's audio can't be read by the page.
    function waveform(r) {
      const bars = Array.from({ length: 32 }, () => h('i'));
      const fill = h('b', { class: 'nt-prog-fill' });
      const box = h('div', { class: 'nt-wavebox', 'aria-hidden': 'true' }, h('div', { class: 'nt-wave' }, ...bars), h('div', { class: 'nt-prog' }, fill));
      const rnd = mulberry32(hashString(`wave:${r.answer}`)); const base = bars.map(() => 0.35 + rnd() * 0.65);
      let raf = 0;
      const api = {
        box,
        start(ms) { const t0 = performance.now(); cancelAnimationFrame(raf); box.classList.add('live');
          const tick = (now) => { if (gone()) return; const k = Math.min(1, (now - t0) / ms); fill.style.width = `${(k * 100).toFixed(1)}%`;
            bars.forEach((b, n) => { const v = base[n] * (0.45 + 0.55 * Math.abs(Math.sin(now / 130 + n * 0.7))); b.style.height = `${Math.round(12 + v * 88)}%`; });
            if (k < 1) raf = requestAnimationFrame(tick); else api.stop(); };
          raf = requestAnimationFrame(tick); },
        stop() { cancelAnimationFrame(raf); box.classList.remove('live'); bars.forEach((b) => { b.style.height = '10%'; }); },
      };
      api.stop(); return api;
    }

    // Round screen: tries to load the YouTube player; if there is no video id or it can't load, the text clue stands in.
    function ready() {
      killPlayer();
      const r = rounds[i]; const yt = youtubeFor(r); const secs = clipSecondsFor(r);
      const wave = waveform(r);
      const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, yt ? 'Loading the clip…' : '');
      const playBtn = h('button', { type: 'button', class: 'btn primary big', disabled: yt ? '' : null }, yt ? '▶ Play clip' : '🎧 Audio unavailable');
      holder.replaceChildren(h('div', { id: `nt-yt-${i}` }));
      const input = h('input', { type: 'text', class: 'input', placeholder: 'Who is it?', autocomplete: 'off', 'aria-label': 'Superstar name' });
      const form = h('form', { class: 'guess-form' }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Lock in'));
      form.addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) reveal(r, isCorrect(r, input.value), yt); });
      const giveUp = h('button', { type: 'button', class: 'btn ghost', onClick: () => reveal(r, false, yt) }, 'Give up');
      let audioOk = false; let played = false;
      const skipBtn = h('button', { type: 'button', class: 'btn ghost', onClick: () => reveal(r, false, yt) }, 'Skip this round');
      const textFallback = () => { audioOk = false; playBtn.hidden = true; wave.box.hidden = true; status.textContent = 'The clip could not load. Check your connection, then skip this round.'; if (!skipBtn.isConnected) form.before(skipBtn); };

      function playClip() {
        if (!player || !audioOk) return;
        try { player.seekTo(yt.start, true); player.playVideo(); } catch { return; }
        played = true; status.textContent = `Listening… ${secs}s`; wave.start(secs * 1000); playBtn.textContent = '🔁 Replay';
        clearInterval(poll); const t0 = Date.now();
        poll = setInterval(() => {
          if (gone()) { killPlayer(); return; }
          let t = yt.start; try { t = player.getCurrentTime(); } catch { /* ignore */ }
          if (t >= yt.start + secs || Date.now() - t0 > secs * 1000 + 2500) { stopAll(); wave.stop(); status.textContent = 'Take your time. Replay as much as you like.'; input.focus(); }
        }, 100);
      }
      playBtn.addEventListener('click', playClip);

      content.replaceChildren(h('div', { class: 'nt-box' }, badge(r), h('div', { class: 'nt-mic' }, '🎤'), wave.box, status, playBtn, form, giveUp));
      if (!yt) { textFallback(); return; }
      loadYT().then((YT) => {
        if (gone() || rounds[i] !== r) return;
        player = new YT.Player(`nt-yt-${i}`, { width: '200', height: '200', videoId: yt.id, host: 'https://www.youtube-nocookie.com',
          playerVars: { controls: 0, playsinline: 1, rel: 0, modestbranding: 1, start: yt.start, origin: location.origin },
          events: { onReady: () => { if (gone()) return; audioOk = true; playBtn.disabled = false; status.textContent = `Tap play. You hear ${secs} seconds of the song.`; },
            onError: textFallback } });
        setTimeout(() => { if (!audioOk && !gone() && rounds[i] === r && !played) textFallback(); }, 7000);
      }).catch(() => { if (!gone()) textFallback(); });
    }

    function reveal(r, ok, yt) {
      stopAll();
      results.push(ok);
      const last = i + 1 >= rounds.length;
      const next = h('button', { type: 'button', class: 'btn primary big' }, last ? 'See score ▶' : 'Next round ▶');
      next.addEventListener('click', () => { killPlayer(); if (last) done(); else { i++; ready(); } });
      const secs = clipSecondsFor(r);
      const replay = player && yt ? h('button', { type: 'button', class: 'btn ghost', onClick: () => { try { player.seekTo(yt.start, true); player.playVideo(); } catch { return; } clearInterval(poll); poll = setTimeout(stopAll, secs * 1000); } }, '🔁 Replay the clip') : null;
      content.replaceChildren(h('div', { class: 'nt-box' }, badge(r), h('p', { class: 'status' }, ok ? '✅ Correct!' : '❌ Not this time'), revealCard(r, ok), replay, next));
    }

    function done() {
      const o = buildOutcome(p, results, rounds);
      content.replaceChildren(h('h3', null, `${o.summary} · ${o.tier}`));
      ctx.complete(o);
    }

    content.replaceChildren(h('p', { class: 'prompt dup' }, p.title),
      h('p', { class: 'muted small' }, `Easy ${CLIP_SECONDS.Easy}s · Medium ${CLIP_SECONDS.Medium}s · Hard ${CLIP_SECONDS.Hard}s · Extreme ${CLIP_SECONDS.Extreme}s. Tap play, listen, then guess.`),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onClick: ready }, '🎵 Start')));
  },
};
