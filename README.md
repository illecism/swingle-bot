# Swingle Bot — v1.5.1 Beta

Experimental Practice Lab only. Stable v1.4 remains frozen. Open a course, choose a club and aim, open Lab, select power and 10/50/100 trials, then toggle Practice misses and Run simulation. The switch affects isolated simulations of the selected shot on current or older courses; it does not remove live-round safeguards. Simulated mishaps are counted but their final ball positions are not modeled. Trials use successive shot seeds; results are not a replay of real shots. Beta settings are stored separately. Native structuredClone is attempted first. The fallback copies supported data types and preserves callable course helpers by reference; helper closures are not isolated, and unsupported objects/accessors produce path-specific diagnostics. Live game integration has not been verified. Syntax and mock tests passed; live Safari and game physics integration remain unverified. Obstacle-aware planning is deferred.

## Install beta

Refresh the game before switching builds. Use this pinned bookmarklet:

```javascript
javascript:(function()%7Bvar%20s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@c13fe944cfa22fbbd245be18bc676a4f428a15e7/src/bot.js';s.onerror=function()%7Balert('Swingle%20Bot%20v1.5.1%20Beta%20could%20not%20load.')%7D;document.head.appendChild(s)%7D)()
```
