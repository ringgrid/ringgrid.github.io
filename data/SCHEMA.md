# RingGrid puzzle data schema

Everything lives in two files. No build step.

- `data/manifest.json`: the list of modes (id, title, `dataKey`, rules, `status: live|stub`).
- `data/puzzles.json`: `meta`, then one array per mode keyed by that mode's `dataKey`.

Every puzzle has a unique `id`, a `title`, and an optional `date` (`YYYY-MM-DD`).
**Daily rule:** the puzzle whose `date` matches the player's local date. If none matches, the Daily rotates through the array by day number. The Archive replays the last 14 days. The Library lists every puzzle.

## keep_cut (Keep / Cut, blind)
```jsonc
{ "id": "kc-3-3-001", "date": "2026-12-06", "title": "…",
  "keepLimit": 3, "cutLimit": 3,                       // keepLimit + cutLimit must equal items.length
  "items": [{ "id": "austin", "name": "…", "tag": "6x Champ", "consensusKeep": 85, "rarityBonus": 5 }] }
```
Top `keepLimit` by `consensusKeep` are the room's keeps (no tie at the boundary). The player must tap Keep or Cut on every card; a full side disables its button and nothing is auto-assigned. Score: 10 per card matching the room. Points = score / (cards × 10). `rarityBonus` is no longer used. Optional `imageUrl` on an item shows a headshot (https URL or a relative image path); otherwise a monogram badge is shown.

## auction_build (Blind $20 draft board)
```jsonc
{ "id": "ab-20-001", "title": "…", "auctionType": "show", "header": "BUILD A SHOW",   // header sits at the top of column 1
  "budget": 20, "opponentName": "Rival Booker", "poolSize": 10,
  "roles": [{ "name": "Main Event" }, { "name": "Opener" }, { "name": "Midcard" }, { "name": "Hardcore" }],  // rows, top to bottom
  "pool": [{ "id": "w1", "name": "Roman Reigns", "rating": 96, "idealSlot": 0, "aiMaxBid": 7, "imageUrl": "" }] }
```
Three columns: roles | YOU (cash on top) | rival (cash on top). Wrestlers appear one at a time, ratings hidden. Both sides bid blind from $20; the higher bid wins and pays its price. A side at $0 or with full rows is locked out: the other side may claim each remaining wrestler for $1 or pass it to the locked-out side. At the end all hidden `rating`s are revealed with totals. `idealSlot` is an index into `roles` (+10 bonus in that row, +5 one row away). Empty rows score Vacant (55). `aiMaxBid` is the rival's top price (±$1). `imageUrl` is optional (https URL or relative path); otherwise a monogram badge shows. Packs: `show` (4 rows), `faction` (5 rows: Leader, #2, Wildcard, Highflyer, Muscle), `wrestler` (attributes such as "The Rock's Mic Skills" go in the pool; rows are Look, Moveset, Mic Skills, Finisher). The pool needs at least 2× the rows. Ratings are the author's own booking scores.

## top5_countdown
```jsonc
{ "id": "t5-shuf-001", "title": "…", "revealOrder": [2, 4, 5, 3, 1],      // a permutation of the ranks, #1 last
  "entries": [{ "rank": 5, "answer": "Edge", "aliases": ["rated r"], "videoUrl": "", "clue": "…", "hint": "…", "stat": "…" }],
  "decoys": ["optional names that appear in the suggestion list"] }
```
`videoUrl`: a YouTube link (embedded privately), a direct `.mp4`/`.webm`, or empty. `hint` shows after a first miss. `stat` shows on reveal.

## two_column_sort (Guess the Wrestler)
```jsonc
{ "id": "gw-001", "date": "2026-12-06", "title": "Guess the Wrestler #1", "answer": "Triple H", "aliases": ["hhh"],
  "imageUrl": "",                       // optional headshot, shown when the round ends
  "clues": ["broadest clue", "…", "sharpest clue"],   // 5-7 clues, shown stacked 1., 2., 3. …
  "aiSolveRound": 5,                    // round where the AI guesses right (4-5 is typical); you guess first, so ties go to you
  "aiGuesses": ["Hulk Hogan", "Big Show", "Batista", "Shawn Michaels"] }   // the AI's wrong guesses for rounds 1, 2, 3 …
```
Points by round of a correct guess: 100, 85, 70, 55, 40, 25, 10. Losing to the AI scores 10; nobody solving scores 0. Wrong guesses and "Next hint" both reveal the next clue.

