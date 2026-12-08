import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { epochDay, dailyIndex, seededShuffle, puzzleNumber, archiveDays, isoFromDay } from '../js/core/daily.js';
import * as store from '../js/core/storage.js';
import { buildShare, SITE_URL } from '../js/core/share.js';
import { resolveSelection, selectorOptions } from '../js/core/data.js';
import { norm, findEntry, withinOneEdit } from '../js/core/match.js';
import { percentile, topPct, overall, ratingLines } from '../js/core/rating.js';
import * as kc from '../js/games/keepcut.js';
import * as au from '../js/games/auction.js';
import * as t5 from '../js/games/top5.js';
import * as tc from '../js/games/twocolumn.js';
import * as dg from '../js/games/draftgrid.js';
import * as sc from '../js/games/scoretarget.js';
import * as tq from '../js/games/tieredquiz.js';
import * as hl from '../js/games/higherlower.js';
import * as ld from '../js/games/ladder.js';
import * as bb from '../js/games/banker.js';
import * as rg from '../js/games/golf.js';
import * as nt from '../js/games/theme.js';
import * as ws from '../scripts/wwe_scrape.mjs';
import * as wi from '../scripts/wwe_images.mjs';
import * as pop from '../scripts/populate_data.mjs';
import { setPortraits, imageFor } from '../js/core/portrait.js';
import { monogram, isImageUrl } from '../js/core/portrait.js';
import { encodeChallenge, decodeChallenge, compareScores, challengeUrl, challengeText, readChallengeFromSearch } from '../js/core/challenge.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const manifest = load('manifest.json'); const D = load('puzzles.json');
const epoch = epochDay(manifest.site.epoch);

// ---------- core ----------
test('daily helpers', () => {
  assert.equal(isoFromDay(epoch), '2026-12-06'); // Daily #1 is Dec 6
  assert.equal(dailyIndex(13, 10, 4), 3); assert.equal(dailyIndex(14, 10, 4), 0); assert.equal(dailyIndex(9, 10, 4), 3);
  assert.equal(puzzleNumber(10, 10), 1); assert.deepEqual(archiveDays(10, 8, 14), [9, 8]);
  assert.deepEqual(seededShuffle([1, 2, 3, 4, 5], 'a'), seededShuffle([1, 2, 3, 4, 5], 'a'));
});
test('match: aliases, accents, one typo', () => {
  assert.equal(norm('Mercedes Moné'), 'mercedes mone'); assert.ok(withinOneEdit('batista', 'batiste'));
  const e = [{ answer: 'Triple H', aliases: ['hhh'] }, { answer: 'Randy Orton', aliases: [] }];
  assert.equal(findEntry(e, 'HHH'), 0); assert.equal(findEntry(e, 'randy ortan'), 1); assert.equal(findEntry(e, 'edge'), -1);
});
test('rating: percentile monotonic, lines', () => {
  assert.ok(percentile(90) > percentile(50) && percentile(50) > percentile(10)); assert.equal(percentile(50), 50);
  assert.equal(overall([{ points: 80 }, { points: 60 }]).points, 70);
  assert.equal(ratingLines(80, [{ points: 80 }]).length, 1); assert.equal(ratingLines(80, [{ points: 80 }, { points: 60 }]).length, 2);
  assert.equal(topPct(50), 50);
});
test('storage: play streaks, daily reset, replay ignored, today points', () => {
  store.useStore(store.createMemoryStore());
  const o = (win, points) => ({ win, points, tier: 't', summary: 's' });
  assert.equal(store.saveResult('keepcut', 'd100', o(true, 80), { daily: true, day: 100 }).streak.current, 1);
  assert.equal(store.saveResult('keepcut', 'd101', o(false, 20), { daily: true, day: 101 }).streak.current, 2); // loss still counts as a play
  assert.equal(store.saveResult('keepcut', 'd101', o(true, 99), { daily: true, day: 101 }).saved, false);
  store.saveResult('ladder', 'd101', o(true, 70), { daily: true, day: 101 });
  assert.deepEqual(store.todayPoints(101).map((x) => x.points).sort(), [20, 70]);
  assert.equal(store.getStreak('keepcut', 103).current, 0);
  assert.equal(store.getStreak('keepcut').best, 2);
  store.saveResult('keepcut', 'p:x', o(true, 90), { daily: false, day: null });
  assert.equal(store.getStreak('keepcut').played, 2);
  assert.equal(store.overallStreak(101), 2);
  assert.equal(store.pruneDaily(102), 3); // d100, d101 keepcut + d101 ladder reset
  assert.equal(store.getResult('keepcut', 'd101'), null); assert.ok(store.getResult('keepcut', 'p:x'));
  assert.equal(store.getStreak('keepcut').best, 2); // streak survives the reset
});
test('buildShare includes RingPoints lines', () => {
  const s = buildShare({ modeTitle: 'Keep / Cut', label: 'Daily #6', puzzleTitle: 'X', outcome: { grid: ['🟩🟥'], summary: '5/6', tier: 'Main Event' }, extra: ['RingPoints 80 · Top 4% (est.)'] });
  assert.equal(s, `🤼 RingGrid · Keep / Cut · Daily #6\nX\n🟩🟥\n5/6 · Main Event\nRingPoints 80 · Top 4% (est.)\n${SITE_URL}`);
});
test('manifest + data: every mode has its key, ids unique, today dated puzzles resolve', () => {
  const live = manifest.modes.filter((m) => m.status === 'live');
  assert.equal(live.length, 12); assert.equal(manifest.modes.length, 12);
  for (const m of live) assert.ok(D[m.dataKey]?.length, m.id);
  for (const m of manifest.modes.filter((x) => x.status === 'stub')) assert.ok(D._preview[m.dataKey]);
  const today = epoch; // 2026-12-06 = Daily #1
  for (const m of live) {
    const pf = { puzzles: D[m.dataKey] };
    const r = resolveSelection(pf, 'daily', today, epoch);
    assert.equal(r.kind, 'daily'); assert.equal(r.puzzle.date, '2026-12-06', m.id);
    assert.equal(resolveSelection(pf, `d:${today + 2}`, today, epoch).kind, 'daily');
    assert.ok(selectorOptions(pf, today, epoch).length >= 1); assert.ok(!selectorOptions(pf, today, epoch).some((o) => /library/i.test(o.group))); assert.equal(selectorOptions(pf, today, epoch)[0].text, "Today's Daily (#1)");
    assert.equal(new Set(pf.puzzles.map((p) => p.id)).size, pf.puzzles.length, `${m.id} dup ids`);
  }
  assert.equal(resolveSelection({ puzzles: D.keep_cut }, 'daily', epoch + 1, epoch).puzzle.id, 'kc-3-5-002'); // dated 12-07 = Daily #2
  assert.equal(resolveSelection({ puzzles: D.keep_cut }, 'p:kc-001', epoch, epoch).kind, 'library');
  assert.deepEqual(archiveDays(epoch + 1, epoch, 14), [epoch]); // Dec 6 moves to Archive on Dec 7
});

