# Swingle Bot — v1.6.1 Beta

Stable v1.4 remains frozen. v1.6.1 is a UI-only fix: a scrollable settings body, persistent header and tabs, visual viewport height limits, and touch-scroll handling. Seven focused checks passed; actual iOS scrolling still needs validation. This beta extends the simulation-only Practice Lab. Open the course, go to Lab, select a trajectory budget of 500, 2,000 or 5,000 and press Search trajectories. The scan compares eligible clubs, wide angles (including the full circle), and power values on a fixed simulated shot seed, then refines promising candidates. It stops early for an ace. Results include trajectories tested, green/cup counts, water/OB, reported tree events and best simulated result. A tree event is counted only if the physics step explicitly returns a matching event name; no reported event does not prove clear obstacle passage. The benchmark does not apply the shot to the live game or submit scores. Practice misses remain available separately in the fixed-shot test and do not affect trajectory scanning. Existing live shot behavior is unchanged.

Native clone fallback copies supported course data but retains references to callable helpers; their closures are not isolated. Unsupported objects return diagnostic errors. Course integration and iPhone runtime performance have not been verified. Seven focused helper tests and three mocked end-to-end tests (500 trajectories, early ace, cancellation) passed. The game physics module was not directly available for inspection, so collision event coverage and exact predictions are unverified.

## Install beta

Refresh Safari before switching versions. Use the pinned loader:

```javascript
javascript:(function()%7Bvar%20s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@533eb09307670030ab8d3252d58c99018fa44887/src/bot.js';s.onerror=function()%7Balert('Swingle%20Bot%20v1.6.1%20Beta%20could%20not%20load.')%7D;document.head.appendChild(s)%7D)()
```