## draft_grid (Grid)
```jsonc
{ "id": "dg-3x3-001", "title": "…", "guesses": 9, "winAt": 6, "multiFill": false,
  "rows": [{ "label": "Royal Rumble winner", "tag": "RR" }], "cols": [{ "label": "Tag Team Champion", "tag": "TAG" }],
  "pool": [{ "name": "Edge", "aliases": [], "tags": ["RR", "TAG"], "pickPct": 41, "imageUrl": "" }] }
```
A wrestler fits a cell when his tags include both the row tag and the column tag. `pickPct` is the estimated rarity % shown on placements (lower = rarer = more points: 100 − pickPct). The player picks **9 Guesses** (classic, `guesses`) or **Unlimited · Easy** (scores 75%) before the first guess. Typing a name that fits exactly one open cell fills it; several open cells → the player picks. `multiFill: true` lets one name fill several chosen cells for a single guess (use for an ultra-specific shared answer).

## score_target (Score / Target)
```jsonc
{ "id": "st-30-001", "title": "…", "statLabel": "world title reigns", "target": 30, "slots": 3, "tolerance": 3,
  "pool": [{ "name": "John Cena", "value": 17, "imageUrl": "" }] }
```
`statLabel` is shown large at the top. Cards show a portrait (or monogram) and hide `value` until picked. Over the target = bust.

## tiered_quiz (Deep Cuts)
```jsonc
{ "id": "dc-7q-001", "date": "2026-12-06", "title": "…", "timeLimit": 25,
  "questions": [{ "prompt": "Name a Royal Rumble winner.",
    "answers": [{ "name": "Jim Duggan", "aliases": ["hacksaw"], "tier": 100 }] }] }
```
Seven questions, `timeLimit` seconds each (default 25), free-text answers matched by name/alias/accent/one typo. `tier` is 10 Jobber, 30 Opener, 60 Midcard, 85 Main Event or 100 Hall of Fame (names also work). Unlisted or empty answers score 0. Give each question all five tiers; the rarer the wrestler, the higher the tier. Max 700. Tier placement is the author's judgement of how often people name him.

## higher_lower (Higher or Lower)
```jsonc
{ "id": "hl-20-001", "title": "…", "question": "…", "statLabel": "World Title Reigns",
  "contenders": [{ "name": "John Cena", "value": 17, "imageUrl": "" }] }
```
Up to 20 matchups from a seeded shuffle. The winner stays on its own side (left stays left, right stays right); only the other side brings the next challenger. Right = green, wrong = red; streaks of 5, 10, 15 and 20 trigger pyro and a ring flash. `imageUrl` is optional (monogram badge when empty).


## the_ladder (Ladder Challenge)
```jsonc
{ "id": "tl-10-001", "title": "…", "prompt": "…",
  "entries": [{ "rank": 1, "answer": "Randy Orton", "aliases": ["orton"], "value": "22 matches" }] }   // 10 entries, #1 to #10
```
Two modes, chosen before the first guess: **Normal · Easy** (unlimited guesses, Give up reveals the rest) and **Hard · Extreme** (5 wrong guesses ends it and reveals the rest; no Give up). Score = 1 point per correct slot, +5 bonus when all slots are filled (max entries + 5). RingPoints = score ÷ max × 100. Every finished board counts toward the daily streak.


