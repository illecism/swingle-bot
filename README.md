# Swingle Bot — Stable

> **Stable branch (`stable/s1`):** just the basics — clean Auto, Assist, Caddie, Human **Classic**, Precision shot and the Shot Book. No Human 2.0, no Human 2.1, no Ace luck (those live on the `muse` branch; see [CHANGELOG.md](CHANGELOG.md)). Nothing is gated: every mode works on the daily course as well as past courses. Builds on this branch are tagged `s1`, `s2`, … and the tag shows in the panel header, the shrunk pill and the Ready line.

A helper for [playswingle.com](https://playswingle.com) that runs as a Safari bookmarklet on iPhone (it also works in desktop browsers). Before each automated shot, it uses the game's physics code to estimate the landing. Actual timed gestures and simulated results can differ.

## Branches

- **`stable/s1`** (this one) — the basics, described below. (Named under the repo's existing `stable/` family — a bare `stable` branch can't be created next to `stable/v1.4`.)
- **`muse`** — the full-featured line: everything here plus Human 2.0, Human 2.1 and Ace luck (builds `b1`–`b22`). `null` holds the same b22 build under its original name.
- **`main`** — upstream 2.3, untouched by the Muse work.

Settings saved by either Muse line carry over (same localStorage); on stable, Human mode simply runs as Classic.

## The injector: the game turned off its test hooks

The game update gated `window.__tg` and the `__fakeNow` clock behind a localhost-only `DEV` check, so on the live site the old bookmarklet has nothing to read and its scripted swipes lose their tempo. The bot now starts with an **injector** (`src/inject.js`, built to `dist/inject.min.js`; the loader bookmarklet loads it):

1. Downloads `game.js` (the same file the browser already loaded) and a fresh copy of the page.
2. Finds the game data by usage patterns, not names: the state object is whatever gets `.previewDirty = true`, the hole is whatever has `.pin.x` read, the round is whatever has `.holes[` indexed, the tutorial is whatever has `!x.step` tested. Up to four candidate names per role; the hook tries them at runtime and keeps the first that validates, so a rename alone doesn't break it.
3. Appends a small hook at the end of the copy — `window.__swbHook` with live getters for `ST`, `hole()`, `round()`, `tut()` — replacing the `__tg` hook the game turned off.
4. Rebuilds the page: the game.js tag is replaced with the edited code (relative imports rewritten to absolute URLs), the old game is stopped by cancelling its timer/animation-frame ids (the native `requestAnimationFrame` is never replaced), and the new page is written with `document.write`. Same address, so the game loads normally; **the round restarts**. localStorage (settings, Shot Book, tombstones) survives. After the swap the injector verifies the hook actually appeared and alerts if the rebuilt game never came up.
5. **Posting block (sandbox loader):** before the game starts, the guard refuses every non-GET fetch to `/api/`, makes `sendBeacon` pretend success, and swaps WebSocket for an inert class that never connects. **The edited copy cannot send scores or join live matches — rounds played in it do not post.**
6. **Daily mode (daily loader):** a second loader sets `window.__swbDaily` before loading the injector. The copy then lets REST posting flow exactly like the real client — `/api/start` hands back its signed run id, the round submits and verifies — **so daily rounds count**. WebSocket stays off (live matches aren't part of the daily). Inject from the home screen *before* starting the round: the swap restarts the game, so a round already in progress on the real page is left behind. Note the trade-off: sandbox mode is invisible to the leaderboard by design, while a daily-mode copy is a patched client posting real scores — the swings are genuine game physics and the server verifies by replaying them, but the copy is inherently more visible than the old on-page hook was.

The loaders also self-report: a loader alerts if the injector script fails to load or doesn't start within 5 s, and the injector names the stage it failed at (start → fetch game+page → patch game → swap page → verify hook).

Shot execution: the bot plans with the game's own `sim.js`/`ball.js`/`hole.js` (shot luck is seeded by day/hole/shot, so lines are reproducible), sets club and aim through the game's own controls, and for the swipe it fakes the clock itself — `performance.now()` is briefly replaced so every touch point goes out under its scripted timestamp (0.64 s down, 0.2 s up: 3.2:1), then the real clock is restored.

## Install on iPhone (Safari)

1. Copy everything in [`dist/bookmarklet-loader.txt`](dist/bookmarklet-loader.txt) — the small loader (a few hundred characters; this repo is public, so it fetches the bot from jsDelivr on each tap). Open the file, tap **Raw**, then Select All and Copy. For Daily mode use [`dist/bookmarklet-loader-daily.txt`](dist/bookmarklet-loader-daily.txt) instead. The full self-contained version is in [`dist/bookmarklet.txt`](dist/bookmarklet.txt) if the CDN is ever unavailable, or open `docs/index.html` and use its Copy button for that full version.
2. In Safari, open any page. Tap **Share → Add Bookmark**, name the bookmark `Swingle Bot`, and save it.
3. Open **Bookmarks → Edit**, tap `Swingle Bot`, clear the address, paste the code, and tap **Done**.
4. Open playswingle.com and wait for it to load. Tap the address bar, type `Swingle Bot`, and tap the bookmark. The injector banner appears, the game restarts with the hook, and the panel opens. Tapping the bookmark again brings the panel back.

This only works in the browser. It doesn't work inside the Swingle iPhone app.

## Modes

| Mode | What it does |
| --- | --- |
| **Auto** | Picks the club, aim and power, then swings cleanly: 3.2 : 1 tempo on full swings, 2 : 1 on putts. *Auto-play* plays the whole round. *Precision shot* (checkbox in the Auto menu) runs the normal search as a floor, then a wider, finer search — every reachable club, a wider aim sweep, extra power samples, a finer putt sweep and a final ultra-fine Precision grid — so it can only beat the normal result, never lose to it. Slower. Applies to Play shot, the floating button, and Auto-play. |
| **Assist** | You aim and pick the club with the game's controls, and the bot does the swipe. *Auto power* chooses the power, or you set it with the slider. |
| **Caddie** | You swing yourself. An overlay shows the best club, aim and power, and where the ball will finish. *Set club + aim for me* sets them up. A live power bar and tempo coach run while you swipe. |
| **Human Classic** | The original human mode: the planned shot is played as a timed swipe with human-style errors (aim, power, tempo, bend) that start at the warm-up level and fade over the number of warm-up shots you set. **Daily and past courses.** Works with Play shot, Swing and Auto-play. |

The panel is transparent, and a floating **▶ Play shot** button sits on the left of the screen (above the club bar) so a shot can be played without opening the panel — it stays visible when the panel is shrunk with – as well as when it's open. It does exactly what the panel's Play shot button does, including Human mode and Precision settings.

**Shot Book:** the bot remembers its searches. Playing the same course again lands on near-identical contexts — every tee shot, and approach/putt spots within about a metre, with the same pin and similar wind — so the best candidate found for each context is banked in localStorage (up to 400 contexts). On a repeat visit the banked shot is re-checked first: a banked ace replays instantly, and a mature entry (1,500+ sims banked and still rating well) skips the broad search and spends the budget refining around the known shot. Every visit adds its sims to the bank, so repeat rounds get faster and the stored shot keeps improving. The status line reports book hits ("Book: known shot, visit N (X sims banked)").

The book also learns from real outcomes: if a banked shot actually finishes in water or OB, the entry is marked wet and demoted (never fast-path, never mature); a second wet finish deletes it and leaves a **wet-line tombstone** at its predicted finish — the planner then pays a cost, growing with repeats, for any candidate finishing within 12 m of a tombstone, so it stops re-deriving a line that has already put the real ball in the water. Dry finishes teach the book aim offsets: each finish's actual-versus-predicted offset is averaged into its entry, and banked aims are pre-corrected by that offset on the next visit ("aim corrected from real results" in the status line). The planner also charges a hazard-margin penalty for simulated finishes within about 4 m of water/OB, so a shot that stops a metre from the lake no longer scores like one in the middle of the fairway.

## How it works

- The bot reads the game state through `window.__swbHook`, installed by the injector into its rebuilt copy of the game (see above). It changes club and aim by sending the game's own key and drag inputs.
- The bot imports the game's physics modules (`sim.js`, `ball.js`, `hole.js`) at the same URLs the game uses. It then plays candidate shots through `launch` / `shotStep` / `settle` with the same per-shot random seed, so the prediction uses the same modeled inputs.
- For each candidate swipe, a copy of the game's swipe maths works out the tempo, start line and bend that the game will read from it. That lets Human Classic plan around its own curve.
- The planner first runs a coarse search over club, aim and power (a few hundred simulated shots), then refines in finer passes. It scores each finishing spot by estimated strokes left, with penalties for water and out of bounds.

If Swingle changes `game.js` so the usage patterns no longer match, or changes its physics files, the bot will need an update.

## Build

```sh
npm install
npm run build
```

This rebuilds `dist/bot.min.js`, `dist/inject.min.js`, the loader bookmarklets, `dist/bookmarklet.txt` and `docs/index.html` (the install page) from `src/bot.js` and `src/inject.js`.

## Files

- `src/bot.js`: the bot (readable source)
- `src/inject.js`: the injector (readable source)
- `dist/bookmarklet.txt`: the full bot code to paste into a bookmark (no CDN)
- `dist/bookmarklet-loader.txt` / `dist/bookmarklet-loader-daily.txt`: the small CDN loaders (sandbox / Daily)
- `dist/bot.min.js`, `dist/inject.min.js`: minified builds the loaders fetch
- `docs/index.html`: install page with a Copy button (built from `docs/install.template.html`)
- `build.mjs`: build script
- `CHANGELOG.md`: version history for both Muse lines
