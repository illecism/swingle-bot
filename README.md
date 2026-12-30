# Swingle Bot — 2.3 Null

> **Null branch:** everything from 2.3 Main (including the Human 2.1 four-tier practice intelligence), with nothing blocked — Human Classic, Human 2.0 and Human 2.1 (skill levels, animated aim/swing, strategy/confidence search and uncertainty learning) all work on the daily course, Auto-play works in every Human mode, Precision shot is in the Auto menu, the panel is transparent, and a floating ▶ Play shot button sits on the left of the screen.

A helper for [playswingle.com](https://playswingle.com) that runs as a Safari bookmarklet on iPhone (it also works in desktop browsers). Before each automated shot, it uses the game's physics code to estimate the landing. Actual timed gestures and simulated results can differ.

## Branches

- **`muse`** — this full-featured line (Human Classic, 2.0 and 2.1, Ace luck, Precision, Shot Book), currently at **b22**. This branch (`null`, the line's original name) holds the same b22 build.
- **`stable/s1`** — the basics only: clean Auto, Assist, Caddie, Human **Classic**, Precision, Shot Book. No Human 2.0/2.1, no Ace luck. See [CHANGELOG.md](CHANGELOG.md) for the full history of both lines.
- **`main`** — upstream 2.3, untouched by the Muse work.

## The injector (b18): the game turned off its test hooks

The game update gated `window.__tg` and the `__fakeNow` clock behind a localhost-only `DEV` check, so on the live site the old bookmarklet has nothing to read and its scripted swipes lose their tempo. The bot now starts with an **injector** (`src/inject.js`, built to `dist/inject.min.js`; the loader bookmarklet loads it):

1. Downloads `game.js` (the same file the browser already loaded) and a fresh copy of the page.
2. Finds the game data by usage patterns, not names: the state object is whatever gets `.previewDirty = true`, the hole is whatever has `.pin.x` read, the round is whatever has `.holes[` indexed, the tutorial is whatever has `!x.step` tested. Up to four candidate names per role; the hook tries them at runtime and keeps the first that validates, so a rename alone doesn't break it.
3. Appends a small hook at the end of the copy — `window.__swbHook` with live getters for `ST`, `hole()`, `round()`, `tut()` — replacing the `__tg` hook the game turned off.
4. Rebuilds the page: the game.js tag is replaced with the edited code (relative imports rewritten to absolute URLs), the old game's timers/animation/graphics are stopped, and the new page is written with `document.write`. Same address, so the game loads normally; **the round restarts**. localStorage (settings, Shot Book, tombstones) survives.
5. **Posting block (sandbox loader):** before the game starts, the guard refuses every non-GET fetch to `/api/`, blocks `sendBeacon`, and disables WebSocket. **The edited copy cannot send scores or join live matches — rounds played in it do not post.**
**Working-variant lessons (b22):** a second, older-bot implementation of the same swap (past-courses only) was compared line by line. Three of its choices are adopted here: (1) it stops the old game by **cancelling timer/animation-frame ids** (fresh registration + margin) instead of replacing `requestAnimationFrame` — the native rAF is never touched, so the black-screen class of bug can't recur, and the b20 guard workaround is gone; (2) its WebSocket replacement is an **inert class** (constructible, `readyState` 3, no-op send/close) rather than a throwing stub, so game code that constructs a socket at startup can't crash the module before the hook is appended; (3) `sendBeacon` pretends success (`true`) so nothing retries. The injector also now **verifies the hook after the swap** (polls up to 30s, alerts if the rebuilt game never comes up). Not adopted: its past-courses-only gate — the null branch stays ungated by the user's standing instruction.

**Diagnostics (b21):** after a field report that a tap did nothing at all, the loaders and injector now report where they stop. The loader alerts if the injector script fails to load or doesn't start within 5s; the injector sets `window.__swbStage` as it works (start → fetch game+page → patch game → swap page) and its failure alert names the stage.

**Black-screen fix (b20):** the first swap left the course view black — HUD and panel fine, 3D never drawn. The injector stubs `requestAnimationFrame` to stop the old game, but `document.write` keeps the same `window`, so the stub survived into the rebuilt page and the new game's render loop never ran. The guard script at the top of the rebuilt page now deletes the stub before the game module executes.

6. **Daily mode (daily loader, b19):** a second loader sets `window.__swbDaily` before loading the injector. The copy then lets REST posting flow exactly like the real client — `/api/start` hands back its signed run id, the round submits and verifies — **so daily rounds count**. WebSocket stays off (live matches aren't part of the daily). Inject from the home screen *before* starting the round: the swap restarts the game, so a round already in progress on the real page is left behind. Note the trade-off: sandbox mode is invisible to the leaderboard by design, while a daily-mode copy is a patched client posting real scores — the swings are genuine game physics and the server verifies by replaying them, but the copy is inherently more visible than the old on-page hook was.

Shot execution is unchanged in spirit: the bot plans with the game's own `sim.js`/`ball.js`/`hole.js` (shot luck is seeded by day/hole/shot, so lines are reproducible), sets club and aim through the game's own controls, and for the clean swipe it now fakes the clock itself — `performance.now()` is briefly replaced so every touch point goes out under its scripted timestamp (0.64 s down, 0.2 s up: 3.2:1), then the real clock is restored. Human mode's timed practice swipe is untouched.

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
| **Human 2.0** | Synthetic skill profiles, session tendencies and correlated power/aim/tempo variation, with frame-by-frame (smooth animated) aim and swing motion, and selectable skill levels. **Daily and past courses.** Play shot or Swing, or Auto-play the whole round while selected. On the null branch, Play shot also re-scores a grid of aim/power offsets under the session's sampled human dispersion and picks the best expected finish (dispersion-aware aiming — aim at the safe side of your own spread). **Ace luck** (null branch, Human 2.0/2.1): when the chosen shot is ace-able — the nominal line holes out or finishes within 1.5 m of the cup — the bot draws up to 24 human-error samples instead of one and keeps the luckiest (the one whose simulated finish is best, stopping early if a draw holes out). The swing stays fully human in motion and style; only the luck of the draw is rigged. The status line reports when Ace luck fires. **Ace hunt** (b15): if Ace luck is on and the chosen line is not ace-able, the bot first runs the Precision planner as a dedicated hunt for a cup/near-cup line and adopts it when it beats the tier planner's pick — the tier search alone (338 sims at Experienced) rarely gets within 1.5 m, so Ace luck had nothing to grab. Separately (b16): if the game rejects the timed Human practice swing — seen on a 12 ft fringe chip, where the whole gesture completed but the game never left address — the bot now falls back to the clean swipe with the same human-chosen club/aim/power instead of abandoning the shot to a manual swing. And **wet-line tombstones** (b17): hole 2 kept going wet because the loop was self-erasing — a banked line finishes wet twice, gets deleted, the fresh search re-derives the same sim-optimal line, wet again, and the offset learning never accumulates because it needs a dry finish. Now a deleted line leaves a tombstone at its predicted finish for that context, and every planner (clean plan, 2.1 scoring/confidence, dispersion sampling, Ace luck) pays a cost — growing with repeats — for any candidate finishing within 12 m of it, so the search is pushed off the proven-wet line permanently. |
| **Human 2.1** | Four tier-specific planners with adaptive candidate search, risk-aware ranking and optional two-shot/uncertainty analysis. **Daily and past courses.** Play shot, Swing, or Auto-play. |

Scores from Auto, Assist and Caddie on today's course count on the daily leaderboard. Past courses are practice only.

On the null branch the panel is transparent, and a floating **▶ Play shot** button sits on the left of the screen (above the club bar) so a shot can be played without opening the panel — it stays visible when the panel is shrunk with – as well as when it's open. It does exactly what the panel's Play shot button does, including Human mode and Precision settings.

**Build number (null branch):** every build bumps a build tag (`b1`, `b2`, …; currently `b22`) shown in the panel header, the shrunk "⛳ Bot" pill and the Ready status line — so the running build can be identified from any screenshot. **Shot book (null branch):** the bot remembers its searches. Playing the same course again lands on near-identical contexts — every tee shot, and approach/putt spots within about a metre, with the same pin and similar wind — so the best candidate found for each context is banked in localStorage (up to 400 contexts). On a repeat visit the banked shot is re-checked first: a banked ace replays instantly, a mature entry (1,500+ sims banked and still rating well) skips the broad search and spends the budget refining around the known shot, and Human 2.1 seeds its candidate leaders with the banked shot. Every visit adds its sims to the bank, so repeat rounds get faster and the stored shot keeps improving. The status line reports book hits ("Book: known shot, visit N (X sims banked)"). The book also learns from real outcomes: if a banked shot actually finishes in water or OB, the entry is marked wet and demoted (never fast-path, never mature, never seeded); a second wet finish deletes it. Separately, both the standard planner and Human 2.1 now charge a hazard-margin penalty for simulated finishes within about 4 m of water/OB, so a shot that stops a metre from the lake no longer scores like one in the middle of the fairway. A second recording showed the deeper hole-2 problem: on long shots the primary search alone consumed the whole time budget, so Human 2.1's follow-up and confidence stages — the ones that model the real swing's curve — never ran at all. The primary search now stops at about 62% of the clock whenever the tier has analysis stages, reserving the rest for them; confidence ranking also weights hazards three times harder and counts near-hazard finishes as half-hazards. A third recording (b12, all stages running, aim 8.4° left, predicted fairway) still went in the water: the real timed swipe came out a thin 6:1 pull whose dispersion is far wider than the modeled human error. So b13 (a) inflates the dispersion used by the confidence trials (×1.75 minimum off the green) and by dispersion-aware aiming (×1.5), so risky lines show their wet finishes in the model too, and (b) teaches the Shot Book real aim offsets: every dry finish's actual-versus-predicted offset is averaged into its book entry, and banked aims are pre-corrected by that offset on the next visit ("aim corrected from real results" in the status line).
## Human 2.1 practice intelligence

Enable Human mode, select Human 2.1 and choose Beginner, Casual, Experienced or Expert. Classic and Human 2.0 remain selectable. Auto selects the club, nominal aim and power; Assist with Auto power searches power for the currently selected club and nominal aim, with the existing modeled swing variation. Assist with manual power uses the chosen power without the new strategy search.

| Tier | Standard budget | Difficult budget | Follow-up trials per finalist | Confidence trials per finalist |
| --- | ---: | ---: | ---: | ---: |
| Beginner | 240 | 500 | 0 | 0 |
| Casual | 650 | 1,500 | 0 | 0 |
| Experienced | 1,600 | 5,000 | 12 | 25 |
| Expert | 3,000 | 15,000 | 24 | 100 |

These are caps across simulated first shots, follow-ups and confidence trials, not promised counts. Putts use lower caps (500 normally, up to 1,500 for difficult putts). Each tier has its own club breadth, angle span, refinement fraction and hazard/tree cost. Higher tiers test up to three distinct finalists, retain a non-cup safe alternative if available, and use bounded second-shot estimates from eligible first landings. A nominal cup triggers a limited refinement window before confidence testing; lower tiers may accept it immediately. A modelled cup is not a guaranteed ace.

Time budgets are approximately 3.5/5/8.5/12 seconds on Main (soft, checked between trials); on the null branch Expert's budget is raised to 26 seconds so long shots can finish their search and reach the follow-up/confidence stages; a slow device may stop earlier in the search. Incomplete confidence comparisons do not replace the nominal ranking. Where comparable completed follow-ups are available, those can inform the fallback. Candidate seeds are remembered in memory only for the same exact starting context, skill and control mode. Within a practice round, available matched landing residuals adjust the modeled uncertainty used in the confidence trials, not the real aim or automatic feedback correction. The confidence samples use consistent modeled variation at the original shot seed; they are not real measured success probabilities. The game physics and actual timed swipe remain unverified on a physical iPhone.

Validation: Main's 36 mocked/static checks passed, including four-tier non-ace search depth, budget accounting, safe fallback/confidence completeness, daily gating, cancellation, and no changes to Classic and Human 2.0 swing-model functions or timed motion. The null branch changes only that daily gating (daily course enabled, Auto-play allowed, uncertainty learning ungated) plus Precision, labels/docs, the transparent UI and the floating button; the bookmarklet build re-verifies that the built code parses.

## Main versus beta

Main has Auto, Assist and Caddie, with a Human mode toggle and Classic / Human 2.0 / Human 2.1 selector. In Human 2.0 or 2.1, choose Beginner, Casual, Experienced or Expert. The model profile resets with a new round or skill. The bias schedule is synthetic, not feedback-based learning or calibrated from recorded players. Aim is interpolated over frames and the practice swipe is sent over elapsed real time rather than using the existing instantaneous fake-clock path. The idealized physics prediction may differ from the actual timed swipe. Closing the panel, switching settings or tabs, changing the course/ball, hiding the page, resizing or an interrupted motion cancels before further shooting where possible; an already-launched shot cannot be undone. An unsupported gesture reports an error instead of retrying with another swing. Main's original restriction against Human mode on the daily course is **removed on this branch**: Human Classic, Human 2.0 and Human 2.1 are enabled on the daily course as well as past courses.

The Practice Lab, map, remembered-shot search, trajectory search and confidence diagnostics remain on [beta/v2.1](https://github.com/illecism/swingle-bot/tree/beta/v2.1). No Lab code or tab is included in Main.

Validation: 17 mock/static checks passed, including the prior Classic shot path, Human 2.0 gating, frame interpolation, cancellation and controls. Actual course integration and iPhone Safari/Chrome behavior still require device testing. Use automation only where permitted.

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