// ---------- Keep / Cut ----------
test('keepcut data + dynamic limits (3/3 and 3/5)', () => {
  for (const p of D.keep_cut) {
    assert.equal(p.items.length, p.keepLimit + p.cutLimit, p.id);
    const c = p.items.map((i) => i.consensusKeep).sort((a, b) => b - a);
    assert.notEqual(c[p.keepLimit - 1], c[p.keepLimit], `${p.id} tie at boundary`);
  }
  assert.deepEqual(D.keep_cut.slice(0, 2).map((p) => [p.keepLimit, p.cutLimit]), [[3, 3], [3, 5]]);
});
test('keepcut blind flow: no auto-fill, caps, scoring', () => {
  const p = D.keep_cut[1]; // keep 3 / cut 5
  const st = kc.createState(p); assert.equal(st.order.length, 8);
  const want = kc.consensusKeepSet(p);
  for (let k = 0; k < 3; k++) assert.equal(kc.decide(p, st, 'keep').type, 'ok');
  assert.ok(!kc.isDone(st)); assert.equal(kc.counts(st).cut, 0); // nothing is auto-assigned
  assert.equal(kc.decide(p, st, 'keep').type, 'full'); assert.equal(st.pos, 3);
  for (let k = 0; k < 5; k++) assert.equal(kc.decide(p, st, 'cut').type, 'ok');
  assert.ok(kc.isDone(st)); assert.equal(kc.validateSelection(p, st.picks).ok, true); assert.equal(kc.decide(p, st, 'cut').type, 'done');
  const perfect = Object.fromEntries(p.items.map((_, i) => [i, want.has(i) ? 'keep' : 'cut']));
  const s1 = kc.scoreKeepCut(p, perfect);
  assert.equal(s1.aligned, 8); assert.equal(s1.points, 100); assert.ok(s1.win); assert.equal(s1.tier, 'Main Event');
  const out = p.items.map((_, i) => i).find((i) => !want.has(i));
  const s2 = kc.scoreKeepCut(p, { ...perfect, [[...want][0]]: 'cut', [out]: 'keep' });
  assert.equal(s2.aligned, 6); assert.equal(s2.score, 60); assert.equal(s2.points, 75); assert.ok(!('deepCuts' in s2));
  const full = kc.createState(p);
  for (let k = 0; k < 5; k++) kc.decide(p, full, 'cut');
  assert.equal(kc.decide(p, full, 'cut').type, 'full'); assert.ok(!kc.isDone(full));
  for (let k = 0; k < 3; k++) kc.decide(p, full, 'keep');
  assert.ok(kc.isDone(full)); assert.equal([...kc.buildOutcome(p, { ...st, picks: perfect }).grid[0]].length, 8);
  assert.equal(kc.buildOutcome(p, { ...st, picks: perfect }).summary, '8/8 matched the room');
});

// ---------- Auction ----------
test('auction data valid', () => {
  const heads = D.auction_build.map((p) => p.header);
  assert.deepEqual(heads, ['BUILD A SHOW', 'BUILD A FACTION', 'BUILD A WRESTLER']);
  for (const p of D.auction_build) {
    const n = p.roles.length;
    assert.equal(p.pool.length, p.poolSize, p.id); assert.equal(p.budget, 20); assert.equal(au.slotCount(p), n);
    assert.ok(p.pool.length >= n * 2, p.id);
    assert.ok(p.pool.every((m) => m.idealSlot >= 0 && m.idealSlot < n && m.aiMaxBid >= 0 && m.rating > 0));
  }
  assert.deepEqual(D.auction_build[0].roles.map((r) => r.name), ['Main Event', 'Opener', 'Midcard', 'Hardcore']);
  assert.deepEqual(D.auction_build[1].roles.map((r) => r.name), ['Leader', '#2', 'Wildcard', 'Highflyer', 'Muscle']);
});
test('auction rules: sealed bids, cash, lock-out, $1 claims, passes', () => {
  const p = D.auction_build[0];
  const st = au.createState(p);
  assert.equal(st.money.you, 20); assert.equal(st.phase, 'bid');
  assert.equal(au.resolveBid(p, st, 99).type, 'bid'); // bid clamped to cash
  assert.ok(st.money.you === 0 || st.phase === 'place');
  // Drive a full game: always bid $2 then place in best slot
  const g = au.createState(p); let guard = 0;
  while (g.phase !== 'done' && guard++ < 100) {
    if (g.phase === 'bid') au.resolveBid(p, g, 2);
    else if (g.phase === 'claim') au.claim(p, g, true);
    else if (g.phase === 'place') au.place(p, g, g.cards.you.findIndex((c) => !c));
  }
  assert.equal(g.phase, 'done'); assert.ok(g.cards.you.every(Boolean) && g.cards.rival.every(Boolean));
  assert.ok(g.money.you >= 0 && g.money.rival >= 0);
  const r = au.result(p, g); assert.equal(typeof r.win, 'boolean'); assert.ok(r.points >= 0 && r.points <= 100);
  const o = au.buildOutcome(p, g); assert.equal(o.grid.length, 2);
  // Lock-out: rival at $0 → claim/pass flow
  const l = au.createState(p); l.money.rival = 0; l.i = 0; l.phase = 'claim';
  const item = au.currentItem(p, l);
  assert.equal(au.claim(p, l, false).to, 'rival'); // pass → goes to the $0 side
  assert.equal(au.openCount(l, 'rival'), au.slotCount(p) - 1);
  const l2 = au.createState(p); l2.money.rival = 0; l2.phase = 'claim';
  assert.equal(au.claim(p, l2, true).type, 'claim'); assert.equal(l2.money.you, 19); assert.equal(l2.phase, 'place');
  assert.ok(au.place(p, l2, 3)); assert.ok(l2.cards.you[3]);
  assert.equal(au.cardScore([{ rating: 90, idealSlot: 0 }, { rating: 80, idealSlot: 3 }, null, null, null]).total, 90 + 10 + 80 + 0);
  for (const q of D.auction_build) { // every board plays through to a full reveal in both columns
    const g2 = au.createState(q); let k = 0;
    while (g2.phase !== 'done' && k++ < 100) {
      if (g2.phase === 'bid') au.resolveBid(q, g2, 3); else if (g2.phase === 'claim') au.claim(q, g2, true);
      else au.place(q, g2, g2.cards.you.findIndex((c) => !c));
    }
    assert.equal(g2.phase, 'done', q.id); assert.ok(g2.cards.you.every(Boolean) && g2.cards.rival.every(Boolean));
  }
  assert.ok(item);
});

