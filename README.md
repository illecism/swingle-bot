# Swingle Bot — 2.2 Null

> **Null branch:** Human mode is enabled on the daily course. Everything that was past-course-only on Main — Human Classic, Human 2.0, its smooth animated aiming and swinging, and its skill levels — works on today's course here too.

A helper for [playswingle.com](https://playswingle.com) that runs as a Safari bookmarklet on iPhone (it also works in desktop browsers). Before each shot, it runs the shot through the game's own physics code, so it knows where the ball will finish before it's hit.

## Install on iPhone (Safari)

1. Copy everything in [`dist/bookmarklet-loader.txt`](dist/bookmarklet-loader.txt) — the small loader (a few hundred characters; this repo is public, so it fetches the bot from jsDelivr on each tap). Open the file, tap **Raw**, then Select All and Copy. The full self-contained version is in [`dist/bookmarklet.txt`](dist/bookmarklet.txt) if the CDN is ever unavailable, or open `docs/index.html` and use its Copy button for that full version.
2. In Safari, open any page. Tap **Share → Add Bookmark**, name the bookmark `Swingle Bot`, and save it.
3. Open **Bookmarks → Edit**, tap `Swingle Bot`, clear the address, paste the code, and tap **Done**.
4. Open playswingle.com and wait for it to load. Tap the address bar, type `Swingle Bot`, and tap the bookmark. The panel opens on the left. Tapping the bookmark again brings the panel back.

This only works in the browser. It doesn't work inside the Swingle iPhone app.

## Modes

| Mode | What it does |
| --- | --- |
| **Auto** | Picks the club, aim and power, then swings cleanly: 3.2 : 1 tempo on full swings, 2 : 1 on putts. *Auto-play* plays the whole round. *Precision shot* (checkbox in the Auto menu, restored from `dev/precision-human-v1.1`) runs the normal search as a floor, then a wider, finer search — every reachable club, a wider aim sweep, extra power samples, a finer putt sweep and a final ultra-fine Precision grid — so it can only beat the normal result, never lose to it. Slower. Applies to Play shot, the floating button, and Auto-play. |
| **Assist** | You aim and pick the club with the game's controls, and the bot does the swipe. *Auto power* chooses the power, or you set it with the slider. |
| **Caddie** | You swing yourself. An overlay shows the best club, aim and power, and where the ball will finish. *Set club + aim for me* sets them up. A live power bar and tempo coach run while you swipe. |
| **Human Classic** | The original variation and warm-up controls. **Daily and past courses.** |
| **Human 2.0** | Synthetic skill profiles, session tendencies and correlated power/aim/tempo variation, with frame-by-frame (smooth animated) aim and swing motion, and selectable skill levels. **Daily and past courses.** Play shot or Swing, or Auto-play the whole round while selected. |

Scores from Auto, Assist and Caddie on today's course count on the daily leaderboard. Past courses are practice only.

On the null branch the panel is transparent, and a floating **▶ Play shot** button sits on the left of the screen (lower-left, above the club bar) so a shot can be played without opening the panel — it stays visible when the panel is shrunk with – as well as when it's open. It does exactly what the panel's Play shot button does, including Human mode settings.

## Main versus beta

Main has Auto, Assist and Caddie, with a Human mode toggle and Classic / Human 2.0 selector. In Human 2.0, choose Beginner, Casual, Experienced or Expert. The model profile resets with a new round or skill. The bias schedule is synthetic, not feedback-based learning or calibrated from recorded players. Aim is interpolated over frames and the practice swipe is sent over elapsed real time rather than using the existing instantaneous fake-clock path. The idealized physics prediction may differ from the actual timed swipe. Closing the panel, switching settings or tabs, changing the course/ball, hiding the page, resizing or an interrupted motion cancels before further shooting where possible; an already-launched shot cannot be undone. An unsupported gesture reports an error instead of retrying with another swing. Main's original restriction against Human mode on the daily course is **removed on this branch**: Human Classic and Human 2.0 (skill levels and animated aim/swing included) are enabled on the daily course as well as past courses.

The Practice Lab, map, remembered-shot search, trajectory search and confidence diagnostics remain on [beta/v2.1](https://github.com/illecism/swingle-bot/tree/beta/v2.1). No Lab code or tab is included in Main.

Validation: Main's 17 mock/static checks passed, including the prior Classic shot path, Human 2.0 gating, frame interpolation, cancellation and controls. The null branch changes only that gating (daily course enabled) plus labels/docs; the bookmarklet build re-verifies that the built code parses. Actual course integration and iPhone Safari/Chrome behavior still require device testing. Use automation only where permitted.

## How it works

- The game exposes a test hook, `window.__tg`. Through it the bot reads the game state (ball, club, aim, hole, round) and plays scripted swipes. The bot changes club and aim by sending the game's own key and drag inputs.
- The bot imports the game's physics modules (`sim.js`, `ball.js`, `hole.js`) at the same URLs the game uses. It then plays candidate shots through `launch` / `shotStep` / `settle` with the same per-shot random seed, so the prediction uses the same modeled inputs; real-time Human 2.0 swipe timing can differ from the predicted inputs.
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

