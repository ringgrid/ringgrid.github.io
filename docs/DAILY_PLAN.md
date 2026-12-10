# RingGrid daily content plan (agreed 2026-12-08)

Goal: every game mode gets fresh, VERIFIED content every day, drawn from one fact table. No hand-written question lists, no repeats inside 30 days, no duplicates across modes on the same day.

## Pipeline
1. `scripts/facts_*.mjs` (run on the owner's PC) pull Wikipedia + Wikidata into `data/facts/*.json`. Every fact keeps its source URL and fetch date. Unverifiable facts are dropped.
   - People: birth date, birthplace, height, weight, debut year, trainer, hometown, titles won (with reign dates/lengths), Royal Rumble / MITB / KOTR wins, brand/draft history, main events, theme songs.
   - Events (every WWE event ever): date, venue, city, card, results, main event, winners per year, who faced whom.
   - Fame score per person (Wikipedia page views or Wikidata sitelinks): drives rarity points and theme-song difficulty.
2. `scripts/gen_<mode>.mjs` turn facts into puzzles (see per-mode rules). Each puzzle stores the fact ids it used so answers can be re-checked.
3. Daily picker: per-mode bucket. A puzzle is used once, then sits out until the bucket is empty (min 30 days). Pick is seeded random, never the same fact id twice on one date across modes, never back to back.
4. Optional: GitHub scheduled task refreshes facts monthly.

## Per mode, per day
| Mode | Daily need | Rules |
|---|---|---|
| Guess the Wrestler | 1 wrestler, 6 facts | Fact 1 fits many people, each next fact narrows, fact 6 leaves one. Generator checks the candidate count per fact against the fact table. Men or women. |
| Grid | 6 categories (3x3) | Every cell has many valid answers; accept ANY wrestler who fits both row and column (validated from the fact table, not a typed list). Rarer answer = more points. Almost never single-answer. |
| Score / Target (rename) | 1 cumulative-stat question | e.g. reach 30 world titles, 50 main events, stay under 20 tag titles. Pool mixes men, women, tag teams; the stat is real and rotates daily. |
| Deep Cuts (Krillion) | 7 questions | Each answer scores by rarity: 100 / 85 / 60 / 30 / 10 (see below). Different from other modes and from earlier days. |
| Higher or Lower | 1 question, 10 matchups (was 20) | At least 10 people can be answers. |
| Ladder | 1 question, 10+ answers | Opponents, partners, events, titles, main events, drafts... |
| Wrestle Golf | 5 questions (no 9 option) | Numeric answers; score = distance from the truth. |
| Name That Theme | 4 songs, increasing difficulty | Needs a theme-song table (500+). Difficulty from fame score and era. |
| Deal or No Deal | none (generated from roster.json) | done |

## Rarity points (Deep Cuts, Grid)
Rank every valid answer by fame score (low fame = rare). Percentile of the answer inside that question's valid answers: bottom 20% = 100, next 20% = 85, middle = 60, next = 30, most famous 20% = 10. Deterministic and free.

## Wrestle Golf scoring
Per question: error = |guess - truth|, scaled to the question's range (percent error capped at 100); the scorecard adds the per-question points; lower is better. (Owner example: Cena world titles guessed 10 vs 17 = 7 off.)

## Theme-song difficulty
Easy = top fame tier (Stone Cold, Undertaker). Hard = low fame tier and recent NXT-era entrances. Four per day: easy, medium, hard, extreme.