// ---------- Top 5 ----------
test('top5 data: shuffled order, #1 last, permutation', () => {
  for (const p of D.top5_countdown) { assert.ok(t5.validateOrder(p), p.id); assert.equal(p.entries.length, 5); }
  assert.deepEqual(D.top5_countdown[0].revealOrder, [2, 4, 5, 3, 1]);
  assert.ok(!t5.validateOrder({ ...D.top5_countdown[0], revealOrder: [1, 2, 3, 4, 5] }));
});
test('top5 flow: reveal order, attempts, points, clips', () => {
  const p = D.top5_countdown[0]; const st = t5.createState();
  assert.equal(t5.currentEntry(p, st).rank, 2);
  assert.equal(t5.submit(p, st, 'wrong').type, 'wrong'); assert.equal(t5.submit(p, st, 'rock').type, 'correct'); assert.equal(st.results[0].pts, 10);
  assert.equal(t5.submit(p, st, 'x').type, 'wait'); assert.ok(t5.next(p, st));
  assert.equal(t5.currentEntry(p, st).rank, 4);
  assert.equal(t5.submit(p, st, 'HHH').pts, 20); t5.next(p, st);
  t5.submit(p, st, 'zzz'); assert.equal(t5.submit(p, st, 'qqq').type, 'miss'); t5.next(p, st); // #5 missed
  t5.submit(p, st, 'taker'); t5.next(p, st);
  assert.equal(t5.currentEntry(p, st).rank, 1);
  assert.equal(t5.submit(p, st, 'Stone Cold').pts, 40); t5.next(p, st);
  assert.ok(st.over); const o = t5.buildOutcome(p, st);
  assert.equal(o.grid[0], '🟨🟩🟥🟩🟩'); assert.equal(o.grid[1], '#2 #4 #5 #3 #1'); assert.equal(o.score, 10 + 20 + 0 + 20 + 40); assert.ok(o.win);
  assert.equal(t5.maxScore(p), 120);
  assert.equal(t5.embedFor('https://youtu.be/dQw4w9WgXcQ').kind, 'youtube'); assert.equal(t5.embedFor('https://x.com/a.mp4').kind, 'video');
  assert.equal(t5.embedFor('javascript:alert(1)'), null); assert.equal(t5.embedFor(''), null);
  const q = D.top5_countdown[1]; const s2 = t5.createState(); assert.equal(t5.submit(q, s2, 'not in list').type, 'unknown');
});

// ---------- Guess the Wrestler ----------
test('guess the wrestler: stacked clues, AI pacing, points by hint', () => {
  for (const p of D.two_column_sort) { assert.ok(p.clues.length >= 5 && p.answer); assert.ok(tc.aiSolveRound(p) >= 4 && tc.aiSolveRound(p) <= p.clues.length); }
  const p = D.two_column_sort[0]; let st = tc.createState();
  assert.equal(tc.visibleClues(p, st).length, 1);
  assert.equal(tc.submit(p, st, 'Hulk Hogan').type, 'wrong'); assert.equal(st.round, 2); assert.equal(tc.visibleClues(p, st).length, 2);
  assert.equal(tc.submit(p, st, 'hulk hogan').type, 'dupe');
  assert.equal(tc.skip(p, st).type, 'next'); assert.equal(st.round, 3);
  assert.equal(tc.submit(p, st, 'hhh').type, 'correct'); assert.equal(st.pts, 70); assert.equal(st.winner, 'you');
  const o = tc.buildOutcome(p, st); assert.ok(o.win); assert.equal(o.points, 70);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(tc.pointsForRound), [100, 85, 70, 55, 40, 25, 10]);
  // AI: wild early, never right before its solve round, right at it
  for (const q of D.two_column_sort) { for (let r = 1; r < tc.aiSolveRound(q); r++) assert.equal(tc.aiGuess(q, r).correct, false); assert.equal(tc.aiGuess(q, tc.aiSolveRound(q)).correct, true); }
  // Player guessing on the AI's solve round still wins (player goes first)
  st = tc.createState(); while (st.round < tc.aiSolveRound(p)) tc.skip(p, st);
  assert.equal(tc.submit(p, st, 'Triple H').type, 'correct');
  // Skipping all the way: AI wins at its round
  st = tc.createState(); let g = 0; while (!st.over && g++ < 20) tc.skip(p, st);
  assert.equal(st.winner, 'ai'); assert.equal(tc.buildOutcome(p, st).win, false);
});

// ---------- Draft Grid ----------
test('draft grid: every cell solvable, elimination, scoring', () => {
  const p = D.draft_grid[0];
  for (let c = 0; c < 9; c++) assert.ok(dg.validNames(p, c).length >= 3, `cell ${c}`);
  const st = dg.createState(p);
  assert.equal(dg.guess(p, st, 0, 'zzz').type, 'unknown');
  assert.equal(dg.guess(p, st, 0, 'John Cena').type, 'hit'); // RR x TAG
  assert.equal(dg.guess(p, st, 1, 'John Cena').type, 'dupe'); // used once
  assert.equal(dg.guess(p, st, 1, 'Kane').type, 'miss'); // Kane: no RR → eliminated
  assert.equal(dg.guess(p, st, 1, 'Kane').type, 'dupe');
  assert.equal(st.guessesLeft, 7);
  assert.equal(dg.rarityPts(p.pool.find((e) => e.name === 'Brock Lesnar')), 90);
  const o = dg.buildOutcome(p, st); assert.equal(o.grid.length, 4); assert.equal(o.grid[0], '🔴 Classic'); assert.match(o.summary, /1\/9 cells · 2\/9 guesses/);
});

