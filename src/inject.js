/* Swingle Bot injector (stable branch; same injector as the muse line).
 *
 * The game update DEV-gated its test hooks: window.__tg and the __fakeNow
 * clock only exist on localhost now, so the old bookmarklet has nothing to
 * read on the live site. This injector rebuilds the page around a patched
 * copy of the game's own module:
 *
 *   1. Downloads game.js (the same file the browser already loaded) and a
 *      fresh copy of the page.
 *   2. Finds the game data by usage patterns, not names: the state object
 *      is whatever gets `.previewDirty = true`, the hole is whatever has
 *      `.pin.x` read, the round is whatever has `.holes[` indexed, the
 *      tutorial is whatever has `!x.step` tested. Up to four candidate
 *      names per role; the hook tries them at runtime and keeps the first
 *      that validates, so a rename alone doesn't break it.
 *   3. Appends a small hook, window.__swbHook, at the end of the copy —
 *      code inside the module can see its private variables. Live getters,
 *      so the bot always sees the current ball and hole.
 *   4. Replaces the game.js tag with the edited code (imports rewritten to
 *      absolute URLs), stops the old game's timers/animation/graphics, and
 *      document.write's the new page. Same address, so the game loads
 *      normally — the round restarts. The old game is stopped by
 *      cancelling its timer/frame ids, never by replacing
 *      requestAnimationFrame: b19's stub survived the swap in the same
 *      window and froze the rebuilt game's render loop (black screen).
 *   5. Before the game starts, a guard controls posting. Sandbox mode
 *      (default) refuses every non-GET fetch to /api/, blocks sendBeacon
 *      and disables WebSocket: the copy can't send scores or join live
 *      matches. Daily mode (window.__swbDaily set by the daily loader)
 *      lets REST posting flow like the real client so daily rounds
 *      count; WebSocket stays off in both modes.
 *
 * The bot itself is appended as a script tag and boots against
 * window.__swbHook. localStorage (settings, Shot Book) survives the swap
 * because the origin never changes.
 */
