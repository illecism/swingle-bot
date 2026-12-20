# Swingle Bot — v2.1 Beta

Simulation-only Human 2.0 model and gesture preview, building on v2.0 terrain visualization and continuation. v2.0 Beta remains unchanged. v1.4 Stable and v1.8 Beta remain unchanged. Live shot execution is unchanged. Beta settings use their own namespace.

## Practice Lab

Run a fixed-shot test, single-shot trajectory search, or two-shot strategy test with the existing controls. Search budgets remain 500 / 2,000 / 5,000 / 15,000 / 50,000 / 100,000. Stop a large run to inspect partial results. All newly added features analyze simulations only; no simulated candidate is applied to a live round.

After a run, tap Open Results Viewer. Map defaults to Course map, which samples the snapshot's terrain classification using the existing physics surface query. Select Coordinates to show the original grid. The same points and projection are used in both modes. Terrain samples are approximate and do not reproduce game artwork or exact tree geometry. If terrain classification is unavailable, the coordinate grid remains available. PNG export reflects the selected map. The viewer displays heat density or scatter points. Filter all landings, no reported hazards, tree-hit landings, water/OB landings, sampled collision positions or route seed locations. Select first or second stage. Start, pin, closest, best-ranked and best two-shot route are marked. Route connector lines are not flight paths. The sampled map does not reproduce the exact course artwork, and density reflects how the search sampled candidates rather than actual shot probabilities. Collision positions are sampled after physics steps, not exact impacts; hazard-settled positions can include relief locations. Collision samples are capped per shot and aggregate into 5-yard cells. Missing positions and truncated event samples are counted; no reported collision does not prove clearance.

Route comparison reports follow-up counts, green and cup counts, hazards, trees, green rate and closest remaining distance for up to 12 eligible first-shot landing areas. Rates from unequal or early-stopped samples are not statistically comparable probabilities. The two-shot search heuristic itself is unchanged from v1.7. This is obstacle and route diagnostics, not a new live obstacle-avoidance planner.

## Continuing search batches

Press Search / continue trajectories or Test / continue two-shot strategy again to add the selected budget in new unique candidates. The history retains tested candidate keys, best and closest outcomes, search cursors, route seed results and cumulative analytics. Histories are isolated by course, hole, exact starting position, shot seed, lie, pin, numeric wind values, viewport dimensions and mode. Single-shot and two-shot histories are separate. Up to two recent histories are retained in memory; reloading the page clears them. Reset search history clears both histories. The first simulated success stops the batch early; a subsequent batch can continue exploring. Duplicate keys are based on quantized power and rounded angle at the relevant starting position. Some budgets may end early if unique candidates are exhausted. Fixed-shot variation tests remain separate. Exported reports include cumulative count, batch count and duplicates skipped.

## Map navigation

Pinch or use +/− to zoom (1–12×), drag to pan, Fit hole to frame the start and pin, Fit all to restore the full simulation extent. Overlay slider controls density opacity. The course surface is sampled more finely when stationary (4 px instead of 8 px), with coarse sampling during gestures. Overlapping best/closest labels are merged when nearby. Swipe outside the canvas to scroll the results viewer. PNG export reflects the current map view. This remains a sampled surface plot, not game artwork or exact tree locations. Heat density is recalculated for the visible viewport. Map state resets when a new batch begins. Thirteen mocked geometry/rendering and static checks passed; actual Safari touch behavior and performance still need testing.

## Remembered shot refinement

After a search, Refine remembered shots (Lab) adds the selected budget to the last matching search mode and concentrates candidate generation around remembered leaders while retaining exploration. It uses the same deduplication history and cumulative results. Confidence test runs 100 alternate simulated RNG seeds at unchanged best-first-shot modeled inputs; those trials are separate from the search and do not replace the best shot. It is a sensitivity diagnostic, not a measured real-world probability or human swing accuracy estimate. Both features are simulation-only and do not apply a shot to live play. History remains in memory only; reload clears it. Eleven mocked and static checks passed, including two consecutive 2,000-shot batches with no repeat launches, confidence trial accounting, context guard and stable/live path preservation. Actual Safari and Chrome for iOS compatibility have not been tested.

## Human simulation and smooth gesture preview (v2.1)

In Lab, select Shot model: Ideal, Human Classic (the previous fixed-shot practice-misses model), or Human 2.0. Human 2.0 offers Beginner, Casual, Experienced and Expert modeled skill levels, correlated power/aim/tempo variation, per-test player tendencies, lie-based difficulty and declining synthetic bias over repeated trials. Parameters are illustrative, not calibrated from recorded humans; the bias schedule is not feedback-based learning. A new model profile is sampled for each test.

Choose Preview & simulate one shot to watch a Lab-only animated aim adjustment, pull toward the target power, and release before a single physics trial. The animation is an illustrative preview of the sample's aim, pull distance and timing, not an exact rendering of live gestures. It uses the identical sampled inputs for the simulated trial. Fixed-shot batches remain fast and do not animate every shot. Stop, switching tabs, closing the panel, changing hole or ball position, or resizing cancels the preview before simulation. Search, confidence and refinement remain independent. The existing live Human Mode is explicitly labeled Classic and its shot execution is unchanged. The preview does not move the actual game aim, dispatch synthetic input, or submit results. The v2.1 settings namespace reads previous preferences as fallback and writes separately.

Validation: 20 mock/static checks passed, including JavaScript parse, unchanged live shot functions, skill/difficulty variation, animation phases and smooth endpoints, preview cancellation, sample reuse, and fixed-shot mode accounting. Actual phone/browser rendering and game-physics compatibility remain unverified.

## Exports

- Copy Results: summary and detailed best/closest shot and route records, plus aggregate analytics; button says Copied boss! on successful clipboard copy.
- Download PNG: current map view including selected filters.
- Download JSON: compact per-simulation rows, column definitions, aggregate collision cells, route comparison and detailed summary.
- Download CSV: one row per simulated shot with stage, route, club, power, aim, start/settled position, outcome and reported event names. Full time-step traces are not stored for each shot.

Downloads are requested locally from Safari; no external export upload is performed. The latest run is held in memory until a new test or reload. Large exports may consume significant memory on mobile. Safari download behavior and actual browser rendering are unverified.

## Validation

v1.9 JavaScript parsing and 14 new mock checks passed, including consecutive 2,000 + 2,000 single-shot and two-shot batches with zero repeated simulated candidates, best-shot retention, cumulative analytics, history reset and course/coordinate projection parity. v1.8 validation included: single-shot, fixed-shot and two-stage counts, cancellation, early success, route reconciliation, clipboard summary, filters, mocked canvas drawing, JSON/CSV serialization and 100,000-row data stress. The synthetic stress test produced approximately 6.5 MB JSON and 8.8 MB CSV; actual file sizes vary. Real course physics integration, device performance and PNG/JSON/CSV downloads still need iPhone testing. Course snapshot callable references remain a limitation inherited from previous betas.

## Install

Refresh Safari before switching builds. Pinned loader:

```javascript
javascript:(function()%7Bvar%20s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@62d93af555323b5e2cab13d86cdb02742f8ce35e/src/bot.js';s.onerror=function()%7Balert('Swingle%20Bot%20v2.1%20Beta%20could%20not%20load.')%7D;document.head.appendChild(s)%7D)()
```
