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
Top `keepLimit` by `consensusKeep` are the room's keeps (no tie at the boundary). Score: 10 per card matching the room, plus `floor(rarityBonus / 5)` for each card you KEEP that the room cut. Points = score / (cards × 10).

## auction_build (Blind $20 head-to-head)
```jsonc
{ "id": "ab-20-001", "title": "…", "budget": 20, "slotsPerPlayer": 5, "poolSize": 10, "opponentName": "Rival Booker",
  "pool": [{ "id": "m1", "name": "Hell in a Cell", "rating": 95, "idealSlot": 4, "aiMaxBid": 6 }] }
```
`idealSlot` is 0 (opener) to 4 (main event). `aiMaxBid` is what the rival will pay at most (it varies by ±$1). Slot bonus: +10 ideal, +5 one away. Empty slots become Dark Matches (55).

## top5_countdown
```jsonc
{ "id": "t5-shuf-001", "title": "…", "revealOrder": [2, 4, 5, 3, 1],      // a permutation of the ranks, #1 last
  "entries": [{ "rank": 5, "answer": "Edge", "aliases": ["rated r"], "videoUrl": "", "clue": "…", "hint": "…", "stat": "…" }],
  "decoys": ["optional names that appear in the suggestion list"] }
```
`videoUrl`: a YouTube link (embedded privately), a direct `.mp4`/`.webm`, or empty. `hint` shows after a first miss. `stat` shows on reveal.

## two_column_sort (Guess the Category)
```jsonc
{ "id": "tc-draft-001", "title": "…", "playerALabel": "…", "playerBLabel": "…",
  "playerASecretCategory": "Won a Royal Rumble", "playerBSecretCategory": "Held the WWE Championship",
  "goalCount": 3, "decoyCategories": ["optional wrong guesses"],
  "pool": [{ "name": "John Cena", "fits": ["playerASecretCategory", "playerBSecretCategory"] }] }
```
You own column A. Calling a wrestler tests the rival's category (B). `goalCount` matches unlock a guess.

## draft_grid (3x3)
```jsonc
{ "id": "dg-3x3-001", "title": "…", "guesses": 9, "winAt": 6,
  "rows": [{ "label": "Royal Rumble winner", "tag": "RR" }], "cols": [{ "label": "Tag Team Champion", "tag": "TAG" }],
  "pool": [{ "name": "Edge", "aliases": [], "tags": ["RR", "TAG"], "pickPct": 41 }] }
```
A name fits a cell when its `tags` include the row tag and the column tag. Cell score = `100 - pickPct` (minimum 10). Each name can be used once.

## score_target
```jsonc
{ "id": "st-30-001", "title": "…", "statLabel": "world title reigns", "target": 30, "slots": 3, "tolerance": 3,
  "pool": [{ "name": "John Cena", "value": 16 }] }
```
Values are hidden until picked. Over the target = bust (0 points). Otherwise points = `100 - 6 × (target - total)`.

## tiered_quiz
```jsonc
{ "id": "tq-5tier-001", "title": "…",
  "tiers": [{ "tier": "Jobber", "points": 10, "question": "…", "options": ["…"], "answer": "…" }] }   // 5 tiers: 10, 30, 60, 85, 100
```
Bank any time to stop with your pot. A wrong answer loses it. Win = 100+ points.

## higher_lower
```jsonc
{ "id": "hl-20-001", "title": "…", "question": "…", "statLabel": "World Title Reigns",
  "contenders": [{ "name": "John Cena", "value": 16 }] }   // 21 contenders = 20 matchups
```

## the_ladder
```jsonc
{ "id": "tl-10-001", "title": "…", "prompt": "…", "maxWrong": 5,
  "entries": [{ "rank": 1, "answer": "Randy Orton", "aliases": ["orton"], "value": "22 matches" }] }
```

## bankers_board (Banker's Board)
`{id, date, title, stages[]}`. Each stage has `stageId`, `label`, `picksRequired`, `eliminationRounds` (e.g. `[4,4,1]`; a final 1-card elimination always follows), and either its own `pool[]` plus `bankerOffers[]`, or `poolSourceStage` / `bankerOffersSourceStage` (reuse another stage's lists), or `mixedPool: true` (one man, one woman). Wrestlers are `{id, name, brand, tier, weeklyFantasyPts}`.
Rules: each pick is one 12-card board (hold one, eliminate in rounds, Banker offers the unused `bankerOffers` entry closest to the rounded average of the cards left, Deal / No Deal, then Keep or Swap). Anyone already on the roster is removed from later boards and offers. Fewer than 12 cards shrinks only round 2. Score = sum of 6 `weeklyFantasyPts`; points = score / best possible.

## ring_golf (Ring Golf)
`{id, date, title, maxPenaltyPerHole?, holes[]}`. Hole: `{hole, prompt, type:"number", target, unit, scaleDivisor?}`. Strokes = `round(|guess - target| / (scaleDivisor || 1))`, capped at `maxPenaltyPerHole` when present (omit it for no cap). Players choose 3, 6 or 9 holes (the first N). Points = 100 x (1 - strokes / (holes x cap)); the cap defaults to 10 for scoring only.

## name_that_theme (Name That Theme)
`{id, date, title, countdownSeconds, clipSeconds?, rounds[]}`. Round: `{slot, tier: Easy|Medium|Hard|Impossible, answer, aliases?, themeTitle, lyricOrClue, audioUrl, imageUrl}`. Keep `audioUrl` empty in the repo (copyright). Players can load local clips in the browser; clips sort by file name and map to rounds 1..N and never leave the device. Use short plain hints, not quoted lyrics. Weights: Easy 1, Medium 2, Hard 3, Impossible 5. Host Mode runs countdown, clue/clip and reveal automatically for screen recording.

## Challenge links
`?challenge=<base64url("mode|puzzleId|points")>`. Opening one jumps to that puzzle (Library) and compares RingPoints. See `js/core/challenge.js`.

## Board result contract
Every board calls `ctx.complete({ win, points /*0-100 RingPoints*/, score, max, tier, summary, grid: ["🟩🟥…"] })`. The hub adds RingPoints / RingRating lines to the share text.

## RingPoints, RingRating, percentiles
RingPoints are each board's 0 to 100 score. RingRating is the average of today's finished Dailies. Percentiles are **estimates** from a fixed curve (50 pts is the median), since there is no server. Swap `js/core/rating.js` for real data later if you add a free backend.
