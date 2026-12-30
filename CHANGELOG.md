# Changelog

## Branches

- **`stable/s1`** — the basics only: clean Auto, Assist, Caddie, Human **Classic**, Precision shot, Shot Book. No Human 2.0, no Human 2.1, no Ace luck. Builds tagged `s1`, `s2`, …
- **`muse`** — the full-featured line (everything, including Human 2.0/2.1 and Ace luck). Builds tagged `b1`, `b2`, … Currently at **b22**. (`null` holds the same b22 build; it was this line's original name.)
- **`main`** — the stable build (s1) lives here as of 2026-12-29; upstream 2.3 remains on `release/v2.3-human21`.

Both Muse lines share the same injector (`src/inject.js`): since the game update DEV-gated its test hooks, the bot rebuilds the page around a patched copy of `game.js` with a `window.__swbHook`, in sandbox mode (scores don't post) or Daily mode (scores post).

## Stable line

### s1 — 2026-12-29
First stable build, cut from b22. Removed: Human 2.0 (skill profiles, dispersion-aware aiming, animated practice swing), Human 2.1 (four-tier strategy/confidence engine), Ace luck and Ace hunt. Kept: clean Auto + Auto-play, Assist, Caddie trainer, Human Classic (timed swipe with warm-up errors), Precision shot, Shot Book with aim-offset learning and wet-line tombstones, hazard-margin penalty, transparent panel + floating ▶ Play button, injector with sandbox and Daily loaders. Settings saved by the full build carry over; Human mode simply runs as Classic.

## Full line (muse / null)

### b22 — 2026-12-29
Injector: stop the old game by cancelling timer/animation-frame ids instead of replacing `requestAnimationFrame`; inert constructible WebSocket class instead of a throwing stub; `sendBeacon` pretends success; post-swap hook verification (alerts if the rebuilt game never comes up). Adopted from a line-by-line comparison with a working older variant of the same swap.

### b21 — 2026-12-29
Injector/loader diagnostics: loaders alert if the injector script fails to load or doesn't start within 5 s; the injector tracks its stage (`__swbStage`) and names it in failure alerts.

### b20 — 2026-12-29
Black-screen fix: b19's rAF stub survived the page swap in the same window and froze the rebuilt game's render loop. (Superseded by b22's id-cancellation, which removes the stub entirely.)

### b19 — 2026-12-29
Injector Daily mode: a second loader (`window.__swbDaily`) lets REST posting flow like the real client, so daily rounds count. WebSocket stays off. Sandbox loader remains the no-posting default.

### b18 — 2026-12-29
The injector. The game DEV-gated `window.__tg`/`__fakeNow` to localhost, killing the old bookmarklet on the live site. New `src/inject.js`: downloads `game.js` + the page, pattern-finds ST/HOLE/ROUND/TUT by usage, appends `window.__swbHook`, blocks posting in the copy, `document.write`-swaps the page (round restarts), and the bot fakes `performance.now()` itself for clean swipes.

### b17 — 2026-12-20
Wet-line tombstones: a Book line deleted after two real wet finishes leaves a tombstone at its predicted finish; every planner pays a growing cost for finishing within 12 m of one. Breaks the hole-2 loop (delete → re-derive the same line → wet again).

### b16 — 2026-12-20
Practice-swing fallback: if the game rejects the timed Human practice swing (never leaves address), fall back to the clean swipe with the same club/aim/power instead of abandoning the shot.

### b15 — 2026-12-20
Ace hunt: with Ace luck on and the chosen line not ace-able, run the Precision planner as a dedicated hunt and adopt its line if it cups, finishes ≤1.5 m, or costs less.

### b14 — 2026-12-20
Ace luck (Human 2.0/2.1): on ace-able shots, draw up to 24 human-error samples and keep the luckiest instead of a single draw.

### b13 — 2026-12-20
Real-dispersion inflation (confidence trials ×1.75 minimum off the green, dispersion aiming ×1.5) after a recording showed the real timed swipe is far wilder than the model; Shot Book aim-offset learning from real dry finishes.

### b12 — 2026-12-20
Build number in the panel header, shrunk pill and Ready line.

### b11 — 2026-12-20
Human 2.1 confidence-stage fix: the primary search is capped at ~62% of the clock when the tier has follow-up/confidence stages (long shots were eating the whole budget); confidence hazard weighting raised; hazard-margin penalty raised to a full tier hazard.

### b10 — 2026-12-20
Hazard-margin penalty (~4 m probe) in the planners; outcome-aware Shot Book (real water/OB marks an entry wet and demotes it; second wet finish deletes it).

### b9 — 2026-12-20
Dispersion-aware aiming for Human 2.0: re-score aim/power offsets under sampled human error and keep the best expected finish.

### b8 — 2026-12-20
Shot Book: persistent per-context best shot in localStorage (≤400 entries). Banked aces replay instantly; mature entries skip the broad search and refine; every visit banks its sims back.

### b7 — 2026-12-20
Human 2.1 Expert search budget raised 12 s → 26 s.

### b6 — 2026-12-20
Rebased onto 2.3 Main (Human 2.1 four-tier practice intelligence); all null changes re-applied ungated; floating Play button raised.

### b5 — 2026-12-20
CDN loader added (public repo → tiny jsDelivr loader instead of the full bookmarklet).

### b4 — 2026-12-20
Precision shot restored from `dev/precision-human-v1.1` as an Auto-menu checkbox.

### b3 — 2026-12-20
Transparent UI and a floating ▶ Play shot button.

### b2 — 2026-12-20
Human 2.0 auto-play blocks removed — Auto-play works in Human 2.0.

### b1 — 2026-12-20
Daily-enable: removed the past-course gate from Human Classic/2.0 and shooting; everything runs on the daily course.