(async () => {
  const W = window;
  W.__swbInjectAlive = 1; W.__swbStage = 'start';   /* loader watchdog + failure stage (b21) */
  const BOT_FILE = 'bot.min.js';
  const mySrc = document.currentScript && document.currentScript.src;   /* captured synchronously: currentScript is gone after the first await */

  const loadBot = () => {
    const base = mySrc ? mySrc.replace(/inject\.min\.js.*$/, '') : 'https://cdn.jsdelivr.net/gh/illecism/swingle-bot@stable/s1/dist/';
    const s = document.createElement('script');
    s.src = base + BOT_FILE + '?t=' + Date.now();
    document.head.appendChild(s);
  };

  if (W.__swbHook) { loadBot(); return; }   /* already swapped: just (re)load the bot */

  /* Daily mode (set by the daily loader): the copy keeps the game's real
     posting, so rounds count — use it on the daily course. Sandbox mode
     (default) blocks posting: practice and past courses only. */
  const daily = !!W.__swbDaily;

  const gs = [...document.scripts].find(s => /\/game\.js/.test(s.src));
  if (!gs) { alert('Swingle Injector: open the game first (playswingle.com), then tap this bookmark.'); return; }
  const gameURL = gs.src;
  const V = new URL(gameURL).search || '';

  const note = document.createElement('div');
  note.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:2147483647;background:#121a20;color:#ffcc00;font:600 14px system-ui;padding:10px 14px;text-align:center';
  note.textContent = '⛳ Swingle Injector (' + (daily ? 'DAILY — scores post' : 'sandbox — scores do not post') + '): downloading the game…';
  document.body.appendChild(note);

  try {
    W.__swbStage = 'fetch game+page';
    const [gameText, pageHTML] = await Promise.all([
      fetch(gameURL).then(r => { if (!r.ok) throw new Error('game.js HTTP ' + r.status); return r.text(); }),
      fetch(location.href).then(r => { if (!r.ok) throw new Error('page HTTP ' + r.status); return r.text(); }),
    ]);

    W.__swbStage = 'patch game';
    /* ---- find the game's data by how it is used ---- */
    const find = (re, cap) => {
      const out = [];
      for (const m of gameText.matchAll(re)) { if (!out.includes(m[1])) out.push(m[1]); if (out.length >= (cap || 4)) break; }
      return out;
    };
    const stC = find(/([A-Za-z_$][\w$]*)\.previewDirty\s*=\s*true/g);
    if (!stC.length) stC.push(...find(/([A-Za-z_$][\w$]*)\.ball\s*=\s*newBall/g));
    const holeC = find(/([A-Za-z_$][\w$]*)\.pin\.x/g);
    const roundC = find(/([A-Za-z_$][\w$]*)\.holes\[/g);
    const tutC = [...find(/!\s*([A-Za-z_$][\w$]*)\.step\b/g), ...find(/([A-Za-z_$][\w$]*)\.step\s*&&/g), ...find(/const\s+([A-Za-z_$][\w$]*)\s*=\s*\{\s*step:/g)]
      .filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
    if (!stC.length || !holeC.length) { alert('Swingle Injector: could not find the game state in this build of game.js — the game changed shape. Nothing was swapped.'); return; }
    const thunks = list => list.map(n => '() => ' + n).join(', ');
    const hook = '\n;window.__swbHook = (() => {\n'
      + '  const tg = f => { try { return f(); } catch (e) { return undefined; } };\n'
      + '  const pick = (list, ok) => { for (const f of list) { const v = tg(f); if (v && ok(v)) return v; } return undefined; };\n'
      + "  const isST = v => typeof v === 'object' && 'ball' in v && 'aim' in v && 'club' in v;\n"
      + "  const isHole = v => typeof v === 'object' && v.pin && typeof v.pin.x === 'number';\n"
      + "  const isRound = v => typeof v === 'object' && ('holes' in v || 'day' in v);\n"
      + "  const isTut = v => typeof v === 'object' && 'step' in v;\n"
      + '  const holeList = [' + thunks(holeC) + '];\n'
      + '  return {\n'
      + '    get ST() { return pick([' + thunks(stC) + '], isST); },\n'
      + "    hole: () => pick(holeList, v => isHole(v) && typeof v.H === 'function') || pick(holeList, isHole),\n"
      + '    round: () => pick([' + thunks(roundC) + '], isRound),\n'
      + '    tut: () => pick([' + thunks(tutC) + '], isTut),\n'
      + '  };\n})();\n';

    /* ---- patch the copy: absolute imports + the hook ---- */
    let patched = gameText
      .replace(/(from\s+['"])\.\//g, '$1' + location.origin + '/')
      .replace(/(import\s*\(\s*['"])\.\//g, '$1' + location.origin + '/')
      .replace(/(import\s+['"])\.\//g, '$1' + location.origin + '/');
    patched += hook;
    patched = patched.replace(/<\/script/gi, '<\\/script');

    /* ---- the posting block, installed before the game starts ----
       Sandbox: refuse every non-GET /api/ fetch, block sendBeacon, disable
       WebSocket — the copy can't send scores or join live matches.
       Daily: REST posting flows like the real client (rounds count);
       WebSocket stays off (live matches are not part of the daily). */
    const guardHead = '<script>\n'
      + 'window.__swbV = ' + JSON.stringify(V) + '; window.__swbInjected = 1; window.__swbDailyMode = ' + (daily ? '1' : '0') + ';\n';
    const wsOff = "  window.WebSocket = class extends EventTarget { constructor(u) { super(); this.url = String(u); this.readyState = 3; } send() {} close() {} }; /* inert socket: constructible, never connects (b22) */\n";
    const guard = daily
      ? guardHead + wsOff + '</' + 'script>'
      : guardHead
        + '(() => { const rf = window.fetch.bind(window);\n'
        + "  window.fetch = (u, o) => { const url = typeof u === 'string' ? u : (u && u.url) || ''; const m = ((o && o.method) || (u && u.method) || 'GET').toUpperCase();"
        + " if (m !== 'GET' && /\\/api\\//.test(url)) return Promise.reject(new TypeError('Swingle Bot copy: posting is blocked')); return rf(u, o); };\n"
        + wsOff
        + '  if (navigator.sendBeacon) navigator.sendBeacon = () => true; /* pretend success so nothing retries (b22) */\n'
        + '})();\n</' + 'script>';

    /* ---- rebuild the page around the edited copy ---- */
    const tagRe = /<script[^>]*src="game\.js[^"]*"[^>]*>(?:<\/script>)?/;
    if (!tagRe.test(pageHTML)) { alert('Swingle Injector: could not find the game.js tag in a fresh copy of the page. Nothing was swapped.'); return; }
    const botBase = mySrc ? mySrc.replace(/inject\.min\.js.*$/, '') : 'https://cdn.jsdelivr.net/gh/illecism/swingle-bot@stable/s1/dist/';
    let html = pageHTML.replace(tagRe, guard + '\n<script type="module">\n' + patched + '\n</' + 'script>');
    const botTag = '<script src="' + botBase + BOT_FILE + '?t=' + Date.now() + '"></' + 'script>';
    html = html.includes('</body>') ? html.replace('</body>', botTag + '\n</body>') : html + botTag;

    W.__swbStage = 'swap page';
    note.textContent = '⛳ Swingle Injector (' + (daily ? 'DAILY' : 'sandbox') + '): restarting the game with the hook…';

    /* ---- stop the old game, then swap ----
       Cancel the old game's timers and pending animation frames BY ID
       (learn the current counter from a fresh registration, cancel a
       margin past it). requestAnimationFrame itself is never replaced:
       b19 stubbed it, the stub survived document.write in the same
       window, and the rebuilt game never drew a frame (black screen).
       Cancelling ids kills the old loop while leaving the native rAF
       intact for the new page (b22, adopted from a working variant). */
    try {
      const maxId = setTimeout(() => {}, 0);
      for (let i = 0; i <= maxId + 50; i++) { clearTimeout(i); clearInterval(i); }
      const maxRaf = requestAnimationFrame(() => {});
      for (let i = 0; i <= maxRaf + 50; i++) cancelAnimationFrame(i);
    } catch (e) {}
    try {
      document.querySelectorAll('canvas').forEach(c => {
        const g = c.getContext('webgl2') || c.getContext('webgl');
        const ext = g && g.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      });
    } catch (e) {}

    document.open();
    document.write(html);
    document.close();

    /* ---- verify the rebuilt game came up (b22) ---- */
    W.__swbStage = 'verify hook';
    for (let i = 0; i < 300 && !(W.__swbHook && W.__swbHook.ST); i++) await new Promise(r => setTimeout(r, 100));
    if (!W.__swbHook) alert('Swingle Injector: the rebuilt game did not come back up (no hook after 30s). Reload the page and tap the bookmark again.');
  } catch (e) {
    try { note.remove(); } catch (err) {}
    alert('Swingle Injector failed at [' + (W.__swbStage || '?') + ']: ' + (e && e.message ? e.message : e));
  }
})();
