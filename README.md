# Swingle Bot — v1.8 Beta

Combined simulation-only Results Viewer and obstacle/route analytics update. v1.4 Stable and v1.7 Beta remain unchanged. The live shot execution path is unchanged from v1.7. Beta settings use their own namespace.

## Practice Lab

Run a fixed-shot test, single-shot trajectory search, or two-shot strategy test with the existing controls. Search budgets remain 500 / 2,000 / 5,000 / 15,000 / 50,000 / 100,000. Stop a large run to inspect partial results. All newly added features analyze simulations only; no simulated candidate is applied to a live round.

After a run, tap Open Results Viewer. The enlarged, scrollable viewer displays a coordinate plot of settled positions using heat density or scatter points. Filter all landings, no reported hazards, tree-hit landings, water/OB landings, sampled collision positions or route seed locations. Select first or second stage. Start, pin, closest, best-ranked and best two-shot route are marked. Route connector lines are not flight paths. The plot does not reproduce course terrain, and density reflects how the search sampled candidates rather than actual shot probabilities. Collision positions are sampled after physics steps, not exact impacts; hazard-settled positions can include relief locations. Collision samples are capped per shot and aggregate into 5-yard cells. Missing positions and truncated event samples are counted; no reported collision does not prove clearance.

Route comparison reports follow-up counts, green and cup counts, hazards, trees, green rate and closest remaining distance for up to 12 eligible first-shot landing areas. Rates from unequal or early-stopped samples are not statistically comparable probabilities. The two-shot search heuristic itself is unchanged from v1.7. This is obstacle and route diagnostics, not a new live obstacle-avoidance planner.

## Exports

- Copy Results: summary and detailed best/closest shot and route records, plus aggregate analytics; button says Copied boss! on successful clipboard copy.
- Download PNG: current map view including selected filters.
- Download JSON: compact per-simulation rows, column definitions, aggregate collision cells, route comparison and detailed summary.
- Download CSV: one row per simulated shot with stage, route, club, power, aim, start/settled position, outcome and reported event names. Full time-step traces are not stored for each shot.

Downloads are requested locally from Safari; no external export upload is performed. The latest run is held in memory until a new test or reload. Large exports may consume significant memory on mobile. Safari download behavior and actual browser rendering are unverified.

## Validation

JavaScript parsing and 15 mock integration/data checks passed: single-shot, fixed-shot and two-stage counts, cancellation, early success, route reconciliation, clipboard summary, filters, mocked canvas drawing, JSON/CSV serialization and 100,000-row data stress. The synthetic stress test produced approximately 6.5 MB JSON and 8.8 MB CSV; actual file sizes vary. Real course physics integration, device performance and PNG/JSON/CSV downloads still need iPhone testing. Course snapshot callable references remain a limitation inherited from previous betas.

## Install

Refresh Safari before switching builds. Pinned loader:

```javascript
javascript:(function()%7Bvar%20s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@b495f2a5d8d0248dc5282c96bd1de40b522d54eb/src/bot.js';s.onerror=function()%7Balert('Swingle%20Bot%20v1.8%20Beta%20could%20not%20load.')%7D;document.head.appendChild(s)%7D)()
```