## bankers_board (Banker's Board)
Every pool/offer entry also carries `box` (the actual weekly TV box score, per show: `{Raw|NXT|SmackDown: {appearances, promos, finishers, wins, titleDefenses, titleWins, losses}}`) and `actualPts` (must equal the key applied to `box`; tests check). `weeklyFantasyPts` stays the PROJECTION shown on the cards. Scoring key (puzzle `scoringKey`): +2 appearance, +1.5 promo, +2 finisher, +5 win, +6 title defense, +10 title win, -2 pin/DQ loss. After four stages the player can Simulate Weekly TV Slate to see actual box scores against the Banker's lineup (best projected card per stage the player did not take). The shipped boxes are SAMPLE data (`boxScoreSource`); replace them with real stats each week.
```jsonc
{ "id": "bb-week-001", "title": "…", "stages": [
  { "stageId": "mens_singles", "label": "Stage 1: Men's Singles", "kind": "single",
    "pool":         [{ "id": "cody", "name": "Cody Rhodes", "members": ["Cody Rhodes"], "brand": "SmackDown", "weeklyFantasyPts": 28 }],   // 12+ cards (a board uses 12)
    "bankerOffers": [{ "id": "drew", "name": "Drew McIntyre", "members": ["Drew McIntyre"], "brand": "Raw", "weeklyFantasyPts": 20 }] },    // 5+ players/duos the Banker can offer
  { "stageId": "mens_duo", "kind": "duo", "pool": [{ "id": "d1", "name": "CM Punk & Seth Rollins", "members": ["CM Punk", "Seth Rollins"], "weeklyFantasyPts": 36 }], "bankerOffers": [] } ] }
```
Order of stages: men's singles, women's singles, men's tag / duo, mixed tag / duo. `weeklyFantasyPts` is the projected weekly score (TV time, finishers hit, promos, crowd reaction) and is the author's estimate. Each stage is a 12-card board: hold one card, flip 4, 3, 2 and 1 more with a Banker call after each round (the unused offer nearest the rounded average of the cards left). With 2 cards left and every call declined: Keep or Swap. Anyone whose name appears in `members` of an earlier pick is removed from later pools and offers, so keep a few spare cards (duo pools of 15-20). Gold, silver and bronze badges are by rank on the board. Card backs show the stage's point range; the Remaining Options list shows every projected score still in play.


## ring_golf (Ring Golf)
`{id, date, title, maxPenaltyPerHole?, holes[]}`. Hole: `{hole, prompt, type:"number", target, unit, scaleDivisor?, subject?:{name, imageUrl}}`. Strokes = `round(|guess - target| / (scaleDivisor || 1))`, with no cap unless `maxPenaltyPerHole` is set. Players choose 5 holes (default) or 9 (the first N holes). Points = 100 x (1 - strokes / (holes x 10)), clamped 0-100. `subject.imageUrl` shows a portrait in the scorecard header (blank = monogram). An exact guess (0) fires the pyro flash. The AI golfer is seeded by puzzle id. Challenge links carry the player's guesses so the buddy's card shows beside yours (`detail` = `count:guess,guess,...`).

## name_that_theme (Name That Theme)
`{id, date?, title, countdownSeconds, clipSeconds (3-5), tracksRef:"theme_tracks"}`; the song bank lives once in `_shared.theme_tracks` (a puzzle may also hold its own `tracks`). Track: `{tier: Easy|Medium|Hard|Extreme, answer, aliases?, themeTitle, lyricOrClue, imageUrl, videoUrl, startSec}`. The daily picks one track per tier (seeded by puzzle id), so add 2+ tracks per tier for variety. `videoUrl` is a YouTube link (https youtu.be / youtube.com); `startSec` is where the clip starts; optional `ytQuery` overrides the search text used by `scripts/populate_data.mjs`. Leave `videoUrl` empty and the round falls back to the text clue. Playback begins from the player's click. Weights: Easy 1, Medium 2, Hard 3, Extreme 5. Use short plain hints, not quoted lyrics.

## split_face (Split-Face)
`{id, date, title, top, middle, bottom}`. Each layer: `{answer, aliases?, imageUrl, clue}`. The face is three strips: top (hair, forehead, bandana, mask top), middle (eyes, nose bridge, face paint), bottom (mouth, beard, chin, jaw). With an `imageUrl` the strip is a crop of that photo (top third, middle third, bottom third, so use a head-on portrait); with no image (or a failed load) a styled badge shows `clue` instead. Score = 1 per right layer + 2 Clean Sweep = 5 max.

## path_to_belt (Path to the Belt)
`{id, date?, title, start, target, par, graphRef:"path_graph"}` (or an inline `graph`). The shared graph lives once in `_shared.path_graph`: `{nodes[], edges[]}`. Node: `{id, name, aliases?, imageUrl}`. Edge: `[idA, idB, "exact connection shown on the bridge"]` (links work both ways). `par` must be at least the shortest path (tests check it); use shortest + 2 or more to make Eagle possible. Every typed guess is a stroke, and a guess with no edge from the chain's end is a missed link (5 ends the run). Rating = strokes vs par: Eagle (-2 or better), Birdie, Par, Bogey, Double Bogey+. Only add links you can source.

