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

## who_that (Who's That Wrestler?)
```jsonc
{ "id": "wt-2026-12-06", "date": "2026-12-06", "title": "Who's That Wrestler?",
  "rounds": [{ "answer": "Cody Rhodes", "aliases": ["Rhodes"], "brand": "SmackDown" }] }   // exactly 5, easy -> deep cut
```
`npm run whothat [-- DAYS]` (scripts/gen_whothat.mjs) writes one seeded puzzle per day from data/roster.json. The headshot comes from data/portraits.json by `answer` name, so every answer needs a portrait entry. 6 guesses; points per correct guess 20/16/12/8/5/3; the brand hint appears after 3 wrong guesses. The silhouette is the PNG's own outline filled black; each wrong guess lights up one body part (`PARTS` in js/games/whothat.js holds the spotlight positions, `partOrder` the per-wrestler order: face/hair first, arms last).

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


## bankers_board (Deal or No Deal)
Every pool/offer entry also carries `box` (the actual weekly TV box score, per show: `{Raw|NXT|SmackDown: {appearances, promos, finishers, wins, titleDefenses, titleWins, losses}}`) and `actualPts` (must equal the key applied to `box`; tests check). `weeklyFantasyPts` stays the PROJECTION shown on the cards; it carries ONE DECIMAL so ties are rare. A duo card is just two people (a real team is not required): its projection is the SUM of its members' single projections (men/men, or man+woman for the mixed stage). Scoring key (puzzle `scoringKey`): +2 appearance, +1.5 promo, +2 finisher, +5 win, +6 title defense, +10 title win, -2 pin/DQ loss. After four stages the player can Simulate Weekly TV Slate to see actual box scores against the Banker's lineup (best projected card per stage the player did not take). The shipped boxes are SAMPLE data (`boxScoreSource`); replace them with real stats each week.
```jsonc
{ "id": "bb-week-001", "title": "…", "stages": [
  { "stageId": "mens_singles", "label": "Stage 1: Men's Singles", "kind": "single",
    "pool":         [{ "id": "cody", "name": "Cody Rhodes", "members": ["Cody Rhodes"], "brand": "SmackDown", "weeklyFantasyPts": 28 }],   // 12+ cards (a board uses 12)
    "bankerOffers": [{ "id": "drew", "name": "Drew McIntyre", "members": ["Drew McIntyre"], "brand": "Raw", "weeklyFantasyPts": 20 }] },    // 5+ players/duos the Banker can offer
  { "stageId": "mens_duo", "kind": "duo", "pool": [{ "id": "d1", "name": "CM Punk & Seth Rollins", "members": ["CM Punk", "Seth Rollins"], "weeklyFantasyPts": 36 }], "bankerOffers": [] } ] }
```
Order of stages: men's singles, women's singles, men's tag / duo, mixed tag / duo. `weeklyFantasyPts` is the projected weekly score (TV time, finishers hit, promos, crowd reaction) and is the author's estimate. Each stage is a 12-card board: hold one card, flip 4, 3, 2 and 1 more with a Banker call after each round (the unused offer nearest the rounded average of the cards left). With 2 cards left and every call declined: Keep or Swap. Anyone whose name appears in `members` of an earlier pick is removed from later pools and offers, so keep a few spare cards (duo pools of 15-20). Gold, silver and bronze badges are by rank on the board. Card backs show the stage's point range; the Remaining Options list shows every projected score still in play.


## ring_golf (Wrestle Golf)
`{id, date, title, maxPenaltyPerHole?, holes[]}`. Hole: `{hole, prompt, type:"number", target, unit, scaleDivisor?, subject?:{name, imageUrl}}`. Strokes = `round(|guess - target| / (scaleDivisor || 1))`, with no cap unless `maxPenaltyPerHole` is set. Players choose 5 holes (default) or 9 (the first N holes). Points = 100 x (1 - strokes / (holes x 10)), clamped 0-100. `subject.imageUrl` shows a portrait in the scorecard header (blank = monogram). An exact guess (0) fires the pyro flash. The AI golfer is seeded by puzzle id. Challenge links carry the player's guesses so the buddy's card shows beside yours (`detail` = `count:guess,guess,...`).

## name_that_theme (Name That Theme)
`{id, date?, title, countdownSeconds, clipSeconds (3-5), tracksRef:"theme_tracks"}`; the song bank lives once in `_shared.theme_tracks` (a puzzle may also hold its own `tracks`). Track: `{tier: Easy|Medium|Hard|Extreme, answer, aliases?, themeTitle, lyricOrClue, imageUrl, videoUrl, startSec}`. The daily picks one track per tier (seeded by puzzle id), so add 2+ tracks per tier for variety. `videoUrl` is a YouTube link (https youtu.be / youtube.com); `startSec` is where the clip starts; optional `ytQuery` overrides the search text used by `scripts/populate_data.mjs`. Leave `videoUrl` empty and the round falls back to the text clue. Playback begins from the player's click. Weights: Easy 1, Medium 2, Hard 3, Extreme 5. Use short plain hints, not quoted lyrics.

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



## Deal or No Deal daily generator
`data/roster.json` lists only people on TV now (`name, gender M|F, base projection, brand`). `npm run banker [-- DAYS]` (scripts/gen_banker.mjs) writes one seeded puzzle per day into `bankers_board` (default 60 days from 2026-12-06): stars are weighted to appear more but projections jitter +-22% daily, duos are ANY two people (men/men, man+woman) and project the sum of the two singles, duo pools hold 16 (+6 offers) so exclusions never starve a board. Box scores are generated samples that follow the scoring key.


## Draft Grid pool (generated)
`draft_grid[].pool` is rebuilt by `node scripts/gen_grid.mjs` from the pulled title histories (`build/facts/titles.json`: WWE, Intercontinental, United States, World Tag Team) plus curated Royal Rumble, Money in the Bank and extra WWF/WWE tag-title lists. `pickPct` for names outside the original 15 is an estimate from how many categories they fit. Any wrestler with a portrait entry is a known name: if they do not fit the cell they count as a wrong guess, not "not recognised". Replace the curated lists with pulled facts once the facts run covers Rumble/MITB.

## tiered_quiz (Deep Cuts) — answer tables are shared
`_shared.dc_cats` holds each category once: `{ "<cat>": { "prompt": "Name a …", "complete": bool, "answers": [[name, points, "alias|alias"], …] } }`.
A day's puzzle is `{ id, date, title, timeLimit, questions: [{ "cat": "rr" }, …] }`. `js/core/deepcuts_data.js` fills in prompt + answers at load.
Points (10/30/60/85/100) are assigned by rank inside each category (most reigns/wins and most appearances elsewhere = cheapest). They are ESTIMATES until live player data exists.
Categories marked `complete: true` (Royal Rumble, Money in the Bank, King of the Ring, WCW) were checked against published lists. The title categories come from `build/facts/titles.json` plus a short stopgap list in `scripts/gen_deepcuts.mjs`; re-run `node scripts/gen_deepcuts.mjs` after the full facts run finishes.

## Daily dating
All modes now have dated puzzles for Dec 6 2026 → Jan 9 2027 (`node scripts/gen_daily.mjs`, `node scripts/gen_deepcuts.mjs`). The day rolls over at midnight Eastern time (`js/core/daily.js`).
Grid, Higher/Lower, Score Target and Golf re-mix verified data (different categories / matchups / targets / holes). Keep/Cut, Blind Auction and Guess the Wrestler rotate their few hand-made sets and need new content.
