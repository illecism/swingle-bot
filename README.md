# Swingle Bot — v1.7 Beta

Simulation-only Practice Lab update. v1.4 Stable and v1.6.2 Beta are unchanged. Beta v1.7 has its own settings namespace.

## Tests

- Search trajectories: single-shot search, budgets 500 / 2,000 / 5,000 / 15,000 / 50,000 / 100,000.
- Test two-shot strategy: allocates 60% of the selected budget to first-shot candidates and the remainder to follow-ups from up to 12 distinct landing cells. Eligible first shots have no reported tree events, water, OB, or recorded penalty. Follow-ups use the next simulated shot seed and settled position. Rankings are heuristic; this is not an exhaustive search or proof of optimality. A simulated ace or clean two-shot hole-out stops the search early.
- Copy Results: exports JSON including course, hole, starting position, wind (available numeric properties), budget, counts, closest settled shot, best-ranked first shot, and best two-shot route if available. Each shot includes club, quantized requested and modeled power, angle, modeled options, seed index, start/pin/settled coordinates, distance, reported events and sampled post-step coordinates. Event samples are capped at 32 general events and 32 collision-like events; positions are not exact collision points. No reported tree event does not prove clearance. Closest settled position may include a hazard or tree strike. Clipboard fallback displays selectable text. Copy is enabled when a search has results and has stopped.

This Lab does not apply candidates to live play or submit scores. Course cloning retains callable helper references; their internal state is not isolated. Syntax and 10 mocked integration checks passed, including full budget, distinct landing cells, correct follow-up seed/position, early stopping, cancellation, and export contents. Actual game physics integration, Safari clipboard behavior, and large-budget performance need user testing.

## Install

Refresh Safari before switching builds and use this pinned loader:

```javascript
javascript:(function()%7Bvar%20s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@6b17cb17439bc90f93e61eb7879cfb30f825be21/src/bot.js';s.onerror=function()%7Balert('Swingle%20Bot%20v1.7%20Beta%20could%20not%20load.')%7D;document.head.appendChild(s)%7D)()
```
