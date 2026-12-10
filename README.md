# RingGrid

Free, static wrestling mini-game hub for GitHub Pages: <https://ringgrid.github.io/>

Plain HTML, CSS and vanilla JS (ES modules). No build step, no backend, no paid services. Streaks, stats and finished boards live in the browser's `localStorage`.

**Live now (12):** Keep / Cut, Blind Auction, Who's That Wrestler?, Guess the Category, Grid, Tag Team Snipe, Krillion, Higher or Lower, Ladder Challenge, Deal or No Deal, Wrestle Golf, Name That Theme.

**Challenge a Buddy:** every result screen has a button that copies a link (`?challenge=...`) holding the puzzle id and your RingPoints. Your friend opens it, plays the exact same board, and sees a head-to-head result. **Pass the device** does the same on one screen. No server needed.

**Free and light:** static files only (about 200 KB), no dependencies, no backend, nothing to install. Node is only needed to run the optional tests.

## Preview locally

ES modules and `fetch` need a web server (opening `index.html` by double-click won't work):

```
python3 -m http.server 8000     # then open http://localhost:8000/
```

## Deploy to GitHub Pages

1. Create a repo named `ringgrid.github.io` under the `ringgrid` GitHub account.
2. Double-click `PUSH_TO_GITHUB.bat` (needs free Git for Windows), or push manually to `main`. The repo root must contain `index.html`.
3. Repo **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/ (root)`**.
4. Visit `https://ringgrid.github.io/` after the first deploy finishes (about a minute).

All paths are relative, so it also works from any subfolder or local server. `.nojekyll` is included.

## Tests

```
npm run check    # node --check on every JS file
npm test         # state, budget/slot validation, scoring, share text, data validity
```

## Layout

```
index.html            hub shell
css/styles.css        arcade / sports-analytics theme
js/app.js             router, mode cards, play view, rules + stats modals, result card
js/core/              dom, daily seeding, storage (streaks), share, data loading, registry
js/games/             one file per board (stub.js is the fallback for unregistered boards)
data/manifest.json    modes, rules text, status (live | stub)
data/puzzles.json     all puzzles, one array per mode (see data/SCHEMA.md)
tests/                logic tests
```

## Daily, Archive, Packs

- **Daily:** the puzzle whose `date` matches the player's local date; otherwise the list rotates by day. Daily boards reset at local midnight.
- **Archive:** the last 14 days. Free play, no streak effect.
- **Library:** every puzzle, any time.
- **Streaks:** per mode, counts consecutive days you played that mode's Daily. They survive the daily reset.
- **RingPoints / RingRating:** each board scores 0 to 100; RingRating averages today's Dailies. Percentiles are estimates (no server), and are included in the Share Result text.

## Add a puzzle

Add an object to the mode's array in `data/puzzles.json`. No engine changes. Schema: [`data/SCHEMA.md`](data/SCHEMA.md). `npm test` validates the sample data rules (for example, the Auction target must be reachable).

## Add a board (Phase 2)

1. Write `js/games/<id>.js` with `export default { mount(el, ctx) }`. Call `ctx.complete({ win, score, max, tier, summary, grid:[...] })` when done.
2. Set the mode's `status` to `live` in `data/manifest.json` and fill its puzzle file.
3. Point its line in `js/core/registry.js` at the new module.

The hub handles the selector, saving, streaks, result card and Share Result button for you.

## Sample data note

All puzzle data is sample data. Consensus percentages, poll lists and pick rates are invented, and facts (title counts, quiz answers, grid tags) have not been verified. Fact-check before publishing.
