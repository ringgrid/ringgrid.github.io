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
import { encodeChallenge, decodeChallenge, compareScores, challengeUrl, readChallengeFromSearch } from '../js/core/challenge.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const manifest = load('manifest.json'); const D = load('puzzles.json');
const epoch = epochDay(manifest.site.epoch);

// ---------- core ----------
test('daily helpers', () => {
  assert.equal(isoFromDay(epoch), '2026-12-01');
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
  const today = epoch + 5; // 2026-12-06
  for (const m of live) {
    const pf = { puzzles: D[m.dataKey] };
    const r = resolveSelection(pf, 'daily', today, epoch);
    assert.equal(r.kind, 'daily'); assert.equal(r.puzzle.date, '2026-12-06', m.id);
    assert.equal(resolveSelection(pf, `d:${today + 2}`, today, epoch).kind, 'daily');
    assert.ok(selectorOptions(pf, today, epoch).length > 5);
    assert.equal(new Set(pf.puzzles.map((p) => p.id)).size, pf.puzzles.length, `${m.id} dup ids`);
  }
  assert.equal(resolveSelection({ puzzles: D.keep_cut }, 'daily', epoch + 6, epoch).puzzle.id, 'kc-3-5-002'); // dated 12-07
  assert.equal(resolveSelection({ puzzles: D.keep_cut }, 'p:kc-001', epoch + 5, epoch).kind, 'library');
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
test('keepcut blind flow: caps, auto-fill, scoring + deep-cut bonus', () => {
  const p = D.keep_cut[1]; // keep 3 / cut 5
  const st = kc.createState(p);
  assert.equal(st.order.length, 8);
  const want = kc.consensusKeepSet(p);
  for (let k = 0; k < 3; k++) assert.equal(kc.decide(p, st, 'keep').type, 'ok');
  assert.ok(kc.isDone(st) && st.forced.length === 5 && kc.counts(st).cut === 5); // keep full → rest forced to cut
  assert.equal(kc.validateSelection(p, st.picks).ok, true);
  // perfect run: put consensus keeps in KEEP
  const perfect = Object.fromEntries(p.items.map((_, i) => [i, want.has(i) ? 'keep' : 'cut']));
  const s = kc.scoreKeepCut(p, perfect);
  assert.equal(s.aligned, 8); assert.equal(s.points, 100); assert.ok(s.win); assert.equal(s.tier, 'Main Event');
  // swap one keep with a deep cut: loses alignment but earns bonus, still below perfect
  const keeps = [...want]; const out = p.items.map((_, i) => i).find((i) => !want.has(i) && p.items[i].rarityBonus >= 30);
  const swapped = { ...perfect, [keeps[0]]: 'cut', [out]: 'keep' };
  const s2 = kc.scoreKeepCut(p, swapped);
  assert.equal(s2.deepCuts, 1); assert.equal(s2.aligned, 6); assert.ok(s2.score < s.score && s2.score > 6 * 10);
  const full = kc.createState(p);
  kc.decide(p, full, 'cut'); kc.decide(p, full, 'cut'); kc.decide(p, full, 'cut'); kc.decide(p, full, 'cut'); kc.decide(p, full, 'cut');
  assert.equal(kc.decide(p, kc.createState(p), 'keep').type, 'ok');
  assert.ok(kc.isDone(full)); assert.equal(kc.counts(full).keep, 3); // cut full → rest forced to keep
  assert.equal([...kc.buildOutcome(p, { ...st, picks: perfect, order: st.order }).grid[0]].length, 8);
});

// ---------- Auction ----------
test('auction data valid', () => {
  for (const p of D.auction_build) {
    assert.equal(p.pool.length, p.poolSize, p.id); assert.equal(p.budget, 20); assert.equal(p.slotsPerPlayer, 5);
    assert.ok(p.pool.every((m) => m.idealSlot >= 0 && m.idealSlot <= 4 && m.aiMaxBid >= 0));
  }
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
  assert.equal(au.openCount(l, 'rival'), 4);
  const l2 = au.createState(p); l2.money.rival = 0; l2.phase = 'claim';
  assert.equal(au.claim(p, l2, true).type, 'claim'); assert.equal(l2.money.you, 19); assert.equal(l2.phase, 'place');
  assert.ok(au.place(p, l2, 4)); assert.ok(l2.cards.you[4]);
  assert.equal(au.cardScore([{ rating: 90, idealSlot: 0 }, { rating: 80, idealSlot: 3 }, null, null, null]).total, 90 + 10 + 80 + 0);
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

// ---------- Guess the Category ----------
test('guess the category: calls drop into columns, unlock, win/lose, skip turn', () => {
  const p = D.two_column_sort[0];
  const st = tc.createState(p);
  const idxOf = (name) => p.pool.findIndex((c) => c.name === name);
  assert.equal(tc.call(p, st, 'rival', 0).type, 'invalid'); // not their turn
  const punk = idxOf('CM Punk');
  assert.equal(tc.call(p, st, 'you', punk).hit, true); assert.deepEqual(st.columns.B, [punk]); assert.equal(st.turn, 'rival');
  assert.equal(tc.canGuess(p, st, 'you'), false); assert.equal(tc.guess(p, st, 'you', 'x').type, 'invalid');
  st.turn = 'you'; assert.equal(tc.call(p, st, 'you', idxOf('Rey Mysterio')).hit, false);
  st.turn = 'you'; tc.call(p, st, 'you', idxOf('Edge')); st.turn = 'you'; tc.call(p, st, 'you', idxOf('Bray Wyatt'));
  assert.ok(tc.canGuess(p, st, 'you')); st.turn = 'you';
  const wrong = tc.categoryOptions(p).find((c) => c !== p.playerBSecretCategory);
  assert.equal(tc.guess(p, st, 'you', wrong).ok, false); assert.equal(st.skip.you, 1);
  assert.equal(st.turn, 'rival'); // rival's turn; after it, you are skipped
  st.turn = 'rival'; tc.call(p, st, 'rival', st.remaining[0]); assert.equal(st.turn, 'rival'); // you skip, rival goes again
  st.turn = 'you';
  const ev = tc.guess(p, st, 'you', p.playerBSecretCategory);
  assert.ok(ev.ok && st.over && st.winner === 'you');
  const o = tc.buildOutcome(p, st); assert.ok(o.win && o.points >= 60 && o.grid[0].startsWith('YOU ') && o.grid[0].endsWith('🎯'));
  assert.ok(tc.categoryOptions(p).includes(p.playerBSecretCategory) && !tc.categoryOptions(p).includes(p.playerASecretCategory));
  // AI plays itself to a finish deterministically
  const a = tc.createState(p); let g = 0; while (!a.over && g++ < 40) { if (a.turn === 'you') tc.call(p, a, 'you', a.remaining[0]); else tc.aiMove(p, a); }
  assert.ok(a.over);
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
  const o = dg.buildOutcome(p, st); assert.equal(o.grid.length, 3); assert.match(o.summary, /1\/9 cells · 2\/9 guesses/);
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

// ---------- Tiered Quiz ----------
test('tiered quiz: 10/30/60/85/100, bank vs risk', () => {
  const p = D.tiered_quiz[0];
  assert.deepEqual(p.tiers.map((t) => t.points), [10, 30, 60, 85, 100]); assert.equal(tq.maxScore(p), 285);
  let st = tq.createState();
  for (let i = 0; i < 3; i++) assert.equal(tq.answer(p, st, p.tiers[i].answer).type, 'right');
  assert.ok(tq.bank(st)); assert.equal(tq.finalScore(st), 100);
  let o = tq.buildOutcome(p, st); assert.equal(o.grid[0], '🟩🟩🟩⬜⬜ 🏦'); assert.ok(o.win); assert.equal(o.tier, 'Midcard');
  st = tq.createState(); assert.equal(tq.bank(st), false); tq.answer(p, st, p.tiers[0].answer); tq.answer(p, st, 'wrong');
  assert.equal(tq.finalScore(st), 0); assert.equal(tq.buildOutcome(p, st).win, false);
  st = tq.createState(); p.tiers.forEach((t) => tq.answer(p, st, t.answer)); assert.ok(st.over);
  o = tq.buildOutcome(p, st); assert.equal(o.points, 100); assert.equal(o.tier, 'Hall of Fame');
});

// ---------- Higher or Lower ----------
test('higher or lower: 20 matchups, winner stays, first miss recorded', () => {
  const p = D.higher_lower[0];
  assert.equal(p.contenders.length, 21);
  const st = hl.createState(p); assert.equal(st.total, 20);
  let guard = 0;
  while (!st.over && guard++ < 30) {
    const { champ, challenger } = hl.matchup(st);
    const a = p.contenders[champ].value; const b = p.contenders[challenger].value;
    const wrongOnNine = st.k === 8;
    const best = b > a ? challenger : champ; const worst = best === champ ? challenger : champ;
    const r = hl.pick(p, st, wrongOnNine && a !== b ? worst : best);
    assert.equal(r.winner, b > a ? challenger : champ); assert.equal(st.champ, r.winner);
  }
  assert.equal(st.results.length, 20); assert.equal(st.firstMiss, 9);
  const o = hl.buildOutcome(p, st);
  assert.equal(o.summary, '19/20 · Streak broke on #9'); assert.match(o.grid.join(''), /💥/); assert.equal(o.grid.length, 2);
  assert.equal(hl.pick(p, st, 0).type, 'over');
});

// ---------- The Ladder ----------
test('ladder: fills exact ranks, aliases, wrong limit, give up', () => {
  const p = D.the_ladder[0]; assert.equal(p.entries.length, 10);
  const st = ld.createState();
  const r = ld.guess(p, st, 'randy'); assert.equal(r.type, 'hit'); assert.equal(r.rank, 1);
  assert.equal(ld.guess(p, st, 'Randy Orton').type, 'dupe'); assert.equal(ld.guess(p, st, 'jbl').rank, 4);
  assert.equal(ld.guess(p, st, 'Hulk Hogan').type, 'wrong'); assert.equal(ld.guess(p, st, 'hulk hogan').type, 'dupe'); assert.equal(st.wrongs.length, 1);
  for (const w of ['a1', 'b2', 'c3', 'd4']) ld.guess(p, st, w);
  assert.ok(st.over); const o = ld.buildOutcome(p, st);
  assert.equal(o.summary, '2/10 · 5 wrong'); assert.equal(o.grid[0], '🟩🟥🟥🟩🟥'); assert.equal(o.win, false);
  const st2 = ld.createState(); p.entries.slice(0, 7).forEach((e) => ld.guess(p, st2, e.answer)); ld.giveUp(st2);
  assert.ok(ld.buildOutcome(p, st2).win); assert.equal(ld.buildOutcome(p, st2).points, 70);
  const st3 = ld.createState(); p.entries.forEach((e) => ld.guess(p, st3, e.answer)); assert.ok(st3.over); assert.equal(ld.buildOutcome(p, st3).tier, 'Perfect Ladder');
});

// ---------- Banker's Board ----------
test("banker: 6 slots (4 men, 2 women), 12-card boards, banker offers, deal / no deal / swap", () => {
  const p = D.bankers_board[0]; const run = bb.createRun(p);
  assert.equal(run.slots.length, 6); assert.deepEqual(run.slots.map((s) => s.gender), ['m', 'w', 'm', 'm', 'm', 'w']);
  assert.deepEqual(bb.planRounds(12), [4, 4, 1, 1]); assert.deepEqual(bb.planRounds(11), [4, 3, 1, 1]);
  const b = bb.startBoard(run); assert.equal(b.cards.length, 12);
  assert.equal(bb.eliminate(b, 0), null); assert.ok(bb.hold(b, 0)); assert.equal(b.held, 0); assert.equal(bb.eliminate(b, 0), null);
  let r; for (let i = 1; i <= 4; i++) r = bb.eliminate(b, i);
  assert.equal(r.type, 'offer'); assert.ok(p.stages[0].bankerOffers.some((o) => o.id === r.offer.wrestler.id));
  const rem = bb.remaining(b); const avg = Math.round(rem.reduce((a, i) => a + b.cards[i].weeklyFantasyPts, 0) / rem.length);
  const gap = (o) => Math.abs(o.weeklyFantasyPts - avg);
  assert.ok(p.stages[0].bankerOffers.every((o) => gap(r.offer.wrestler) <= gap(o)), 'closest offer to the rounded average');
  assert.ok(bb.noDeal(b)); assert.equal(b.phase, 'elim'); assert.equal(b.left, 4);
  let k = 0; for (let i = 5; k < 4; i++) { if (i !== 0) { r = bb.eliminate(b, i); k++; } }
  assert.equal(r.type, 'offer'); bb.noDeal(b); assert.equal(b.left, 1);
  const open = () => bb.remaining(b).filter((i) => i !== b.held)[0];
  r = bb.eliminate(b, open()); assert.equal(r.type, 'offer'); bb.noDeal(b);
  r = bb.eliminate(b, open()); assert.equal(r.type, 'final'); assert.equal(bb.remaining(b).length, 2);
  const other = open(); const w = bb.finalChoice(b, true); assert.equal(w.id, b.cards[other].id); assert.equal(b.dealt, false);
  const run2 = bb.createRun(p); const b2 = bb.startBoard(run2); bb.hold(b2, 3); for (const i of [0, 1, 2, 4]) bb.eliminate(b2, i);
  assert.equal(bb.deal(b2).id, b2.offer.wrestler.id); assert.ok(b2.dealt);
});
test("banker: simulated runs never duplicate a wrestler and always fill 6 spots", () => {
  const p = D.bankers_board[0];
  for (let seed = 1; seed <= 60; seed++) {
    let x = seed * 2654435761 % 4294967296; const rnd = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; };
    const run = bb.createRun(p);
    while (!run.done) {
      const b = bb.startBoard(run); const owned = bb.ownedIds(run);
      assert.ok(b.cards.every((c) => !owned.has(c.id)) && b.offers.every((c) => !owned.has(c.id)), 'owned wrestlers are removed');
      bb.hold(b, Math.floor(rnd() * b.cards.length));
      let guard = 0;
      while (b.phase !== 'done' && guard++ < 50) {
        if (b.phase === 'elim') { const c = bb.remaining(b).filter((i) => i !== b.held); bb.eliminate(b, c[Math.floor(rnd() * c.length)]); }
        else if (b.phase === 'offer') { if (rnd() < 0.3) bb.deal(b); else bb.noDeal(b); }
        else if (b.phase === 'final') bb.finalChoice(b, rnd() < 0.5);
      }
      assert.equal(b.phase, 'done'); bb.lockIn(run);
    }
    assert.equal(run.roster.length, 6); assert.equal(new Set(run.roster.map((w) => w.id)).size, 6);
    const o = bb.buildOutcome(p, run); assert.ok(o.points >= 0 && o.points <= 100); assert.equal(o.grid[0].split(' ').length, 6);
    assert.equal(o.score, run.roster.reduce((a, w) => a + w.weeklyFantasyPts, 0));
  }
  assert.ok(bb.maxScore(p) > 100);
});

// ---------- Ring Golf ----------
test('ring golf: scale divisor, +10 cap, uncapped option, 3/6/9 rounds', () => {
  const p = D.ring_golf[0]; assert.equal(p.holes.length, 9); assert.equal(rg.capOf(p), 10);
  const h3 = p.holes[2]; assert.equal(rg.penalty(p, h3, 1316), 0); assert.equal(rg.penalty(p, h3, 1416), 2); assert.equal(rg.penalty(p, h3, 0), 10);
  assert.equal(rg.penalty({ ...p, maxPenaltyPerHole: undefined }, h3, 0), 26);
  assert.equal(rg.penalty(p, p.holes[0], 17), 0); assert.equal(rg.penalty(p, p.holes[0], 20), 3);
  let st = rg.createState(p, 3); assert.equal(rg.play(p, st, '').type, 'invalid');
  rg.play(p, st, 17); rg.play(p, st, 21); const last = rg.play(p, st, 1316);
  assert.ok(st.over); assert.equal(last.strokes, 0); assert.equal(rg.total(st), 0);
  let o = rg.buildOutcome(p, st); assert.equal(o.points, 100); assert.equal(o.tier, 'Perfect Round'); assert.equal(o.grid[0], '🎯🎯🎯');
  assert.equal(rg.play(p, st, 5).type, 'over');
  st = rg.createState(p, 9); p.holes.forEach(() => rg.play(p, st, 999999)); o = rg.buildOutcome(p, st);
  assert.equal(rg.total(st), 90); assert.equal(o.points, 0); assert.equal(o.win, false);
  st = rg.createState(p, 6); p.holes.slice(0, 6).forEach((hh) => rg.play(p, st, hh.target + 1)); assert.equal(rg.total(st), 5); assert.equal(rg.buildOutcome(p, st).points, 92); // hole 3 is scaled by 50, so +1 costs 0
});

// ---------- Name That Theme ----------
test('name that theme: tiers 3/3/3/1, answers, clips, scoring', () => {
  const p = D.name_that_theme[0]; assert.equal(p.rounds.length, 10); assert.equal(p.countdownSeconds, 3);
  assert.deepEqual(nt.tierCounts(p.rounds), { Easy: 3, Medium: 3, Hard: 3, Impossible: 1 });
  assert.ok(p.rounds.every((r) => !r.audioUrl), 'no hosted audio in the repo');
  assert.ok(nt.isCorrect(p.rounds[0], 'stone cold')); assert.ok(nt.isCorrect(p.rounds[0], 'Steve Austn')); assert.ok(nt.isCorrect(p.rounds[1], 'CENA'));
  assert.ok(!nt.isCorrect(p.rounds[1], 'Edge')); assert.ok(!nt.isCorrect(p.rounds[1], ''));
  assert.deepEqual(nt.assignClips(['clip10.mp3', 'clip2.mp3', 'clip1.mp3'], 4), ['clip1.mp3', 'clip2.mp3', 'clip10.mp3', null]);
  const all = p.rounds.map(() => true); let o = nt.buildOutcome(p, all); assert.equal(o.points, 100); assert.equal(o.tier, 'Theme Song Legend');
  assert.equal(o.grid[0], '🟩🟩🟩 🟩🟩🟩 🟩🟩🟩 🟩');
  o = nt.buildOutcome(p, p.rounds.map((r) => r.tier === 'Impossible')); assert.equal(o.points, Math.round(500 / 23));
  assert.equal(nt.buildOutcome(p, p.rounds.map(() => false)).points, 0);
});

// ---------- Challenge a Buddy + fact fixes ----------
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
  assert.ok(txt.includes('a record 666 days, until losing it at WrestleMania XL'));
  assert.ok(txt.includes('to win his third WWF Championship'));
  assert.ok(!txt.includes('"name": "John Cena",\n          "value": 16'));
  const cena = [...D.score_target[0].pool, ...D.higher_lower[0].contenders].filter((e) => e.name === 'John Cena');
  assert.ok(cena.length >= 2 && cena.every((e) => e.value === 17));
  assert.equal(D.ring_golf[0].holes[0].target, 17);
});

console.log(`\n${n} tests passed`);
