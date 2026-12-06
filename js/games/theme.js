// Name That Theme — 10 rounds (3 Easy, 3 Medium, 3 Hard, 1 Impossible), 3-second countdown, reveal card.
// Web mode shows a text clue. For videos, load your own local clips (never uploaded or stored in the repo).
// Host Mode plays the whole thing hands-free for screen recording.
import { h } from '../core/dom.js';
import { findEntry } from '../core/match.js';
import { clamp } from '../core/rating.js';

// ---------- pure logic (unit-tested) ----------
export const WEIGHT = { Easy: 1, Medium: 2, Hard: 3, Impossible: 5 };
export const weightOf = (r) => WEIGHT[r.tier] ?? 1;
export const isCorrect = (round, text) => findEntry([round], text, (r) => [r.answer, ...(r.aliases || [])]) === 0;

export function tierCounts(rounds) {
  const out = {};
  for (const r of rounds) out[r.tier] = (out[r.tier] || 0) + 1;
  return out;
}

// Natural sort so "clip2" comes before "clip10"; clip i goes to round i.
export const naturalSort = (names) => [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
export function assignClips(fileNames, roundCount) {
  const sorted = naturalSort(fileNames);
  return Array.from({ length: roundCount }, (_, i) => (i < sorted.length ? sorted[i] : null));
}

export function buildOutcome(p, results) { // results: boolean[] aligned with p.rounds
  const total = p.rounds.reduce((s, r) => s + weightOf(r), 0);
  const earned = p.rounds.reduce((s, r, i) => s + (results[i] ? weightOf(r) : 0), 0);
  const points = clamp(Math.round((100 * earned) / total), 0, 100);
  const right = results.filter(Boolean).length;
  const tiers = ['Easy', 'Medium', 'Hard', 'Impossible'];
  const grid = [tiers.map((t) => p.rounds.map((r, i) => (r.tier === t ? (results[i] ? '🟩' : '🟥') : '')).join('')).filter(Boolean).join(' ')];
  return { win: points >= 60, points, score: earned, max: total,
    tier: points >= 90 ? 'Theme Song Legend' : points >= 60 ? 'Sharp Ears' : points >= 30 ? 'Casual Listener' : 'Tone Deaf',
    summary: `${right}/${p.rounds.length} themes`, grid };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- UI ----------
export default {
  id: 'theme',
  mount(el, ctx) {
    const p = ctx.puzzle;
    const secs = p.countdownSeconds ?? 3;
    let clips = []; // object URLs aligned with rounds (local files only)
    let cancel = false;
    const gone = () => cancel || !stage.isConnected; // also stops when you leave the page
    const stage = h('div', { class: 'nt' });
    const audio = h('audio', { preload: 'auto' });
    const fileInput = h('input', { type: 'file', accept: 'audio/*,video/*', multiple: true, class: 'sr-only', id: 'nt-files' });
    const fileInfo = h('span', { class: 'muted small' }, p.rounds.some((r) => r.audioUrl) ? '' : 'No clips loaded — text clues will be used.');

    fileInput.addEventListener('change', () => {
      clips.forEach((u) => u && URL.revokeObjectURL(u));
      const files = [...fileInput.files];
      const order = assignClips(files.map((f) => f.name), p.rounds.length);
      clips = order.map((nm) => { const f = files.find((x) => x.name === nm); return f ? URL.createObjectURL(f) : null; });
      fileInfo.textContent = `${files.length} clip${files.length === 1 ? '' : 's'} loaded (sorted by file name, clip 1 → round 1). Stays on this device.`;
    });
    const srcFor = (i) => clips[i] || p.rounds[i].audioUrl || '';

    const tools = h('div', { class: 'nt-tools' },
      h('label', { class: 'btn ghost', for: 'nt-files' }, '📂 Load my clips'), fileInput, fileInfo);

    const badge = (r, i) => h('div', { class: `nt-badge ${r.tier.toLowerCase()}` }, `Round ${i + 1}/${p.rounds.length} · ${r.tier}`);
    const clueCard = (r) => h('div', { class: 'nt-clue' }, h('span', null, 'CLUE'), h('strong', null, r.lyricOrClue || '🎧 Listen…'));
    const revealCard = (r, ok) => h('div', { class: `nt-reveal${ok === false ? ' bad' : ok ? ' good' : ''}` },
      h('span', null, 'THE ANSWER'), h('strong', null, r.answer), h('em', null, `“${r.themeTitle}”`));

    async function countdown(box) {
      for (let n = secs; n > 0; n--) { box.replaceChildren(h('div', { class: 'nt-count' }, String(n))); await sleep(1000); if (gone()) { audio.pause(); return false; } }
      return true;
    }
    function playClip(i) {
      const s = srcFor(i);
      if (!s) return;
      audio.src = s; audio.currentTime = 0;
      audio.play().catch(() => {});
    }

    // ---- web mode ----
    function webMode() {
      cancel = false;
      const results = [];
      let i = 0;
      const box = h('div', { class: 'nt-box' });
      stage.replaceChildren(box);

      function ready() {
        const r = p.rounds[i];
        const go = h('button', { type: 'button', class: 'btn primary big' }, `▶ Start round ${i + 1}`);
        go.addEventListener('click', async () => {
          const c = h('div'); box.replaceChildren(badge(r, i), c);
          if (!(await countdown(c))) return;
          guess();
        });
        box.replaceChildren(badge(r, i), h('p', { class: 'muted' }, `A ${secs}-second countdown, then your clue.`), go);
      }
      function guess() {
        const r = p.rounds[i];
        playClip(i);
        const input = h('input', { type: 'text', class: 'input', placeholder: 'Who is it?', autocomplete: 'off', 'aria-label': 'Superstar name' });
        const form = h('form', { class: 'guess-form' }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Lock in'));
        form.addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) reveal(isCorrect(r, input.value)); });
        const skip = h('button', { type: 'button', class: 'btn ghost', onClick: () => reveal(false) }, 'Give up');
        box.replaceChildren(badge(r, i), clueCard(r), srcFor(i) ? h('button', { type: 'button', class: 'btn ghost', onClick: () => playClip(i) }, '🔁 Replay clip') : null, form, skip);
        input.focus();
      }
      function reveal(ok) {
        audio.pause();
        const r = p.rounds[i]; results.push(ok);
        const last = i + 1 >= p.rounds.length;
        const nextBtn = h('button', { type: 'button', class: 'btn primary big' }, last ? 'See score ▶' : 'Next round ▶');
        nextBtn.addEventListener('click', () => { if (last) done(); else { i++; ready(); } });
        box.replaceChildren(badge(r, i), h('p', { class: 'status' }, ok ? '✅ Correct!' : '❌ Not this time'), revealCard(r, ok), nextBtn);
      }
      function done() {
        const o = buildOutcome(p, results);
        box.replaceChildren(h('h3', null, `${o.summary} · ${o.tier}`));
        ctx.complete(o);
      }
      ready();
    }

    // ---- host (recording) mode: no input, no scoring ----
    async function hostMode() {
      cancel = false;
      const box = h('div', { class: 'nt-box host' });
      const stop = h('button', { type: 'button', class: 'btn ghost', onClick: () => { cancel = true; audio.pause(); intro(); } }, '⏹ Stop');
      stage.replaceChildren(box, h('div', { class: 'actions' }, stop));
      const clipMs = (p.clipSeconds ?? 10) * 1000;
      for (let i = 0; i < p.rounds.length && !gone(); i++) {
        const r = p.rounds[i];
        const c = h('div'); box.replaceChildren(badge(r, i), c);
        if (!(await countdown(c))) return;
        playClip(i);
        box.replaceChildren(badge(r, i), clueCard(r));
        await sleep(clipMs); if (gone()) { audio.pause(); return; }
        audio.pause();
        box.replaceChildren(badge(r, i), revealCard(r));
        await sleep(4000);
      }
      if (!gone()) { box.replaceChildren(h('h3', null, '🎬 That’s a wrap!')); }
    }

    function intro() {
      const counts = tierCounts(p.rounds);
      stage.replaceChildren(h('p', { class: 'prompt' }, p.title),
        h('p', { class: 'muted small' }, Object.entries(counts).map(([t, n]) => `${n} ${t}`).join(' · ')),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary big', onClick: webMode }, '🎵 Play'),
          h('button', { type: 'button', class: 'btn ghost big', onClick: hostMode }, '🎬 Host Mode (for recording)')));
    }

    el.replaceChildren(tools, stage, audio);
    intro();
  },
};
