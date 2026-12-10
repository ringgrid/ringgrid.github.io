# RingGrid: Daily Content Engine (locked plan)

Decisions confirmed Dec 9, 2026. Content lives in GitHub JSON. No Supabase for content (Supabase is kept for later live features only: leaderboard, buddy links, rooms).

## 1. Storage and a light site
- **Build-only folders** (the live site never loads them): `build/facts/` (raw Wikipedia pulls), `build/db/` (clean tables), `scripts/cache/`, plus the big master lists in `data/` that no game fetches.
- **The browser loads only:** the active month `data/daily/YYYY-MM.json`, `data/portraits.json`, `data/manifest.json` and the code. Nothing else.
- Layers, each reading only the one before: raw facts -> clean tables -> buckets -> scheduler -> daily files + history.

| Layer | Where | Made by |
|---|---|---|
| Raw facts | `build/facts/*.json` | `scripts/facts_pull.mjs` (GitHub Action, every Monday) |
| Clean tables | `build/db/*.json` (wrestlers, facts, matches, links, report) | `scripts/build_db.mjs` |
| Buckets | `build/buckets/<game>.json` | generators, one per game |
| Schedule + history | `build/history.json`, `data/daily/YYYY-MM.json` | daily scheduler |

## 2. Fact rows and verification
`{ w, type, value, status, src, volatile? }`. Status: **verified** (two sources agree), **single** (one valid source), **derived** (counted from our own tables), **conflict** (sources disagree: never used in puzzles, listed in the report). Only typed values are accepted (a year, a number, a place), never raw sentences. Wikipedia credit is in the site footer.

## 3. Bucket item (same shape for every game)
```
{ id, game, template, prompt,
  answers: [{ id, pts }]  |  { target },
  keys: { primary: ["w:cody-rhodes"], concept: ["c:main-events"] },
  volatile, asOf, sources }
```
Answer points are frozen when the day is published. Rarity points: fame percentile inside the answer set gives 100 / 85 / 60 / 30 / 10 (wrong = 0).

## 4. Games
- **Guess the Wrestler:** 6 clues ordered by how many wrestlers share each fact. Clue 1 is very broad (almost nobody gets it), clues 2-4 narrow the field, clue 5 lets most fans solve it, clue 6 makes it unmistakable. A check rejects any puzzle whose six clues do not leave exactly one wrestler. Only wrestlers with 6+ usable facts qualify; the extractor was widened (infobox, Wikidata, WWE.com groups and brands, title counts, event counts) to get hundreds there.
- **Grid:** 6 categories a day, from templates times parameters. Answer sets are computed from the tables so any correct typed answer counts. Rare single-answer edge cases are flagged on purpose.
- **Tag Team Snipe** (was Score / Target): "Hit the target stat without going over, or you bust." One cumulative target a day across men, women and tag teams.
- **Deep Cuts** 7 a day, **Higher or Lower** 10 matchups, **Ladder** 1 question with 10+ answers, **Wrestle Golf** 5 questions scored by plain difference, **Name That Theme** 4 songs a day, **Deal or No Deal** and **Who's That Wrestler?** need no question bucket.
- **Events:** question scope is major PPVs and PLEs from the WrestleMania I era (1985) through 2026. Weekly TV is not covered.

## 5. Scheduler (random but tracked, 30-day cooldown)
Per day, scarcest games first (themes, Guess the Wrestler, Grid, the rest). For each game:
1. Eligible = not used by that game in the last 30 days and still in that game's unused bag.
2. **Same day, never relaxed:** a wrestler cannot be the primary subject of two modes. A strong soft penalty also makes the same wrestler rarely appear as an option or answer in several modes on one day.
3. No back-to-back: primary keys cannot match yesterday's picks in any game.
4. Weighted random pick (seeded by date so reruns match). Weight rises with days unused and falls if that wrestler appeared in the last 7 days.
5. Shuffle bag: a used item leaves the bag; the bag refills only when empty.
6. If nothing is eligible, relax rule 3, then shorten the cooldown to 14 days, then generate new items. Every relaxation is logged.

## 6. Time, freezing and volatile facts
- 30 days are pre-generated into `data/daily/YYYY-MM.json`. Days that have started are frozen; a fix is a new version, never a rewrite of a played day.
- Rollover, streaks and leaderboards use **Midnight Eastern Time (America/New_York)** for everyone.
- Active-champion and current-reign stats are `volatile` ("as of {date}") and are scheduled only a few days ahead.

## 7. Theme songs (target 500+)
- Free YouTube Data API v3 key in the environment variable `YOUTUBE_API_KEY`, used only by the local builder script, never in site code.
- Official WWE Music and "- Topic" uploads for current Raw / SmackDown / NXT talent, Hall of Famers, legends and alumni.
- Difficulty (Easy / Medium / Hard / Extreme) from YouTube view-count thresholds combined with the wrestler's fame and era score.
- Work is batched across runs to stay under the free 10,000 units a day (a search costs 100).

## 8. Build order
1. Full facts run (GitHub Action).  2. Clean tables and the check report (`npm run db`).  3. Bucket generators, Guess the Wrestler and Grid first.  4. Scheduler, history and the daily Action.  5. Theme catalog (needs the YouTube key).  6. Supabase live features.