test('grid: modes, auto-fill, choose, multi-fill, rarity %', () => {
  const p = D.draft_grid[0];
  const easy = dg.createState(p, 'easy'); assert.equal(easy.guessesLeft, Infinity);
  const cl = dg.createState(p); assert.equal(cl.guessesLeft, 9);
  for (let i = 0; i < 12; i++) dg.guess(p, easy, 0, 'Kane' + (i % 1 ? '' : '')); assert.ok(!easy.over); // unlimited never runs out
  const st = dg.createState(p);
  const e = p.pool.find((x) => x.name === 'Edge'); const fits = dg.openFits(p, st, e); assert.ok(fits.length > 1);
  const r = dg.submit(p, st, 'edge'); assert.equal(r.type, 'choose'); assert.deepEqual(r.cells, fits); assert.equal(st.guessesLeft, 9); // nothing spent yet
  const hit = dg.placePending(p, st, [fits[1]]); assert.equal(hit.type, 'hit'); assert.deepEqual(hit.cells, [fits[1]]); assert.equal(hit.pct, 41); assert.equal(st.guessesLeft, 8);
  assert.equal(dg.submit(p, st, 'edge').type, 'dupe');
  // a name fitting exactly one open cell fills automatically
  const solo = dg.createState(p); for (let c = 0; c < 9; c++) if (c !== 4) solo.cells[c] = { idx: 0, pts: 1 };
  const ev = dg.submit(p, solo, 'Randy Orton'); assert.ok(['hit', 'miss'].includes(ev.type));
  // multiFill puzzles can fill several cells with one name (one guess)
  const mp = { ...p, multiFill: true }; const m = dg.createState(mp);
  const ed = dg.submit(mp, m, 'Edge'); assert.equal(ed.type, 'choose');
  const mh = dg.placePending(mp, m, ed.cells.slice(0, 3)); assert.equal(mh.cells.length, 3); assert.equal(m.guessesLeft, 8);
  // cell-aimed typing, giving up, easy scoring
  const a = dg.createState(p, 'easy'); dg.guess(p, a, 0, 'John Cena'); dg.giveUp(a); assert.ok(a.over);
  const o = dg.buildOutcome(p, a); assert.match(o.summary, /Easy/); assert.equal(o.win, false);
  assert.equal(dg.EASY_FACTOR, 0.75);
});

// ---------- Score / Target ----------
test('score target: bust, stand, exact, best possible', () => {
  const p = D.score_target[0]; const idx = (nm) => p.pool.findIndex((e) => e.name === nm);
  let st = sc.createState(); sc.pick(p, st, idx('Randy Orton')); sc.pick(p, st, idx('Brock Lesnar')); assert.equal(sc.pick(p, st, idx('CM Punk')).type, 'ok');
  assert.ok(st.over && st.total === 30); let o = sc.buildOutcome(p, st); assert.equal(o.tier, 'Exact Number'); assert.equal(o.points, 100);
  assert.equal(sc.pick(p, st, idx('Edge')).type, 'invalid'); // board is over
  st = sc.createState(); sc.pick(p, st, idx('John Cena')); assert.equal(sc.pick(p, st, idx('Triple H')).type, 'bust'); assert.equal(sc.pick(p, st, idx('Edge')).type, 'invalid'); // 17 + 14 = 31
  st = sc.createState(); sc.pick(p, st, idx('John Cena')); sc.pick(p, st, idx('Edge')); assert.equal(sc.pick(p, st, idx('Brock Lesnar')).type, 'bust');
  o = sc.buildOutcome(p, st); assert.equal(o.points, 0); assert.equal(o.win, false); assert.equal(o.tier, 'Busted');
  st = sc.createState(); assert.equal(sc.stand(st), false); sc.pick(p, st, idx('Edge')); sc.stand(st);
  assert.equal(sc.buildOutcome(p, st).tier, 'Fell Short'); assert.equal(sc.bestTotal(p), 30);
});

// ---------- Deep Cuts ----------
test('deep cuts: 7 questions, 25s, tier points, impact depth', () => {
  const p = D.tiered_quiz[0];
  assert.equal(p.questions.length, 7); assert.equal(tq.timeLimit(p), 25); assert.equal(tq.maxScore(p), 700);
  for (const q of p.questions) {
    const tiers = new Set(q.answers.map((x) => tq.tierPoints(x.tier)));
    assert.deepEqual([...tiers].sort((x, y) => x - y), [10, 30, 60, 85, 100], q.prompt);
  }
  const q = p.questions[0];
  assert.equal(tq.scoreText(q, 'john cena').points, 10); assert.equal(tq.scoreText(q, 'Hacksaw Jim Duggan').points, 100);
  assert.equal(tq.scoreText(q, 'Lex Lugar').points, 100); // one typo
  assert.equal(tq.scoreText(q, 'Santa Claus').points, 0); assert.equal(tq.scoreText(q, '').tier, 'Missed');
  const st = tq.createState();
  assert.equal(tq.answer(p, st, 'Jim Duggan').points, 100); assert.equal(tq.timeout(p, st).points, 0);
  assert.equal(tq.answer(p, st, 'Triple H').points, 10); assert.equal(st.k, 3);
  while (!st.over) tq.timeout(p, st);
  assert.equal(st.results.length, 7); assert.equal(tq.score(st), 110);
  const o = tq.buildOutcome(p, st); assert.equal(o.max, 700); assert.equal(o.points, Math.round(110 / 7)); assert.equal(o.grid[0].length >= 7, true);
  const depths = [0, 10, 30, 60, 85, 100].map(tq.impactDepth); assert.deepEqual(depths, [...depths].sort((x, y) => x - y)); assert.equal(depths[0], 0);
  const all = tq.createState(); p.questions.forEach((x) => tq.answer(p, all, tq.rarest(x)[0])); assert.equal(tq.score(all), 700); assert.equal(tq.buildOutcome(p, all).points, 100);
});

// ---------- Higher or Lower ----------
test('higher or lower: 20 matchups, winner stays on its side, first miss recorded', () => {
  const p = D.higher_lower[0]; assert.equal(p.contenders.length, 21);
  const st = hl.createState(p); assert.equal(st.total, 20);
  const seen = new Set(); let guard = 0;
  while (!st.over && guard++ < 30) {
    const { left, right } = hl.matchup(st); seen.add(left); seen.add(right);
    const a = p.contenders[left].value; const b = p.contenders[right].value;
    const wrongOnNine = st.k === 8 && a !== b;
    const best = a >= b ? left : right; const worst = best === left ? right : left;
    const r = hl.pick(p, st, wrongOnNine ? worst : best);
    if (a !== b) assert.equal(r.winner, a > b ? left : right);
    if (!st.over) {
      if (r.winnerSide === 'left') { assert.equal(st.left, left); assert.notEqual(st.right, right); } else { assert.equal(st.right, right); assert.notEqual(st.left, left); }
    }
  }
  assert.equal(seen.size, 21); assert.equal(st.results.length, 20); assert.equal(st.firstMiss, 9);
  const o = hl.buildOutcome(p, st);
  assert.equal(o.summary, '19/20 · Streak broke on #9'); assert.match(o.grid.join(''), /💥/); assert.equal(o.grid.length, 2);
  assert.equal(hl.pick(p, st, 0).type, 'over');
});

