# Swingle Bot — v1.4 Stable

**Project status: PAUSED.** The founder designated v1.4 as the stable baseline on December 11, 2026. The original tested source snapshot is commit `dfc7c07ce559d3013e707d1b7d75d4266d6ace14`. No gameplay or UI code is changed by this release designation.

- Stable branch: `stable/v1.4`. Freeze this branch; do not develop here.
- Future work: create a separate branch from the stable snapshot, e.g. `beta/v1.5`, and label all candidate builds beta until founder approval.
- Promotion: validate the beta, review known defects, then explicitly approve a new stable release. Never overwrite an existing stable snapshot.
- Existing `main` remains the legacy v1.0 baseline; existing development branch is retained as history.
- Known limitation: v1.4 Caddie timing feedback can disagree with the game's reported swing result. Fixes are deferred to a future beta. Stable means founder-selected baseline, not that all tests or live Safari validation are complete.
- The short, pinned v1.4 bookmarklet supplied in the release conversation loads this exact source snapshot. The older generated files in `dist/` and `docs/` are not the v1.4 build; do not use them to install v1.4.
- The current source still displays the historical "v1.4 experimental" UI label; it is now designated stable without modifying source.

A helper for [playswingle.com](https://playswingle.com) that runs as a Safari bookmarklet on iPhone (it also works in desktop browsers). Before each shot, it runs the shot through the game's own physics code, so it knows where the ball will finish before it's hit.

## Install on iPhone (Safari)

Use the previously supplied short v1.4 bookmarklet pinned to the source commit above. Refresh the game to unload previous versions. Internet access is required. Use automation only where permitted.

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

## Development

Paused. Rebuild and test generated assets only on a future beta branch. Do not modify the stable snapshot.
