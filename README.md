# Swingle Bot

> **v1.3 experimental branch:** Install from [dist/bookmarklet.experimental.txt](dist/bookmarklet.experimental.txt), not the old stable bundle. The experimental bookmarklet is generated directly from the source without minification. Reload the game before testing to unload an existing bot instance. Open Caddie and explicitly check Caddie overlay to show the left power meter, right setup button and plain-English swing instructions. The coach now provides power remaining, direction changes, approximate swing timing, early-release and sideways-swipe feedback, and a prompt to tap Next when available. Minimize the panel to keep these controls visible; uncheck the overlay or change tabs to hide them. Human mode is selectable on any course; use automation only where permitted. Precision search is optional and retains the normal planner's best result before exploring additional candidates. Practice misses are optional and restricted to past courses. No guaranteed hole-in-one or perfect round. JavaScript parsing and focused mock-physics tests passed; live Safari gameplay is not yet validated.

A helper for [playswingle.com](https://playswingle.com) that runs as a Safari bookmarklet on iPhone (it also works in desktop browsers). Before each shot, it runs the shot through the game's own physics code, so it knows where the ball will finish before it's hit.

## Install on iPhone (Safari)

1. Copy everything in [`dist/bookmarklet.experimental.txt`](dist/bookmarklet.experimental.txt). Open the file, tap **Raw**, then Select All and Copy.
2. In Safari, open any page. Tap **Share → Add Bookmark**, name the bookmark `Swingle Bot`, and save it.
3. Open **Bookmarks → Edit**, tap `Swingle Bot`, clear the address, paste the code, and tap **Done**.
4. Open playswingle.com and wait for it to load. Tap the address bar, type `Swingle Bot`, and tap the bookmark. The panel opens on the left. Tapping the bookmark again brings the panel back.

This only works in the browser. It doesn't work inside the Swingle iPhone app.

## Modes

| Mode | What it does |
| --- | --- |
| **Auto** | Picks the club, aim and power, then swings cleanly: 3.2 : 1 tempo on full swings, 2 : 1 on putts. *Auto-play* plays the whole round. |
| **Assist** | You aim and pick the club with the game's controls, and the bot does the swipe. *Auto power* chooses the power, or you set it with the slider. |
| **Caddie** | You swing yourself. An overlay shows the best club, aim and power, and where the ball will finish. *Set club + aim for me* sets them up. A live power bar and tempo coach run while you swipe. |
| **Human mode** | Adds tempo and swing-path variation modeled before planning; optional practice misses fade over the configured warm-up count (200 by default). Intentional warm-up misses are now separately optional and restricted to past courses. The Human Mode toggle itself is available on any course. |

Scores from Auto, Assist and Caddie on today's course count on the daily leaderboard. Past courses are practice only.

## How it works

- The game exposes a test hook, `window.__tg`. Through it the bot reads the game state (ball, club, aim, hole, round) and plays scripted swipes. The bot changes club and aim by sending the game's own key and drag inputs.
- The bot imports the game's physics modules (`sim.js`, `ball.js`, `hole.js`) at the same URLs the game uses. It then plays candidate shots through `launch` / `shotStep` / `settle` with the same per-shot random seed, so its predictions match the real result exactly.
- For each candidate swipe, a copy of the game's swipe maths works out the tempo, start line and bend that the game will read from it. That lets Human mode plan around its own curve.
- The planner first runs a coarse search over club, aim and power (a few hundred simulated shots), then refines in two finer passes. It scores each finishing spot by estimated strokes left, with penalties for water and out of bounds.

If Swingle removes `window.__tg` or changes its physics files, the bot will need an update.

## Build

```sh
npm install
npm run build
```

This rebuilds `dist/bot.min.js`, `dist/bookmarklet.txt` and `docs/index.html` (the install page) from `src/bot.js`.

## Files

- `src/bot.js`: readable source
- `dist/bookmarklet.txt`: the code to paste into the bookmark
- `dist/bot.min.js`: minified build
- `docs/index.html`: install page with a Copy button (built from `docs/install.template.html`)
- `build.mjs`: build script
