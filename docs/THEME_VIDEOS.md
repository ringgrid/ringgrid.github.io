# Adding theme-song audio (Name That Theme)

The game is audio only. A round only plays if its track has a YouTube link, so until links are filled in the game shows a friendly "coming soon" screen.

1. Run `npm run theme:videos export`. This writes `data/theme_videos.csv` (open it in Excel or Google Sheets).
2. For each row, paste a YouTube link in the `videoUrl` column (a plain `https://www.youtube.com/watch?v=...` or `https://youtu.be/...` link). Use a clean audio upload of the entrance theme.
3. In `startSec`, type the second where the clip should start (pick the most recognizable part, not the quiet intro). The game plays 6 / 5 / 4 / 3 seconds for Easy / Medium / Hard / Extreme.
4. Save the CSV, then run `npm run theme:videos apply`. It checks every link and writes them into `data/puzzles.json`.
5. Push `data/puzzles.json` to GitHub.

Optional shortcut: `YOUTUBE_API_KEY=... npm run theme:videos find` fills blank rows with best guesses. Always check the picks by listening before you push.

Tip: add a few tracks per tier first. Days only use tracks that have a link, so even a handful works.