// ---------- The Ladder ----------
test('ladder: exact ranks, aliases, modes, 1pt per slot + 5 bonus, give up / 5 wrong', () => {
  const p = D.the_ladder[0]; assert.equal(p.entries.length, 10);
  const st = ld.createState();
  const r = ld.guess(p, st, 'randy'); assert.equal(r.type, 'hit'); assert.equal(r.rank, 1);
  assert.equal(ld.guess(p, st, 'Randy Orton').type, 'dupe'); assert.equal(ld.guess(p, st, 'jbl').rank, 4);
  assert.equal(ld.guess(p, st, 'Hulk Hogan').type, 'wrong'); assert.equal(ld.guess(p, st, 'hulk hogan').type, 'dupe'); assert.equal(st.wrongs.length, 1);
  for (const w of ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7']) ld.guess(p, st, w);
  assert.ok(!st.over, 'easy mode: misses never end the ladder'); assert.equal(st.wrongs.length, 8);
  assert.equal(ld.scoreOf(p, st), 2); const o = ld.buildOutcome(p, st);
  assert.match(o.summary, /^2\/15 pts · 2\/10 slots · Easy 8 misses/); assert.equal(o.grid[1], '🟩🟥🟥🟩🟥'); assert.equal(o.win, false); assert.equal(o.points, 13);
  assert.ok(ld.giveUp(st)); assert.ok(st.over); assert.equal(ld.guess(p, st, 'x').type, 'over');
  const st2 = ld.createState(); p.entries.slice(0, 7).forEach((e) => ld.guess(p, st2, e.answer)); ld.giveUp(st2);
  assert.ok(ld.buildOutcome(p, st2).win); assert.equal(ld.scoreOf(p, st2), 7); assert.equal(ld.buildOutcome(p, st2).points, 47);
  // completion bonus
  const full = ld.createState(); p.entries.forEach((e) => ld.guess(p, full, e.answer));
  assert.ok(full.over); assert.equal(ld.scoreOf(p, full), 15); const fo = ld.buildOutcome(p, full); assert.equal(fo.points, 100); assert.equal(fo.tier, 'Perfect Ladder'); assert.equal(fo.max, 15);
  // hard mode: 5 wrong ends it, no give up
  const hd = ld.createState('hard'); assert.equal(ld.giveUp(hd), false); assert.ok(!hd.gaveUp);
  ld.guess(p, hd, 'randy'); for (const w of ['q1', 'q2', 'q3', 'q4']) assert.equal(ld.guess(p, hd, w).type, 'wrong');
  assert.ok(!hd.over); const last = ld.guess(p, hd, 'q5'); assert.ok(last.out && hd.over && hd.failed);
  assert.match(ld.buildOutcome(p, hd).summary, /Hard 5\/5/); assert.equal(ld.buildOutcome(p, hd).grid[0], '🔴 Hard');
});

// ---------- Banker's Board ----------
test("banker: 4 weekly stages of 12 cards, calls after 4/3/2/1 flips, keep or swap", () => {
  const p = D.bankers_board[0]; const run = bb.createRun(p);
  assert.deepEqual(run.slots.map((s) => s.kind), ['single', 'single', 'duo', 'duo']);
  assert.deepEqual(p.stages.map((s) => s.stageId), ['mens_singles', 'womens_singles', 'mens_duo', 'mixed_duo']);
  assert.deepEqual(bb.planRounds(12), [4, 3, 2, 1]); assert.deepEqual(bb.planRounds(11), [3, 3, 2, 1]);
  const b = bb.startBoard(run); assert.equal(b.cards.length, 12);
  assert.equal(bb.eliminate(b, 0), null); assert.ok(bb.hold(b, 0)); assert.equal(b.held, 0); assert.equal(b.left, 4); assert.equal(bb.eliminate(b, 0), null);
  const open = () => bb.remaining(b).filter((i) => i !== b.held)[0];
  let r; for (let i = 0; i < 4; i++) r = bb.eliminate(b, open());
  assert.equal(r.type, 'offer'); assert.ok(p.stages[0].bankerOffers.some((o) => o.id === r.offer.wrestler.id));
  const rem = bb.remaining(b); const avg = Math.round(rem.reduce((a, i) => a + b.cards[i].weeklyFantasyPts, 0) / rem.length); assert.equal(r.offer.avg, avg);
  const gap = (w) => Math.abs(w.weeklyFantasyPts - avg);
  assert.ok(p.stages[0].bankerOffers.every((o) => gap(r.offer.wrestler) <= gap(o)), 'closest offer to the rounded average');
  assert.ok(bb.noDeal(b)); assert.equal(b.phase, 'elim'); assert.equal(b.left, 3);
  for (let i = 0; i < 3; i++) r = bb.eliminate(b, open()); assert.equal(r.type, 'offer'); bb.noDeal(b); assert.equal(b.left, 2);
  for (let i = 0; i < 2; i++) r = bb.eliminate(b, open()); assert.equal(r.type, 'offer'); bb.noDeal(b); assert.equal(b.left, 1);
  r = bb.eliminate(b, open()); assert.equal(r.type, 'offer'); assert.equal(bb.remaining(b).length, 2, 'two cards left at the last call');
  assert.equal(b.usedOffers.length, 4); assert.equal(new Set(b.usedOffers).size, 4);
  bb.noDeal(b); assert.equal(b.phase, 'final');
  const other = open(); const w = bb.finalChoice(b, true); assert.equal(w.id, b.cards[other].id); assert.equal(b.dealt, false);
  // accepting an early call ends the stage with the offered player/duo
  const run2 = bb.createRun(p); const b2 = bb.startBoard(run2); bb.hold(b2, 3); for (const i of [0, 1, 2, 4]) bb.eliminate(b2, i);
  assert.equal(bb.deal(b2).id, b2.offer.wrestler.id); assert.ok(b2.dealt);
  // tiers
  const t = b.cards.map((_, i) => bb.tierOf(b, i)); assert.equal(t.filter((x) => x === 'gold').length, 1); assert.equal(t.filter((x) => x === 'silver').length, 1); assert.equal(t.filter((x) => x === 'bronze').length, 1); assert.equal(t.filter((x) => x === 'base').length, 9);
});
test("banker: duos carry members, no wrestler repeats across stages, roster of 4", () => {
  const p = D.bankers_board[0];
  for (const s of p.stages.filter((x) => x.kind === 'duo')) assert.ok(s.pool.length >= 12 && s.pool.every((d) => d.members.length === 2), s.stageId);
  for (const s of p.stages) assert.ok(s.pool.length >= 12 && s.bankerOffers.length >= 5, s.stageId);
  const seen = new Set();
  for (let n = 0; n < 60; n++) {
    const run = bb.createRun({ ...p, id: `sim${n}` }); let g = 0;
    while (!run.done && g++ < 10) {
      const b = bb.startBoard(run); assert.ok(b.cards.length >= 11, `stage ${run.idx} board size`);
      bb.hold(b, n % b.cards.length);
      let loops = 0; while (b.phase !== 'done' && loops++ < 40) {
        if (b.phase === 'elim') { const i = bb.remaining(b).find((x) => x !== b.held); bb.eliminate(b, i); }
        else if (b.phase === 'offer') { if (n % 3 === 0 && run.idx === 1) bb.deal(b); else bb.noDeal(b); }
        else if (b.phase === 'final') bb.finalChoice(b, n % 2 === 0);
      }
      bb.lockIn(run);
    }
    assert.equal(run.roster.length, 4);
    const names = run.roster.flatMap((w) => bb.membersOf(w).map(norm)); assert.equal(new Set(names).size, names.length, `sim ${n} duplicates: ${names}`);
    assert.ok(bb.buildOutcome(p, run).points >= 0); seen.add(run.roster.map((w) => w.id).join());
  }
  assert.ok(seen.size > 5);
  const o = bb.buildOutcome(p, (() => { const r = bb.createRun(p); r.roster = [p.stages[0].pool[0], p.stages[1].pool[0], p.stages[2].pool[0], p.stages[3].pool[0]]; r.deals = [true, false, false, false]; return r; })());
  assert.equal(o.max, bb.maxScore(p)); assert.match(o.grid[0], /^🏦/);
});

// ---------- Ring Golf ----------
test('ring golf: scale divisor, +10 cap, uncapped option, 3/6/9 rounds', () => {
  const p = D.ring_golf[0]; assert.equal(p.holes.length, 9); assert.equal(rg.capOf(p), null); assert.equal(rg.DEFAULT_HOLES, 5);
  const h3 = p.holes[2]; assert.equal(rg.penalty(p, h3, 1316), 0); assert.equal(rg.penalty(p, h3, 1416), 2); assert.equal(rg.penalty(p, h3, 0), 26);
  assert.equal(rg.penalty({ ...p, maxPenaltyPerHole: 10 }, h3, 0), 10);
  assert.equal(rg.penalty(p, p.holes[0], 17), 0); assert.equal(rg.penalty(p, p.holes[0], 20), 3);
  let st = rg.createState(p, 3); assert.equal(rg.play(p, st, '').type, 'invalid');
  rg.play(p, st, 17); rg.play(p, st, 21); const last = rg.play(p, st, 1316);
  assert.ok(st.over); assert.equal(last.strokes, 0); assert.equal(rg.total(st), 0);
  let o = rg.buildOutcome(p, st); assert.equal(o.points, 100); assert.equal(o.tier, 'Perfect Round'); assert.equal(o.grid[0], '🎯🎯🎯');
  assert.equal(rg.play(p, st, 5).type, 'over');
  st = rg.createState(p, 9); p.holes.forEach(() => rg.play(p, st, 999999)); o = rg.buildOutcome(p, st);
  assert.ok(rg.total(st) > 90); assert.equal(o.points, 0); assert.equal(o.win, false);
  st = rg.createState(p, 6); p.holes.slice(0, 6).forEach((hh) => rg.play(p, st, hh.target + 1)); assert.equal(rg.total(st), 5); assert.equal(rg.buildOutcome(p, st).points, 92); // hole 3 is scaled by 50, so +1 costs 0
  const ai = rg.aiRound(p, 5); assert.deepEqual(ai, rg.aiRound(p, 5)); assert.equal(ai.guesses.length, 5);
  st = rg.createState(p, 5); p.holes.slice(0, 5).forEach((hh, n) => rg.play(p, st, n === 1 ? hh.target + 3 : hh.target));
  const d = rg.decodeDetail(p, rg.buildOutcome(p, st).detail); assert.equal(d.count, 5); assert.equal(d.total, st.strokes.reduce((a, b) => a + b, 0)); assert.equal(rg.decodeDetail(p, 'junk'), null); assert.equal(rg.decodeDetail(p, '4:1,2,3,4'), null);
  assert.equal(decodeChallenge(encodeChallenge({ mode: 'golf', puzzleId: 'x', points: 50, detail: '5:1,2,3,4,5' })).detail, '5:1,2,3,4,5');
});

// ---------- Name That Theme ----------
test('name that theme: 4 tiers, one song each, answers, scoring', () => {
  const p = D.name_that_theme[0]; const tracks = D._shared.theme_tracks; assert.equal(p.countdownSeconds, 3); assert.ok(tracks.length >= 40 && D.name_that_theme.length >= 12); assert.ok(tracks.every((r) => !r.audioUrl && 'videoUrl' in r && 'startSec' in r));
  const r = nt.dailyRounds(p, D._shared); assert.deepEqual(r.map((x) => x.tier), ['Easy', 'Medium', 'Hard', 'Extreme']); assert.deepEqual(r, nt.dailyRounds(p, D._shared));
  for (const tier of ['Easy', 'Medium', 'Hard', 'Extreme']) assert.ok(tracks.filter((x) => x.tier === tier).length >= 8, tier);
  assert.ok(nt.isCorrect(tracks[0], 'stone cold')); assert.ok(nt.isCorrect(tracks[0], 'Steve Austn')); assert.ok(nt.isCorrect(tracks[1], 'CENA'));
  assert.ok(!nt.isCorrect(tracks[1], 'Edge')); assert.ok(!nt.isCorrect(tracks[1], ''));
  let o = nt.buildOutcome(p, [true, true, true, true], r); assert.equal(o.points, 100); assert.equal(o.tier, 'Theme Song Legend'); assert.equal(o.grid[0], '🟩🟩🟩🟩');
  o = nt.buildOutcome(p, [false, false, false, true], r); assert.equal(o.points, Math.round(500 / 11));
  assert.equal(nt.buildOutcome(p, [false, false, false, false], r).points, 0);
  const yt = nt.youtubeFor({ videoUrl: 'https://youtu.be/dQw4w9WgXcQ', startSec: 12 }); assert.deepEqual(yt, { id: 'dQw4w9WgXcQ', start: 12 });
  assert.ok(nt.embedSrc(yt).includes('enablejsapi=1') && nt.embedSrc(yt).includes('start=12'));
  assert.equal(nt.youtubeFor({ videoUrl: '' }), null); assert.equal(nt.youtubeFor({ videoUrl: 'http://youtu.be/dQw4w9WgXcQ' }), null);
});

test('challenge: board-only link (no score yet)', () => {
  const c = decodeChallenge(encodeChallenge({ mode: 'ladder', puzzleId: 'x1', points: null })); assert.deepEqual(c, { mode: 'ladder', puzzleId: 'x1', points: null });
  assert.ok(challengeText({ modeTitle: 'Grid', points: null, url: 'u' }).includes('exact board'));
});
test('challenge links round-trip, compare, reject junk', () => {
  const c = { mode: 'banker', puzzleId: 'bb-week-001', points: 72 };
  assert.deepEqual(decodeChallenge(encodeChallenge(c)), c);
  assert.equal(readChallengeFromSearch(`?challenge=${encodeChallenge(c)}`).puzzleId, 'bb-week-001');
  assert.ok(challengeUrl('https://ringgrid.github.io/', c).startsWith('https://ringgrid.github.io/?challenge='));
  for (const bad of ['', 'nope', '@@@', encodeChallenge({ mode: 'x', puzzleId: 'y', points: 500 })]) assert.equal(decodeChallenge(bad), null);
  assert.equal(readChallengeFromSearch(''), null);
  assert.deepEqual(compareScores(70, 60), { result: 'win', diff: 10 }); assert.equal(compareScores(50, 60).result, 'lose'); assert.equal(compareScores(5, 5).result, 'tie');
});
test('fact fixes in the data', () => {
  const txt = JSON.stringify(D);
  assert.ok(!txt.includes('"name": "John Cena",\n          "value": 16'));
  const cena = [...D.score_target[0].pool, ...D.higher_lower[0].contenders].filter((e) => e.name === 'John Cena');
  assert.ok(cena.length >= 2 && cena.every((e) => e.value === 17));
  assert.equal(D.ring_golf[0].holes[0].target, 17);
});

// ---------- Layout, copy and portraits ----------
test('manifest copy: names, blurbs, categories', () => {
  const by = Object.fromEntries(manifest.modes.map((m) => [m.id, m]));
  assert.equal(by.draftgrid.title, 'Grid'); assert.equal(by.tieredquiz.title, 'Deep Cuts'); assert.equal(by.twocolumn.title, 'Guess the Wrestler'); assert.equal(by.tieredquiz.blurb, 'Name the rarest answer in 25s. Deeper pulls score up to 100.'); assert.equal(by.ladder.title, 'Ladder Challenge');
  assert.equal(by.keepcut.blurb, 'Blind picks, one card at a time. Keep or cut.'); assert.equal(by.keepcut.rules.length, 2);
  assert.ok(!JSON.stringify(by.keepcut).match(/deep|fills up/i));
  assert.equal(by.auction.blurb, 'Head-to-head $20 bidding war.'); assert.equal(by.scoretarget.blurb, "Don't go over, or you lose.");
  assert.equal(by.twocolumn.blurb, 'Guess the wrestler in as few hints as possible. You vs. AI.');
  assert.equal(by.higherlower.blurb, 'How many can you guess correctly?'); assert.equal(by.banker.blurb, 'Deal or No Deal. Beat the banker, build a roster.');
  assert.equal(by.golf.blurb, 'Guess 5 numbers. Lowest total score wins.'); assert.equal(by.theme.blurb, '4 themes, Easy to Extreme. Hear 4 seconds, name the star.');
  assert.equal(by.draftgrid.blurb, 'Can you complete the 3x3 grid? Rarer picks score more.'); assert.equal(by.top5.blurb, 'Shuffle #5–#1 reveals with #1 last and drop in clips.');
  const cats = { draft: ['keepcut', 'auction', 'banker', 'twocolumn'], trivia: ['top5', 'tieredquiz', 'ladder', 'theme'], stat: ['draftgrid', 'scoretarget', 'higherlower', 'golf'] };
  for (const [c, ids] of Object.entries(cats)) for (const id of ids) assert.equal(by[id].category, c, id);
  assert.deepEqual(rg.HOLE_OPTIONS, [5, 9]);
});
test('portrait fallback + clip links', () => {
  assert.equal(monogram('John Cena'), 'JC'); assert.equal(monogram('Edge'), 'E'); assert.equal(monogram('Stone Cold Steve Austin'), 'SA'); assert.equal(monogram(''), '?');
  assert.ok(isImageUrl('https://x.com/a.png')); assert.ok(isImageUrl('img/cena.jpg')); assert.ok(!isImageUrl('')); assert.ok(!isImageUrl('javascript:alert(1)'));
});


// ---------- Round E: four new modes ----------
test('banker fantasy box score: key, actual totals, banker lineup', () => {
  assert.equal(bb.scoreBox({ appearances: 1, promos: 2, finishers: 1, wins: 1, titleDefenses: 1, titleWins: 0, losses: 1 }), 2 + 3 + 2 + 5 + 6 - 2);
  assert.equal(bb.scoreBox({ titleWins: 1 }), 10); assert.equal(bb.SCORING_KEY.promo, 1.5);
  const p = D.bankers_board[0];
  for (const st of p.stages) for (const w of [...st.pool, ...st.bankerOffers]) {
    assert.ok(w.box && Object.keys(w.box).every((s) => bb.SHOWS.includes(s)), w.name); assert.equal(bb.actualOf(w), w.actualPts, w.name);
  }
  const run = bb.createRun(p); p.stages.forEach((st) => run.roster.push({ ...st.pool[st.pool.length - 1], slot: st.label }));
  const r = bb.slateResult(p, run.roster); assert.equal(r.banker.length, 4);
  const mine = new Set(run.roster.flatMap((w) => bb.membersOf(w).map(norm))); const his = r.banker.flatMap((w) => bb.membersOf(w).map(norm));
  assert.ok(his.every((m) => !mine.has(m)), 'no wrestler on both lineups'); assert.equal(new Set(his).size, his.length);
  assert.equal(r.mine, run.roster.reduce((s, w) => s + bb.actualOf(w), 0));
});
test('portraits: auto lookup by name, own imageUrl wins, script helpers', () => {
  setPortraits({ [norm('John Cena')]: 'https://upload.wikimedia.org/x/cena.jpg' });
  assert.equal(imageFor('john cena', ''), 'https://upload.wikimedia.org/x/cena.jpg'); assert.equal(imageFor('John Cena', 'https://a.com/b.png'), 'https://a.com/b.png'); assert.equal(imageFor('Nobody', ''), ''); setPortraits({});
  assert.ok(pop.ROSTER.length >= 200); assert.ok(new Set(pop.ROSTER.map((e) => pop.norm(e.name))).size >= 190);
  const ok = pop.parsePageImages({ query: { normalized: [{ from: 'john cena', to: 'John Cena' }], redirects: [{ from: 'The Rock', to: 'Dwayne Johnson' }], pages: { 1: { title: 'John Cena', thumbnail: { source: 'https://upload.wikimedia.org/a.jpg' } }, 2: { title: 'Dwayne Johnson', thumbnail: { source: 'https://evil.example/b.jpg' } } } } }, ['john cena', 'The Rock']);
  assert.deepEqual(ok, { 'john cena': 'https://upload.wikimedia.org/a.jpg' });
  const rows = pop.parseSearch('abcdefghijk\tA\t100\tWWE\nabcdefghijl\tB\t50\tFan\nbad\tx\t1'); assert.equal(rows.length, 2); assert.equal(pop.pickBest(rows).id, 'abcdefghijk');
  assert.equal(pop.pickBest([{ id: 'x', duration: 5000, channel: 'WWE' }]), null);
});

test('wwe scraper helpers parse links, brand, name, image', () => {
  const html = '<meta property="og:image" content="https://www.wwe.com/f/styles/og_image/public/all/2025/a.jpg"><meta name="twitter:image" content="https://www.wwe.com/f/styles/wwe_large/public/all/2025/a.jpg"><img src="https://www.wwe.com/f/styles/wwe_show_logo_l/public/all/2024/09/Smackdown_LOGO--c8.png"><h1>Alexa Bliss</h1><a href="/superstars/aj-lee">x</a><a href="https://www.wwe.com/superstars/tozawa">y</a>';
  assert.deepEqual(ws.profileLinks(html), ['aj-lee', 'tozawa']);
  assert.equal(ws.brandOf(html), 'SmackDown'); assert.equal(ws.nameOf(html), 'Alexa Bliss');
  const pi = ws.pickImage(html); assert.equal(pi.kind, 'share-photo'); assert.ok(pi.image.includes('wwe_large'));
  assert.equal(ws.brandOf('<h1>Legend</h1>'), '');
  const grid = '<a href="/superstars/angel" title="Angel"><picture><source srcset="/f/styles/wwe_1_1_m__composite/public/2026/a_PROFILE.png 320w, /f/styles/wwe_1_1_460__composite/public/2026/a_PROFILE.png 460w"><img src="/f/styles/wwe_1_1_m__composite/public/2026/a_PROFILE.png"></picture></a><a href="/superstars/angel">Angel</a><a href="/superstars/berto" title="Berto"><img src="/f/styles/wwe_1_1_460__composite/public/b_PROFILE.png"></a>';
  const tiles = ws.parseTiles(grid); assert.equal(tiles.length, 2); assert.equal(tiles[0].name, 'Angel'); assert.equal(tiles[0].image, 'https://www.wwe.com/f/styles/wwe_1_1_m__composite/public/2026/a_PROFILE.png'); assert.equal(tiles[1].image, 'https://www.wwe.com/f/styles/wwe_1_1_m__composite/public/b_PROFILE.png');
  const fl = ws.findFilters('<select><option value="All">ALL SUPERSTARS</option><option value="40001050">Raw</option><option value="10632704">Hall of Fame</option></select>');
  assert.deepEqual(fl, { Raw: '40001050', 'Hall of Fame': '10632704' });
  assert.deepEqual(ws.parseTiles(ws.gridOnly('<a href="/superstars/champ">C</a><div class="view view-current-superstar"><a href="/superstars/a" title="A"></a>')).map((x) => x.slug), ['a']);
  assert.ok(ws.ajaxUrl('40001050', 2).includes('field_superstar_type_target_id=40001050&page=2')); assert.ok(!ws.ajaxUrl('', 1).includes('field_superstar'));
  assert.ok(ws.htmlFromAjax(JSON.stringify({ 0: { command: 'settings' }, 1: { command: 'insert', data: '<a href="/superstars/x">X</a>' } })).includes('/superstars/x'));
  assert.deepEqual(ws.brandsOf('<img src="x/wwe_show_logo_l/Smackdown_LOGO.png"><img src="x/wwe_show_logo_l/AAA_LOGO.png"><h1>A</h1>'), ['SmackDown', 'AAA']);
});

test('wwe image saver: local names, scope, map rewrite', () => {
  assert.equal(wi.localName('Bron-Breakker'), 'img/portraits/bron-breakker.png'); assert.equal(wi.localName('a b/c'), 'img/portraits/a-b-c.png');
  const people = [{ slug: 'a', name: 'A', image: 'https://x/a.png', groups: ['Current Superstars'], brands: [] }, { slug: 'b', name: 'B', image: 'https://x/b.png', groups: ['WWE Alumni'], brands: [] }, { slug: 'c', name: 'C', image: '', groups: ['Current Superstars'], brands: [] }];
  assert.deepEqual(wi.wanted(people).map((p) => p.slug), ['a']); assert.deepEqual(wi.wanted(people, true).map((p) => p.slug), ['a', 'b']);
  const r = wi.rewriteMap({ a: 'https://x/a.png', 'a alias': 'https://x/a.png', b: 'https://x/b.png' }, people, new Set(['a']));
  assert.equal(r.changed, 2); assert.equal(r.map.a, 'img/portraits/a.png'); assert.equal(r.map.b, 'https://x/b.png');
});

console.log(`\n${n} tests passed`);