## rumble_sweep (Rumble Sweep)
`{id, date, title, year, cols:5, rows:6, mines:[4 entry numbers], source, entrants:[{n, name, imageUrl}]}`. `entrants` holds all 30 in entry order; `mines` are the Final Four entry numbers. Pods fill row by row. Radar = mines among the 8 neighbors. 3 strikes ends the run; clearing every safe pod wins. Current data: Royal Rumble 2024 men's (source link in the puzzle).

## beat_the_clock (Beat the Clock)
`{id, date, title, seconds:60, penalty:5, prompts:[{prompt, answers:[{name, aliases?}]}]}`. Always 5 prompts. Any listed answer counts (aliases and one-typo matching apply); an answer can be used once per prompt. A wrong guess costs `penalty` seconds. A win scores 60-100 by seconds left (`detail` = milliseconds left, the tiebreak).

## heat_meter (Heat Meter)
`{id, date?, title, scene?, superstar:{name, alignment:"heel"|"face", era:"classic"|"attitude"|"ruthless"|"modern", eraLabel, imageUrl}, start, sweet:[lo, hi], turns:[4 x [3 archetype ids]]}`. A move's heat change = the archetype's base for the alignment + the era modifier (both in `js/games/heatmeter.js`). Heat is clamped to -100..+100; reaching +100 is a DQ. Win = Turn 4 heat inside `sweet` (12 wide). Tests require at least 2 winning pick sequences per puzzle.

## contract_negotiations (Contract Negotiations)
`{id, date?, title, cap:15, minutes:20, targetStars, pool:[10 x {id, name, cost 1-6, minutes 4-12, stars 2.5-5, imageUrl}]}`. Book exactly 4 wrestlers with total cost <= cap, total minutes == `minutes`, total stars >= `targetStars`. Tests require at least 3 valid cards per pool. Cost, minutes and stars are game values, not real contract figures.

## data/portraits.json
`{_meta, map:{normalizedName: "https://upload.wikimedia.org/..."}}`. Built by `node scripts/populate_data.mjs portraits` (Wikipedia MediaWiki pageimages, free-licensed images only). Any item with no `imageUrl` looks its name (or alias) up here; an `imageUrl` on the item always wins. Missing file or name = monogram.

## scripts/populate_data.mjs
`node scripts/populate_data.mjs [portraits|youtube] [--dry]`. Needs internet. YouTube needs `yt-dlp` on PATH. Fills `data/portraits.json` and empty `videoUrl` fields in the theme-song bank (kept only if oEmbed returns 200).

## Challenge links
`?challenge=<base64url("mode|puzzleId|points[|detail]")>`. Opening one jumps to that puzzle (Library) and compares RingPoints. See `js/core/challenge.js`.

## Site settings
`manifest.site.epoch` is Daily #1 (currently 2026-12-06). Modes carry a `category` (`draft`, `trivia`, `stat`) used for card colors and filters. Display names: Draft Grid = Grid, Tiered Quiz = Krillion, The Ladder = Ladder Challenge.

## Board result contract
Every board calls `ctx.complete({ win, points /*0-100 RingPoints*/, score, max, tier, summary, grid: ["🟩🟥…"] })`. The hub adds RingPoints / RingRating lines to the share text.

## RingPoints, RingRating, percentiles
RingPoints are each board's 0 to 100 score. RingRating is the average of today's finished Dailies. Percentiles are **estimates** from a fixed curve (50 pts is the median), since there is no server. Swap `js/core/rating.js` for real data later if you add a free backend.


## tag_rope (Tag Rope: Hot Tag Relay)
Shared graph at `_shared.tag_graph`: `nodes [{id,name,aliases[],imageUrl}]`, `edges [[idA,idB,"team or title reign label"]]` (undirected, one per verified pairing).
Puzzle: `{id, date?, title, start:<node id>, goalLinks:5-7, graphRef:"tag_graph"}`. Win by chaining `goalLinks` real partners (no repeats) before Stamina hits 0.
Stamina drains 0.5%/s after Start; a real wrestler who is not a partner costs 15%. Points = 0.6 x stamina + 40 x average rarity (+5 with hints off), max 100.
Rarity = fewer known pairings = rarer. **Pairs come from author knowledge and are NOT source-checked. Review `edges` before relying on them.** Add pairs by appending to `edges`; every puzzle start needs a simple path of `goalLinks` links (the test checks this).
