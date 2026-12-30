/* Swingle Bot: full auto, assist (auto-swing) and tempo trainer for playswingle.com.
   Uses the game's own physics (sim.js) to predict every shot before it is hit. */
(async () => {
  const W0 = window;
  if (W0.__swb) { W0.__swb.open(); return; }
  let T = W0.__swbHook || W0.__tg;
  const hookOK = () => { try { return !!(T && T.ST && T.hole && T.hole()); } catch (e) { return false; } };
  if (!hookOK()) {
    /* After an injector swap this script can run before the game module:
       wait for the hook to come up before giving up. */
    const wait = ms => new Promise(r => setTimeout(r, ms)), t0 = Date.now();
    while (!hookOK() && Date.now() - t0 < 20000) { await wait(300); T = W0.__swbHook || W0.__tg; }
  }
  if (!hookOK()) { alert('Swingle Bot: no game hook found. On the live site the game no longer exposes one — tap the Swingle Injector bookmark first (it rebuilds the page with a hook and loads the bot automatically).'); return; }

  /* ---------- load the game's physics modules (same URLs = same module instances) ---------- */
  const gs = [...document.scripts].find(s => /\/game\.js/.test(s.src));
  const V = W0.__swbV || (gs ? new URL(gs.src).search : '');
  const imp = async p => {
    try { return await import(p); } catch (e) {
      return await new Promise((res, rej) => {
        const k = '__swbm' + Math.random().toString(36).slice(2);
        const s = document.createElement('script'); s.type = 'module';
        s.textContent = 'import * as m from ' + JSON.stringify(p) + ';window[' + JSON.stringify(k) + ']=m;window.dispatchEvent(new Event(' + JSON.stringify(k) + '));';
        addEventListener(k, () => res(W0[k]), { once: true });
        setTimeout(() => rej(e), 8000);
        document.head.appendChild(s);
      });
    }
  };
  let sim, ball, hl;
  try { [sim, ball, hl] = await Promise.all(['/sim.js', '/ball.js', '/hole.js'].map(p => imp(location.origin + p + V))); }
  catch (e) { alert('Swingle Bot: could not load the game physics. ' + e); return; }

  const ST = T.ST, CL = ball.CLUBS, PT = ball.PUTTER, SURF = ball.SURF, YD = hl.YD || 0.9144;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const uni = (a, b) => a + (b - a) * Math.random();
  const sgn = () => (Math.random() < 0.5 ? -1 : 1);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('swb_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('swb_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const S = Object.assign({ tab: 'auto', autoplay: false, deep: false, aceLuck: false, autopow: true, pow: 80, train: false, human: false, humanStyle: 'classic', humanSkill: 'experienced', warm: 200, x: null, y: null, min: false }, store.get('cfg', {}));
  S.autoplay = false;
  /* Null-branch build number — shown in the panel header, the shrunk pill and
     the Ready line so the running build is identifiable at a glance. Bump on
     every build: b1 daily-enable, b2 Human autoplay, b3 transparent UI + Play
     button, b4 Precision, b5 CDN loader, b6 v2.3/Human 2.1 rebase, b7 Expert
     26s, b8 Shot Book, b9 dispersion aiming, b10 hazard margin + wet Book,
     b11 confidence-stage fix, b12 version display, b13 real-dispersion inflation +
     Book aim-offset learning, b14 Ace luck, b15 Ace hunt, b16 practice-swing
     fallback, b17 wet-line tombstones, b18 injector (__swbHook) support,
     b19 injector Daily mode, b20 black-screen fix (rAF stub),
     b21 injector stage diagnostics, b22 id-cancel stop + inert socket. */
  const VER = 'b22';
  if(!['classic','human2','human21'].includes(S.humanStyle))S.humanStyle='classic';
  if(!['beginner','casual','experienced','expert'].includes(S.humanSkill))S.humanSkill='experienced';
  const save = () => store.set('cfg', S);

  /* ---------- game state helpers ---------- */
  const ctx = () => {
    const H = T.hole(), R = T.round && T.round();
    let hi = R && R.holes ? R.holes.indexOf(H) : 0; if (hi < 0) hi = 0;
    return { H, hi, day: R ? R.day : H.day, W: ball.windVec(H), x: ST.ball.x, z: ST.ball.z, n: ST.log ? ST.log.length : 0, lie: sim.lieAt(H, ST.ball.x, ST.ball.z) };
  };
  /* past course = round day is before today. Status display only — on the null branch it no longer gates Human mode, which is enabled on every course, daily included. */
  const isPast = () => { try { const R = T.round(); return !!(R && R.day && R.day < hl.dayKey()); } catch (e) { return false; } };
  const humanOn = () => !!S.human;
  const human2Selected=()=>!!S.human&&['human2','human21'].includes(S.humanStyle);
  const human21On=()=>human2Selected()&&S.humanStyle==='human21';
  const humanLabel=()=>S.humanStyle==='human21'?'Human 2.1':'Human 2.0';
  const human2On = () => human2Selected();
  const backLen = putt => clamp(innerHeight * 0.3, 95, 230) * (putt ? 0.75 : 1);
  const quant = (ci, p) => { const L = backLen(CL[ci].putter); return clamp(Math.round(clamp(p, 0.035, 1.12) * L), Math.ceil(0.031 * L), Math.floor(1.12 * L)) / L; };

  /* ---------- physics: play a shot exactly like the game/server does ---------- */
  const pureOpt = ci => (CL[ci].putter ? { dir: 0, speedMul: 1 } : { dir: 0, curve: 0, carryMul: 1, dAng: 0 });
  function simShot(c, ci, aim, p, opt) {
    const b = sim.launch(c.H, c.x, c.z, ci, aim, p, 0, opt || pureOpt(ci), sim.shotRng(c.day, c.hi, c.n));
    let kind = null;
    for (let n = 1; n <= sim.MAX_STEPS && !kind; n++) { const ev = sim.shotStep(c.H, b, c.W, n); if (ev && sim.TERMINAL[ev]) kind = ev; }
    return sim.settle(c.H, kind || 'rest', b, { x: c.x, z: c.z });
  }
  /* rough expected strokes left from a spot */
  function strokesFrom(H, x, z, lie) {
    const d = sim.distPinAt(H, x, z);
    if (lie === 'green') return d < 1 ? 1 : d < 4 ? 1.1 + (d - 1) * 0.05 : 1.25 + Math.min(0.6, (d - 4) * 0.04);
    if (lie === 'fringe') return 1.5 + Math.min(0.8, d * 0.03);
    let e = d < 60 ? 2.1 + d * 0.004 : 2.35 + (d - 60) / 170;
    if (lie === 'rough') e += 0.25; else if (lie === 'sand') e += 0.45;
    return e;
  }
  function cost(H, o) {
    if (o.res === 'cup') return 0;
    let lie = o.res === 'water' || o.res === 'ob' ? sim.lieAt(H, o.x, o.z) : o.res;
    if (lie === 'ob' || lie === 'water') lie = 'rough';
    return (o.pen || 0) + strokesFrom(H, o.x, o.z, lie) + sim.distPinAt(H, o.x, o.z) * 1e-4;
  }
  /* Is there water/OB within ~4m of this finish? A shot that stops a metre
     from the lake scores like one in the middle of the fairway until the
     real swing's extra curve or roll is added — the margin penalty makes
     planners keep a safety buffer from hazards (null branch). */
  function nearHazard(H, x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    for (const [dx, dz] of [[4,0],[-4,0],[0,4],[0,-4],[4,4],[-4,4],[4,-4],[-4,-4]]) { const l = sim.lieAt(H, x + dx, z + dz); if (l === 'water' || l === 'ob') return true; }
    return false;
  }
  const fmt = (H, o) => {
    if (o.res === 'cup') return 'IN THE HOLE';
    if (o.res === 'water') return 'Water (+1)';
    if (o.res === 'ob') return 'OB (+1)';
    const d = sim.distPinAt(H, o.x, o.z), nm = SURF[o.res] ? SURF[o.res].name : o.res;
    return nm + ', ' + (o.res === 'green' || o.res === 'fringe' ? Math.max(1, Math.round(d / 0.3048)) + ' ft' : Math.round(d / YD) + ' yd') + ' left';
  };

  /* ---------- the swipe: build pointer points, and work out what the game will read from them ---------- */
  const T0 = 100000;   /* fake clock (the game reads window.__fakeNow while a scripted swipe plays) */
  const pureStyle = ci => (CL[ci].putter ? { tb: 400, ratio: 2, start: 0, bend: 0 } : { tb: 640, ratio: 3.2, start: 0, bend: 0 });
  function buildSwipe(ci, p, sty) {
    const putt = !!CL[ci].putter, L = backLen(putt);
    const x0 = Math.round(innerWidth / 2), y0 = Math.round(innerHeight * 0.36);
    const dy = Math.max(1, Math.round(clamp(p, 0.02, 1.12) * L));
    const tb = sty.tb, td = sty.tb / sty.ratio;
    const P = [{ x: x0, y: y0, t: T0 }, { x: x0, y: y0 + 11, t: T0 + 16 }];
    if (dy <= 11) { P[1].y=y0+dy; P.push({ x: x0, y: y0 + dy, t: T0 + tb }); }
    else for (let i = 1; i <= 6; i++) { const f = i / 6; P.push({ x: x0, y: i === 6 ? y0 + dy : Math.round(y0 + 11 + (dy - 11) * (1 - (1 - f) * (1 - f))), t: i === 6 ? T0 + tb : T0 + 16 + (tb - 16) * f }); }
    const iTop = P.length - 1, top = P[iTop];
    const need = Math.max(30, top.y - y0), path = [];
    let x = top.x, y = top.y, s = 0;
    while ((Math.round(y) > y0 || path.length < 2) && path.length < 300) {
      const f = s / need, b = f < 0.35 ? 0 : Math.min(1, (f - 0.35) / 0.65) ** 2;
      const h = (sty.start + sty.bend * b) * Math.PI / 180, ds = path.length ? 9 : 20;
      s += ds; x += Math.sin(h) * ds; y -= Math.cos(h) * ds;
      path.push({ x: Math.round(x), y: Math.round(y), s });
    }
    const sEnd = path[path.length - 1].s;
    for (const q of path) { q.t = top.t + td * (q.s / sEnd); delete q.s; }
    path[path.length - 1].t = top.t + td;
    return { P: P.concat(path), iTop, x0, y0, L };
  }
  /* a copy of the game's swipeStrike maths (without the random mishaps), so planning sees the same shot */
  function swipeOpt(sw, ci, lie) {
    const c = CL[ci], P = sw.P, top = P[sw.iTop], end = P[P.length - 1];
    const tBack = Math.max(0.02, (top.t - P[0].t) / 1000), tDown = Math.max(0.02, (end.t - top.t) / 1000), ratio = tBack / tDown;
    const power = clamp((top.y - sw.y0) / sw.L, 0, 1.12);
    const seg = P.slice(sw.iTop), cum = [0];
    for (let i = 1; i < seg.length; i++) cum.push(cum[i - 1] + Math.hypot(seg[i].x - seg[i - 1].x, seg[i].y - seg[i - 1].y));
    const total = cum[cum.length - 1] || 1;
    const at = f => { const d = f * total; let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const u = cum[i] > cum[i - 1] ? (d - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0; return { x: seg[i - 1].x + (seg[i].x - seg[i - 1].x) * u, y: seg[i - 1].y + (seg[i].y - seg[i - 1].y) * u }; };
    const angOf = (a, b) => Math.atan2(b.x - a.x, -(b.y - a.y)) * 57.3;
    const chord = angOf(top, end), startA = angOf(top, at(0.4));
    let turn = angOf(at(0.6), end) - startA; turn = ((turn + 540) % 360) - 180;
    const prv = P[P.length - 2] || end, uu = prv.y !== end.y ? clamp((prv.y - sw.y0) / (prv.y - end.y), 0, 1) : 1, xCross = prv.x + (end.x - prv.x) * uu;
    const offDeg = Math.atan2(xCross - sw.x0, sw.L) * 57.3;
    const floor = (v, f) => Math.sign(v) * Math.max(0, Math.abs(v) - f);
    const dirDeg = floor(0.6 * (c.putter ? chord : startA) + 0.4 * offDeg, 0.6), curveDeg = c.putter ? 0 : floor(turn, 1.5);
    const lieK = lie === 'sand' ? 1.6 : lie === 'rough' ? 1.3 : 1, overK = 1 + Math.max(0, power - 1) * 4;
    const dirE = clamp(dirDeg / 10 * lieK * overK, -4, 4), curveE = c.putter ? 0 : clamp(curveDeg / 28 * lieK * overK, -3.5, 3.5);
    const ideal = c.putter ? 2.0 : 3.2, q = Math.log(ratio / ideal), tol = 0.2;
    const near = c.putter ? 0 : 0.07 * Math.min(1, (Math.abs(q) / tol) ** 2);
    let pen = clamp((Math.abs(q) - tol) / 0.4, 0, 1), kind = 'pure';
    if (tDown > (c.putter ? 0.75 : 0.45)) { pen = Math.max(pen, 0.85); kind = 'heavy'; } else if (pen > 0) kind = q < 0 ? 'heavy' : 'thin';
    const wild = Math.abs(startA) * (1 + (lieK - 1) * 0.6) * (1 + Math.max(0, power - 1) * 2);
    const mishap = !c.putter && (wild > 30 || ratio < 1.5 || tDown > 0.65 || ratio > 6.5 || Math.abs(turn) > 58);
    const opt = c.putter
      ? { dir: dirE * 0.018, speedMul: 1 + (kind === 'thin' ? 0.12 : kind === 'heavy' ? -0.14 : 0) * pen }
      : { dir: dirE * 0.045, curve: curveE + (kind === 'pure' ? 0 : (q > 0 ? 0.35 : -0.35) * pen), carryMul: 1 - near - (kind === 'heavy' ? 0.38 : kind === 'thin' ? 0.26 : 0) * pen, dAng: kind === 'heavy' ? 4 * pen : kind === 'thin' ? -6 * pen : 0 };
    return { opt, power: Math.max(0.02, power), ratio, mishap };
  }
  function doSwipe(sw) {
    const pts = [['pointerdown', sw.P[0].x, sw.P[0].y, sw.P[0].t]].concat(sw.P.slice(1).map(q => ['pointermove', q.x, q.y, q.t]));
    const e = sw.P[sw.P.length - 1]; pts.push(['pointerup', e.x, e.y, e.t + 30]);
    if (T.swipe) { T.swipe(pts); return; }
    /* The game times the swing with performance.now() — its __fakeNow test
       hook is localhost-only now — so fake the clock for the burst: every
       point goes out under its scripted timestamp and the real clock is
       restored right after (null branch, b18). */
    let fakeT = pts[0][3];
    Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => fakeT });
    try {
      for (const [type, x, y, t] of pts) { fakeT = t; (type === 'pointerdown' ? $('gl') : W0).dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, bubbles: true })); }
    } finally { delete performance.now; }
  }

  /* ---------- club + aim through the game's own controls ---------- */
  const key = code => { for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true })); };
  function setClub(ci) { for (let i = 0; i < 14 && ST.club !== ci; i++) key(ST.club > ci ? 'ArrowUp' : 'ArrowDown'); return ST.club === ci; }
  function ptr(type, id, x, y) { (type === 'pointerdown' ? $('gl') : W0).dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true })); }
  function aimTo(a) {
    const k = (ST.club === PT ? 0.0011 : 0.0024) * (ST.overhead ? -1 : 1), dx = (a - ST.aim) / k, x0 = 60, y0 = Math.round(innerHeight * 0.5);
    if (Math.abs(dx) > 22 && Math.abs(dx) < 50000) { ptr('pointerdown', 8, x0, y0); ptr('pointermove', 8, x0 + Math.sign(dx) * 20, y0); ptr('pointermove', 8, x0 + dx, y0); ptr('pointerup', 8, x0 + dx, y0); }
    ST.aim = a; ST.previewDirty = true;
  }
  const introTap = () => { ptr('pointerdown', 9, 40, 40); ptr('pointerup', 9, 40, 40); };

  /* ---------- shot book: remember searches across rounds (null branch) ----------
     Playing the same course again lands on near-identical contexts — every tee
     shot, and approach/putt spots within a metre or so, with the same pin and
     similar wind. The book banks the best candidate found per context in
     localStorage. A repeat visit re-checks the banked shot first: a banked ace
     is replayed instantly, a mature entry skips the broad search and spends
     the budget refining around the known shot, and every visit banks its sims
     back — so repeat rounds get faster and the stored shot keeps improving. */
  const BOOK_MAX = 400;
  const bookKey = c => {
    const w = c.W && typeof c.W === 'object' ? Object.keys(c.W).sort().map(k => c.W[k]).filter(Number.isFinite).map(v => Math.round(v * 2) / 2) : [];
    return [c.day, c.hi, Math.round(c.x), Math.round(c.z), c.lie, Math.round(c.H.pin.x), Math.round(c.H.pin.z), ...w].join('|');
  };
  const bookLookup = c => { const e = store.get('book', {})[bookKey(c)]; return e && Number.isFinite(e.aim) && Number.isFinite(e.p) ? e : null; };
  /* Correct a banked aim by the entry's learned real-world offset: if real
     finishes keep landing off[0]/off[1] metres from the predicted finish,
     aim at predicted-minus-offset so the real ball lands where the sim
     intended (null branch, b13). */
  function bookShiftedAim(c, e) {
    if (!e || !e.off || !Number.isFinite(e.ox)) return e;
    return { ...e, aim: Math.atan2(e.ox - e.off[0] - c.x, e.oz - e.off[1] - c.z) };
  }
  /* Wet-line tombstones (b17): when a banked line is deleted after repeated
     real wet finishes, remember WHERE it finished per context. Every
     planner pays a cost for finishing near a tombstone, growing with
     repeats — otherwise the fresh search just re-derives the same
     sim-optimal wet line forever (the daily hole-2 loop). */
  function tombPenalty(c, o) {
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) return 0;
    const list = store.get('tombs', {})[bookKey(c)] || [];
    let pen = 0;
    for (const p of list) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < 12) pen += (1.5 + (p.n || 1)) * (1 - d / 12); }
    return Math.min(4, pen);
  }
  function bookSave(c, row, tested) {
    if (!row || !Number.isFinite(row.cost)) return null;
    const b = store.get('book', {}), k = bookKey(c), old = b[k];
    let e;
    if (old && old.cost <= row.cost) { e = old; e.plays = (e.plays || 1) + 1; e.tested = (e.tested || 0) + tested; }
    else { e = { ci: row.ci, aim: row.aim, p: row.p, cost: row.cost, plays: ((old && old.plays) || 0) + 1, tested: ((old && old.tested) || 0) + tested, off: old ? old.off : undefined }; if (row.out && Number.isFinite(row.out.x)) { e.ox = row.out.x; e.oz = row.out.z; } }
    b[k] = e;
    const keys = Object.keys(b);
    if (keys.length > BOOK_MAX) { keys.sort((x, y) => (b[x].plays || 0) - (b[y].plays || 0)); for (let i = 0; i < keys.length - BOOK_MAX; i++) delete b[keys[i]]; }
    store.set('book', b);
    return e;
  }

  /* ---------- planner: search club / aim / power with the real physics ---------- */
  async function plan(c, o, prog) {
    const H = c.H, pinA = Math.atan2(H.pin.x - c.x, H.pin.z - c.z), dPin = sim.distPinAt(H, c.x, c.z);
    /* Precision shot (deep, ported from dev/precision-human-v1.1): run the normal search first as a floor, so Precision can only beat it, never lose to it. */
    const baseline = o.deep && o.full ? await plan(c, { ...o, deep: false }, prog) : null;
    if (baseline && baseline.cost === 0) return baseline;
    const memo = new Map(); let best = baseline;
    const ev = (ci, aim, p) => {
      p = quant(ci, p);
      const k = ci + ',' + aim.toFixed(6) + ',' + p.toFixed(6);
      let r = memo.get(k); if (r) return r;
      let opt = null, pw = p;
      if (o.sty) { const so = swipeOpt(buildSwipe(ci, p, o.sty(ci)), ci, c.lie); opt = so.opt; pw = so.power; }
      const out = simShot(c, ci, aim, pw, opt);
      r = { ci, aim, p, out, cost: cost(H, out) + (out.res !== 'water' && out.res !== 'ob' && nearHazard(H, out.x, out.z) ? 1.2 : 0) + tombPenalty(c, out) };
      memo.set(k, r); if (!best || r.cost < best.cost) best = r;
      return r;
    };
    const run = async (jobs, label) => {
      let t = performance.now();
      for (let i = 0; i < jobs.length; i++) {
        if(o.cancel&&o.cancel())throw new Error('Shot cancelled');
        ev(jobs[i][0], jobs[i][1], jobs[i][2]);
        if (performance.now() - t > 35) { prog && prog(label + ' ' + Math.round(100 * i / jobs.length) + '%'); await sleep(0); t = performance.now(); }
      }
    };
    const bk = o.full ? bookLookup(c) : null;
    let bkRow = null, bkMature = false;
    if (bk) {
      const bkS = bookShiftedAim(c, bk);
      bkRow = ev(bkS.ci, bkS.aim, bkS.p);
      if (bkRow.cost === 0 && !bk.wet) { const e = bookSave(c, bkRow, 1); bkRow.book = { hit: true, plays: e ? e.plays : 1, tested: e ? e.tested : 1, shifted: !!bk.off }; return bkRow; }
      bkMature = !bk.wet && (bk.tested || 0) >= 1500 && bkRow.cost <= bk.cost + 0.15;
      if (bkMature) prog && prog('Book · known shot, refining');
    }
    const jobs = [];
    if (o.full) {
      if (c.lie !== 'green') {
        const reach = [], clubs = [];
        for (let i = 0; i < PT; i++) if (ball.fullCarryM(CL[i]) * sim.lieMult(c.lie, CL[i]) * 1.04 >= dPin) reach.push(i);
        if (reach.length) { reach.sort((a, b) => ball.fullCarryM(CL[a]) - ball.fullCarryM(CL[b])); clubs.push(...reach.slice(0, o.deep ? reach.length : 4)); } else clubs.push(...(o.deep ? Array.from({ length: PT }, (_, i) => i) : [0, 1, 2, 4]));
        for (const ci of clubs) {
          const k = CL[ci], fc = ball.fullCarryM(k) * sim.lieMult(c.lie, k), r = Math.min(dPin, fc * 1.04) / fc;
          const p0 = r > 1 ? 1 + (r - 1) / 0.4 : k.wedge ? (-0.8 + Math.sqrt(0.64 + 0.8 * r)) / 0.4 : r;
          const ps = [-0.2, -0.12, -0.06, 0, 0.05, 0.1].map(d => p0 + d).filter(p => p > 0.035 && p <= 1.12);
          const angles = o.deep ? 0.48 : 0.3, step = o.deep ? 0.04 : 0.06;
          const powers = o.deep ? [...ps, p0 - 0.28, p0 - 0.16, p0 - 0.03, p0 + 0.025, p0 + 0.075, 1.12] : ps;
          for (let a = -angles; a <= angles + 0.0001; a += step) for (const p of powers) if (Number.isFinite(p) && p > 0 && p <= 1.12) jobs.push([ci, pinA + a, p]);
        }
      }
      if (c.lie === 'green' || c.lie === 'fringe' || dPin < 25) {
        const lf = c.lie === 'green' ? 1 : c.lie === 'fringe' ? 1.18 : 1.35;
        const p0 = sim.puttEff(H, c.x, c.z) / sim.puttRange(H, c.x, c.z) / (lf * lf);
        for (let a = -(o.deep ? 0.3 : 0.15); a <= (o.deep ? 0.3001 : 0.1501); a += o.deep ? 0.01 : 0.015) for (const m of [0.85, 0.95, 1, 1.05, 1.12, 1.2, 1.3, 1.45]) jobs.push([PT, pinA + a, p0 * m]);
      }
    } else for (let p = 0.04; p <= 1.12; p += 0.02) jobs.push([o.ci, o.aim, p]);
    if (!bkMature) await run(jobs, 'Thinking');
    if (!best) throw new Error('nothing to plan');
    const refine = async (n, da, dp, st) => {
      if (best.cost === 0) return;
      const tops = [...memo.values()].sort((a, b) => a.cost - b.cost), pick = [];
      for (const r of tops) { if (pick.length >= n) break; if (!pick.some(q => q.ci === r.ci && Math.abs(q.aim - r.aim) < da * 1.5 + 1e-9 && Math.abs(q.p - r.p) < dp * 1.5)) pick.push(r); }
      const j = [];
      for (const r of pick) for (let i = o.full ? -st : 0; i <= (o.full ? st : 0); i++) for (let k = -st; k <= st; k++) j.push([r.ci, r.aim + i * da, r.p + k * dp]);
      await run(j, 'Fine-tuning');
    };
    if (o.full) { await refine(4, 0.02, 0.03, 1); await refine(2, 0.007, 0.012, 1); await refine(1, 0.0025, 0.005, 1); if (CL[best.ci].putter) await refine(1, 0.001, 0.0025, 2); if (o.deep && best.cost !== 0) { const r = best, j = []; for (let a = -5; a <= 5; a++) for (let p = -3; p <= 3; p++) j.push([r.ci, r.aim + a * 0.0007, r.p + p / backLen(CL[r.ci].putter)]); await run(j, 'Precision'); } }
    else { await refine(2, 0, 0.006, 2); await refine(1, 0, 0.0015, 2); }
    if (o.full) {
      if (bkRow && best.cost !== 0) await refine(1, 0.0012, 0.002, 2);
      const e = bookSave(c, best, memo.size);
      if (e) best.book = { hit: !!bk, plays: e.plays, tested: e.tested, shifted: !!(bk && bk.off) };
    }
    return best;
  }

  /* ---------- Human mode (all courses, daily included — null branch) ---------- */
  const warmN = () => store.get('hum_n', 0);
  const warmE = () => { const N = Math.max(0, +S.warm || 0), n = warmN(); return n >= N ? 0 : Math.pow(1 - n / N, 0.8); };
  function drawHuman(e) {
    const jit = () => sgn() * uni(0.05, 0.1);
    return {
      full: { tb: uni(560, 730), ratio: 3.2 + jit(), start: gauss() * 0.5, bend: Math.random() < 0.6 ? sgn() * uni(2.5, 7) : gauss() * 1.2 },
      putt: { tb: uni(330, 470), ratio: 2 + jit(), start: gauss() * 0.4, bend: 0 },
      err: { ratio: Math.exp(gauss() * 0.5 * e), start: gauss() * 8 * e, bend: gauss() * 18 * e, p: 1 + gauss() * (0.006 + 0.12 * e), aim: gauss() * (0.0015 + 0.035 * e) },
    };
  }
  const withErr = (sty, err, putt) => ({ tb: sty.tb, ratio: clamp(sty.ratio * err.ratio, 0.8, 9), start: sty.start + err.start * (putt ? 0.4 : 1), bend: putt ? 0 : sty.bend + err.bend });

  /* Human 2.0 is opt-in and explicitly triggered by the player. On the null branch it runs on the daily course too, with its skill levels and smooth animated aim/swing. */
  const PRACTICE_HUMAN_SKILLS={beginner:1.8,casual:1.2,experienced:.7,expert:.38};
  function practiceHumanProfile(skill, random=gauss) {
    const scale=PRACTICE_HUMAN_SKILLS[skill]??.7;
    return {scale,powerBias:clamp(random(),-2,2)*.018*scale,aimBias:clamp(random(),-2,2)*.008*scale,tempoBias:clamp(random(),-2,2)*.045*scale};
  }
  function practiceHumanShot(c,input,profile,index,random=gauss) {
    const putt=!!CL[input.ci].putter,difficulty=c.lie==='sand'?1.5:c.lie==='rough'?1.25:1;
    const scale=profile.scale*difficulty*(1+Math.max(0,input.power-.85)*1.3),adaptation=1/Math.sqrt(1+index/15);
    const noise=()=>clamp(random(),-4,4), shared=noise();
    const powerError=profile.powerBias*adaptation+scale*(.023*shared+.018*noise());
    const aimError=profile.aimBias*adaptation+scale*(.006*shared+.008*noise());
    const tempo=profile.tempoBias*adaptation+scale*(.04*shared+.06*noise());
    return {aim:input.aim+aimError,p:quant(input.ci,input.power*(1+powerError)),
      sty:{tb:clamp((putt?400:640)*(1+scale*(.08*shared+.06*noise())),270,1250),
      ratio:clamp((putt?2:3.2)*Math.exp(tempo),.8,8),start:scale*(1.8*shared+1.3*noise()),bend:putt?0:scale*(3*shared+2.5*noise())}};
  }
  /* Dispersion-aware aiming (null branch, Human 2.0): the nominal planner finds
     the best perfect shot, but a human's spread around it can carry into a
     hazard the perfect shot never touches. Re-score a grid of aim/power offsets
     around the nominal shot under sampled human error (the session profile)
     and keep the offset with the best expected finish — aim at the safe side
     of your own dispersion, like a real player. */
  async function dispPlan(c, base, session, cancel) {
    const putt = CL[base.ci].putter;
    /* The real timed swipe is wilder than the model (b13): sample with an
       inflated profile so risky lines actually show their wet finishes. */
    const prof = putt ? session.profile : { ...session.profile, scale: session.profile.scale * 1.5 };
    const aims = putt ? [-0.012, -0.006, 0, 0.006, 0.012] : [-0.03, -0.015, 0, 0.015, 0.03];
    const pows = putt ? [0.97, 1, 1.03] : [0.98, 1, 1.02];
    const K = 14;
    let bestRow = null;
    for (const da of aims) for (const fp of pows) {
      if (cancel && cancel()) throw new Error('Shot cancelled');
      const aim = base.aim + da, p = clamp(base.p * fp, 0.035, 1.12);
      let sum = 0;
      for (let i = 0; i < K; i++) {
        const s = practiceHumanShot(c, { ci: base.ci, aim, power: p }, prof, session.count);
        const so = swipeOpt(buildSwipe(base.ci, s.p, s.sty), base.ci, c.lie);
        if (so.mishap) { sum += 12; continue; }
        const out = simShot(c, base.ci, s.aim, so.power, so.opt);
        sum += cost(c.H, out) + (out.res === 'water' || out.res === 'ob' ? 2.5 : 0) + tombPenalty(c, out);
      }
      const score = sum / K;
      if (!bestRow || score < bestRow.score) bestRow = { ci: base.ci, aim, p, score };
      await sleep(0);
    }
    if (!bestRow) return base;
    return { ...base, aim: bestRow.aim, p: bestRow.p, disp: { shift: bestRow.aim - base.aim, samples: K * aims.length * pows.length } };
  }
  /* Human 2.1: bounded strategy and confidence engine. On the null branch it runs on every course, daily included.
     All candidate, follow-up and uncertainty calculations are non-input simulations. */
  const PRACTICE21_TIERS={
    beginner:{normal:240,hard:500,clubs:2,span:.11,refine:.18,hazard:.65,tree:.04,look:0,confidence:0,ms:3500},
    casual:{normal:650,hard:1500,clubs:4,span:.28,refine:.28,hazard:1.3,tree:.15,look:0,confidence:0,ms:5000},
    experienced:{normal:1600,hard:5000,clubs:6,span:.65,refine:.40,hazard:2.5,tree:.32,look:12,confidence:25,ms:8500},
    expert:{normal:3000,hard:15000,clubs:Infinity,span:1.25,refine:.52,hazard:3.5,tree:.5,look:24,confidence:100,ms:26000}
  };
  function p21Halton(n,base){let f=1,v=0;while(n>0){f/=base;v+=f*(n%base);n=Math.floor(n/base);}return v;}
  const p21Hazard=o=>o.res==='water'||o.res==='ob';
  const p21Difficulty=(c,d)=>c.lie==='sand'||c.lie==='rough'||(c.lie!=='green'&&d>120)||(c.lie==='green'&&d>12);
  function p21Budget(tier,c,d){return c.lie==='green'?Math.min(p21Difficulty(c,d)?tier.hard:tier.normal,p21Difficulty(c,d)?1500:500):p21Difficulty(c,d)?tier.hard:tier.normal;}
  function p21Clubs(c,tier){
    const d=sim.distPinAt(c.H,c.x,c.z),clubs=[];
    if(c.lie!=='green'){
      for(let ci=0;ci<PT;ci++){
        const carry=ball.fullCarryM(CL[ci])*sim.lieMult(c.lie,CL[ci]);
        if(Number.isFinite(carry)&&carry>0)clubs.push({ci,fit:Math.abs(Math.log(Math.max(1,d)/carry))+(carry<d?.45:0)});
      }
      clubs.sort((a,b)=>a.fit-b.fit);
    }
    const list=clubs.slice(0,tier.clubs).map(x=>x.ci);
    if(c.lie==='green'||c.lie==='fringe'||d<25)list.unshift(PT);
    return list.length?list:[PT];
  }
  function p21Power(c,ci){
    const d=sim.distPinAt(c.H,c.x,c.z);
    if(CL[ci].putter){
      const lf=c.lie==='green'?1:c.lie==='fringe'?1.18:1.35;
      return clamp(sim.puttEff(c.H,c.x,c.z)/Math.max(.01,sim.puttRange(c.H,c.x,c.z))/(lf*lf),.035,1.12);
    }
    const fc=Math.max(.01,ball.fullCarryM(CL[ci])*sim.lieMult(c.lie,CL[ci])),r=Math.min(d,fc*1.04)/fc;
    return clamp(r>1?1+(r-1)/.4:CL[ci].wedge?(-.8+Math.sqrt(.64+.8*r))/.4:r,.035,1.12);
  }
  function p21Trace(c,ci,aim,p,opt){
    const b=sim.launch(c.H,c.x,c.z,ci,aim,p,0,opt||pureOpt(ci),sim.shotRng(c.day,c.hi,c.n));
    let kind=null,tree=false;
    for(let n=1;n<=sim.MAX_STEPS&&!kind;n++){
      const ev=sim.shotStep(c.H,b,c.W,n);
      if(typeof ev==='string'&&/tree|trunk|canopy|branch/i.test(ev))tree=true;
      if(ev&&sim.TERMINAL[ev])kind=ev;
    }
    return {...sim.settle(c.H,kind||'rest',b,{x:c.x,z:c.z}),tree};
  }
  function p21Score(c,out,tier){
    if(out.res==='cup')return 0;
    if(!Number.isFinite(out.x)||!Number.isFinite(out.z))return 50;
    return cost(c.H,out)+(p21Hazard(out)?tier.hazard:nearHazard(c.H,out.x,out.z)?tier.hazard:0)+(out.tree?tier.tree:0)+tombPenalty(c,out);
  }
  function p21Candidate(i,c,tier,clubs,aim0,full,seeds){
    const ci=clubs[i%clubs.length],j=Math.floor(i/clubs.length),p0=p21Power(c,ci);
    if(seeds.length&&i%3!==0){
      const a=seeds[i%seeds.length],n=Math.floor(i/seeds.length)+1,band=n%4;
      const spans=[.09,.035,.012,.003],powers=[.08,.035,.012,.005];
      return {ci:a.ci,aim:full?a.aim+(2*p21Halton(n,2)-1)*spans[band]*tier.span/.65:aim0,p:clamp(a.p+(2*p21Halton(n,3)-1)*powers[band],.035,1.12)};
    }
    const wide=j%5===4;
    const span=CL[ci].putter?Math.min(.7,tier.span*.5):tier.span;
    const aim=full?(j===0?aim0:aim0+(2*p21Halton(j,2)-1)*span):aim0;
    const p=j===0?p0:wide?.035+1.085*p21Halton(j,3):p0*(.50+.85*p21Halton(j,3));
    return {ci,aim,p:clamp(p,.035,1.12)};
  }
  function p21Key(c,o,skill){
    const w=c.W&&typeof c.W==='object'?Object.keys(c.W).sort().map(k=>[k,c.W[k]]).filter(x=>Number.isFinite(x[1])):c.W;
    return JSON.stringify([c.day,c.hi,c.n,c.x,c.z,c.lie,c.H.pin.x,c.H.pin.z,w,innerWidth,innerHeight,o.full,o.ci,o.aim,skill]);
  }
  function p21Noise(seed){
    let state=seed>>>0;
    function u(){state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+.5)/4294967296;}
    return ()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
  }
  function p21ConfidenceRank(row,stats){
    // Mean expected cost plus an explicit hazard/mishap penalty. A robust
    // cup is favored; a fragile nominal cup cannot trump a safer result by itself.
    return stats.sum/stats.count+6*stats.hazards/stats.count-.35*stats.cups/stats.count+(row.routePenalty||0)*.2;
  }
  function p21UpdateUncertainty(session,record,actual){
    const pred=record.pred,start=record.start;
    if(!pred||!start||[pred.x,pred.z,actual.x,actual.z,start.x,start.z].some(v=>!Number.isFinite(v))||p21Hazard(pred)||p21Hazard({res:actual.r}))return false;
    const error=Math.hypot(pred.x-actual.x,pred.z-actual.z),travel=Math.hypot(pred.x-start.x,pred.z-start.z);
    const target=1+clamp(error/Math.max(1,travel*.05),0,1.5);
    session.uncertainty=clamp(.75*session.uncertainty+.25*target,1,2.5);
    session.feedbackCount++;
    return true;
  }
  async function practice21Plan(c,o,session,skill,prog){
    if(!human21On())throw new Error('Human 2.1 not selected');
    const tier=PRACTICE21_TIERS[skill],d=sim.distPinAt(c.H,c.x,c.z);
    const max=p21Budget(tier,c,d),start=performance.now(),deadline=start+tier.ms;
    /* Reserve the back of the clock for the follow-up/confidence stages: on
       long shots the primary search alone can eat the whole budget (15,000
       sims at driver distances), and the safety stages scheduled after it
       never ran — exactly how the hole-2 driver kept going in the water.
       Primary now stops at its sim limit or ~62% of the clock, whichever
       comes first, whenever this tier has analysis stages (null branch). */
    const primaryDeadline=(tier.look>0||tier.confidence>0)?start+tier.ms*.62:deadline;
    let phase=0,primaryLimit=max;
    const key=p21Key(c,o,skill),clubs=o.full?p21Clubs(c,tier):[o.ci],aim0=o.full?Math.atan2(c.H.pin.x-c.x,c.H.pin.z-c.z):o.aim;
    const bk=o.full?bookLookup(c):null;
    const memo=new Map(),leaders=[],stats={tested:0,primary:0,followups:0,confidence:0,cups:0,timedOut:false};
    const cancelled=()=>!human21On()||(o.cancel&&o.cancel());
    let yieldAt=start,best=null,bestSafe=null,refineSeeds=[],aceAt=null;
    function ready(){if(cancelled())throw new Error('Practice search cancelled');if(performance.now()>=(phase?deadline:primaryDeadline)){if(phase)stats.timedOut=true;return false;}return stats.tested<(phase?max:primaryLimit);}
    async function pause(label){if(performance.now()-yieldAt>=24||stats.tested%32===0){prog&&prog('Human 2.1 · '+skill+' · '+label+' '+stats.tested+'/'+max);await sleep(0);yieldAt=performance.now();if(cancelled())throw new Error('Practice search cancelled');}}
    function evaluate(a){
      if(!ready())return false;
      if(!Number.isFinite(a.aim)||!Number.isFinite(a.p)||!clubs.includes(a.ci))return true;
      const p=quant(a.ci,a.p),id=a.ci+','+a.aim.toFixed(5)+','+p.toFixed(8);
      if(memo.has(id))return true;
      const out=p21Trace(c,a.ci,a.aim,p),cost=p21Score(c,out,tier),row={ci:a.ci,aim:a.aim,p,out,cost,routePenalty:0};
      memo.set(id,row);stats.tested++;stats.primary++;if(out.res==='cup'){stats.cups++;if(aceAt===null)aceAt=stats.primary;}
      if(out.res!=='cup'&&!p21Hazard(out)&&!out.tree&&(!bestSafe||row.cost<bestSafe.cost))bestSafe=row;
      const cluster=leaders.findIndex(a=>a.ci===row.ci&&Math.abs(a.aim-row.aim)<.004&&Math.abs(a.p-row.p)<.008);
      if(cluster<0)leaders.push(row);else if(row.cost<leaders[cluster].cost)leaders[cluster]=row;
      leaders.sort((a,b)=>a.cost-b.cost);if(leaders.length>12)leaders.pop();best=leaders[0];
      return true;
    }
    // Reuse only nominal candidate seeds from exactly the same starting context.
    if(session.memory?.key===key){for(const a of session.memory.seeds){if(!evaluate(a))break;await pause('Remembered');}}
    if(bk&&!bk.wet){if(!clubs.includes(bk.ci))clubs.push(bk.ci);const bkS=bookShiftedAim(c,bk);evaluate({ci:bkS.ci,aim:bkS.aim,p:bkS.p});}
    const reserve=Math.min(Math.floor(max*.65),(c.lie==='green'?0:tier.look*3)+tier.confidence*3);
    primaryLimit=Math.max(1,max-reserve);
    for(let i=0;i<primaryLimit*5&&stats.primary<primaryLimit;i++){
      if(!ready())break;
      const refine=stats.primary>=Math.floor(primaryLimit*(1-tier.refine))||(tier.confidence>0&&best&&(stats.cups>0||(!p21Hazard(best.out)&&Number.isFinite(best.out.x)&&Number.isFinite(best.out.z)&&sim.distPinAt(c.H,best.out.x,best.out.z)<3)));
      if(refine&&(!refineSeeds.length||i%32===0))refineSeeds=leaders.slice(0,8);
      const a=p21Candidate(i,c,tier,clubs,aim0,o.full,refine?refineSeeds:[]);
      if(!evaluate(a))break;
      await pause(refine?'Refining':'Searching');
      // Lower tiers may accept an excellent nominal result; higher tiers
      // preserve their reserved analysis budget even when an ace is found.
      if(stats.cups&&tier.confidence===0)break;
      if(aceAt!==null&&tier.confidence>0&&stats.primary-aceAt>=(skill==='expert'?600:250)&&leaders.length>=3)break;
    }
    phase=1;
    if(!best)throw new Error('No simulated practice candidate');
    // Distinct finalists avoid spending every confidence or lookahead trial on
    // numerically near-identical shots.
    const finalists=[];
    const distinct=a=>!finalists.some(b=>a.ci===b.ci&&Math.abs(a.aim-b.aim)<.004&&Math.abs(a.p-b.p)<.008);
    for(const a of leaders){if(finalists.length>=(stats.cups&&bestSafe?2:3))break;if(distinct(a))finalists.push(a);}
    if(stats.cups&&bestSafe&&!finalists.includes(bestSafe))finalists.push(bestSafe);
    for(const a of leaders){if(finalists.length>=3)break;if(distinct(a))finalists.push(a);}
    // Two-shot lookahead: sample bounded second shots from valid first-shot lies.
    for(const row of finalists){
      if(!o.full||c.lie==='green'||!tier.look||row.out.res==='cup'||p21Hazard(row.out)||!Number.isFinite(row.out.x)||!Number.isFinite(row.out.z))continue;
      const c2={...c,x:row.out.x,z:row.out.z,n:c.n+1,lie:sim.lieAt(c.H,row.out.x,row.out.z)};
      if(c2.lie==='water'||c2.lie==='ob')continue;
      const cs=p21Clubs(c2,tier),aa=Math.atan2(c.H.pin.x-c2.x,c.H.pin.z-c2.z);
      let second=Infinity,n=0;
      for(let i=0;i<tier.look;i++){
        if(!ready())break;
        const a=p21Candidate(i,c2,tier,cs,aa,true,[]),out=p21Trace(c2,a.ci,a.aim,quant(a.ci,a.p));
        stats.tested++;stats.followups++;n++;second=Math.min(second,p21Score(c2,out,tier));await pause('Looking ahead');
      }
      if(n===tier.look)row.routePenalty=1+second;
    }
    // All finalists receive the same count and deterministic noise sequence;
    // incomplete confidence sets never outrank nominal candidates.
    const checked=[];
    for(const row of finalists){
      if(!tier.confidence||!ready())break;
      const cs={count:0,cups:0,hazards:0,sum:0};
      const rng=p21Noise(137+c.n*19),profile={...session.profile,scale:session.profile.scale*Math.max(session.uncertainty,c.lie==='green'?1:1.75)};
      for(let i=0;i<tier.confidence;i++){
        if(!ready())break;
        const sample=practiceHumanShot(c,{ci:row.ci,aim:row.aim,power:row.p},profile,session.count,rng);
        const so=swipeOpt(buildSwipe(row.ci,sample.p,sample.sty),row.ci,c.lie);
        const out=so.mishap?{res:'mishap'}:p21Trace(c,row.ci,sample.aim,so.power,so.opt);
        stats.tested++;stats.confidence++;cs.count++;if(out.res==='cup')cs.cups++;if(p21Hazard(out)||so.mishap)cs.hazards++;else if(nearHazard(c.H,out.x,out.z))cs.hazards+=.5;
        cs.sum+=so.mishap?12:p21Score(c,out,tier);
        await pause('Confidence');
      }
      if(cs.count===tier.confidence)checked.push({row,cs,score:p21ConfidenceRank(row,cs)});
    }
    if(checked.length===finalists.length&&checked.length){
      checked.sort((a,b)=>a.score-b.score);best=checked[0].row;stats.selectedConfidence=checked[0].cs;
    }else if(!tier.confidence){best=leaders[0];}
    else if(o.full&&c.lie!=='green'&&finalists.every(a=>a.out.res==='cup'||p21Hazard(a.out)||a.routePenalty>0)){
      // With incomplete confidence, use comparable complete next-shot estimates.
      best=finalists.slice().sort((a,b)=>(a.cost+.25*a.routePenalty)-(b.cost+.25*b.routePenalty))[0];
    }
    if(cancelled())throw new Error('Practice search cancelled');
    session.memory={key,seeds:leaders.slice(0,8).map(({ci,aim,p})=>({ci,aim,p}))};
    const bkE=o.full?bookSave(c,best,stats.tested):null;
    return {...best,stats,book:bkE?{hit:!!bk,plays:bkE.plays,tested:bkE.tested,shifted:!!(bk&&bk.off)}:null};
  }
  let practiceSession=null;
  function practiceProfile(c,skill) {
    const round=T.round&&T.round();
    if(!practiceSession||practiceSession.day!==c.day||practiceSession.round!==round||practiceSession.skill!==skill||practiceSession.version!==S.humanStyle)
      practiceSession={day:c.day,round,skill,version:S.humanStyle,profile:practiceHumanProfile(skill),count:0,uncertainty:1,feedbackCount:0,memory:null};
    return practiceSession;
  }
  const easeMotion=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  // The practice aim moves over real frames, rather than jumping to the target.
  const nextMotionFrame=()=>new Promise(resolve=>{
    let timer,frame;const done=()=>{clearTimeout(timer);cancelAnimationFrame(frame);resolve(performance.now());};
    frame=requestAnimationFrame(done);timer=setTimeout(done,80);
  });
  async function practiceAimTo(target,valid) {
    if(!valid()||ST.mode!=='address')throw new Error('Practice aim cancelled');
    const start=ST.aim,delta=Math.atan2(Math.sin(target-start),Math.cos(target-start));
    const duration=450,t0=performance.now();
    for(;;){
      const now=await nextMotionFrame();
      if(!valid()||ST.mode!=='address')throw new Error('Practice aim cancelled');
      const f=clamp((now-t0)/duration,0,1);
      ST.aim=start+delta*easeMotion(f);ST.previewDirty=true;
      if(f===1)break;
    }
    return ST.aim;
  }
  // Real-time practice gesture using the existing ordinary input path.
  // Do not override the game's clock, trust flags, or scoring rules.
  function practiceSwipePoint(sw,elapsed) {
    const pts=sw.P,t=pts[0].t+Math.max(0,elapsed),end=pts[pts.length-1];
    if(t>=end.t)return {x:end.x,y:end.y,done:true};
    let i=1;while(i<pts.length-1&&pts[i].t<t)i++;
    const a=pts[i-1],b=pts[i],f=clamp((t-a.t)/Math.max(1,b.t-a.t),0,1);
    return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,done:false};
  }
  async function practiceSwipe(sw,valid) {
    if(!valid()||ST.mode!=='address')throw new Error('Practice swing cancelled');
    const start=sw.P[0],id=7;let point=start,pressed=false,lastFrame=performance.now();
    const t0=lastFrame;
    try {
      ptr('pointerdown',id,start.x,start.y);pressed=true;
      for(;;){
        const now=await nextMotionFrame();
        if(['swing','flight','settle','done'].includes(ST.mode))break;
        if(!valid()||!['address','swipe'].includes(ST.mode)||now-lastFrame>180)throw new Error('Practice swing interrupted');
        lastFrame=now;point=practiceSwipePoint(sw,now-t0);
        ptr('pointermove',id,point.x,point.y);
        if(point.done||['swing','flight','settle','done'].includes(ST.mode))break;
      }
      if(!['swing','flight','settle','done'].includes(ST.mode)&&(!valid()||!['address','swipe'].includes(ST.mode)))throw new Error('Practice swing cancelled');
      ptr('pointerup',id,point.x,point.y);pressed=false;
      if(!['swing','flight','settle','done'].includes(ST.mode))throw new Error('Practice swing was not accepted; use manual swing');
    } finally {
      if(pressed)ptr('pointercancel',id,point.x,point.y);
    }
  }

  /* ---------- take a shot ---------- */
  let busy = false,shotEpoch=0;
  const skipTut = async () => { const tut = T.tut && T.tut(); if (tut && tut.step) { const b = $('tSkip'); if (b) b.click(); await sleep(200); } };
  const ready = async () => {
    if (ST.mode === 'intro') { introTap(); await sleep(200); }
    await skipTut();   /* the first-time tutorial turns swings into practice swings */
    if (ST.mode !== 'address') { status('Wait until you are standing over the ball'); return false; }
    return true;
  };
  async function shoot(mode,fromAuto=false) {
    if(busy)return;
    const epoch=++shotEpoch;busy = true; paint();
    try {
      if (!(await ready())) return;
      const c=ctx(),hum=humanOn(),h2=human2On(),h21=human21On(),hd=hum&&!h2?drawHuman(warmE()):null;
      const initialRound=T.round&&T.round(),vw=innerWidth,vh=innerHeight,logCount=ST.log?ST.log.length:0;
      const valid=()=>epoch===shotEpoch&&!document.hidden&&host.style.display!=='none'&&T.hole()===c.H&&(!T.round||T.round()===initialRound)&&ST.ball.x===c.x&&ST.ball.z===c.z&&(ST.log?ST.log.length:0)===logCount&&innerWidth===vw&&innerHeight===vh&&(!h2||human2On());
      if(!valid())throw new Error('Shot cancelled');
      const styFn = hd ? (ci => (CL[ci].putter ? hd.putt : hd.full)) : null;
      let best,session=h2?practiceProfile(c,S.humanSkill):null;
      if(h21&&(mode==='auto'||S.autopow)){
        best=await practice21Plan(c,{full:mode==='auto',ci:ST.club,aim:ST.aim,cancel:()=>!valid()||ST.mode!=='address'},session,S.humanSkill,status);
      }else if (mode === 'auto') best = await plan(c, { full: true, sty: styFn, deep: S.deep, cancel:()=>!valid()||ST.mode!=='address' }, status);
      else if (S.autopow) best = await plan(c, { full: false, ci: ST.club, aim: ST.aim, sty: styFn, cancel:()=>!valid()||ST.mode!=='address' }, status);
      else { const p = quant(ST.club, S.pow / 100); best = { ci: ST.club, aim: ST.aim, p }; }
      if(h2&&S.aceLuck&&mode==='auto'&&best.out&&best.out.res!=='cup'&&sim.distPinAt(c.H,best.out.x,best.out.z)>1.5){
        status(humanLabel()+' · Ace luck hunting for an ace line…');
        try {
          const hunt=await plan(c,{full:true,deep:true,cancel:()=>!valid()||ST.mode!=='address'},status);
          if(hunt&&hunt.out&&(hunt.out.res==='cup'||sim.distPinAt(c.H,hunt.out.x,hunt.out.z)<=1.5||hunt.cost<best.cost)) best={...best,ci:hunt.ci,aim:hunt.aim,p:hunt.p,out:hunt.out};
        } catch(e) { if(/cancel/i.test((e&&e.message)||'')) throw e; }
      }
      if(h2&&!h21&&mode==='auto'){ status(humanLabel()+' · Checking your dispersion…'); best=await dispPlan(c,best,session,()=>!valid()||ST.mode!=='address'); }
      if(!valid()||ST.mode!=='address')throw new Error('Shot cancelled: state changed');
      if(mode==='auto'){if(!setClub(best.ci))throw new Error("couldn't switch club");if(!h2)aimTo(best.aim);}
      if (ST.club !== best.ci) throw new Error('club changed');
      let p = best.p, sty = styFn ? styFn(best.ci) : pureStyle(best.ci), luckNote = '';
      if (hd) { ST.aim += hd.err.aim; ST.previewDirty = true; p = quant(best.ci, p * hd.err.p); sty = withErr(sty, hd.err, CL[best.ci].putter); }
      if(h2){
        let sample=practiceHumanShot(c,{ci:best.ci,aim:best.aim,power:best.p},session.profile,session.count);
        if(S.aceLuck&&best.out&&(best.out.res==='cup'||sim.distPinAt(c.H,best.out.x,best.out.z)<=1.5)){
          let bestScore=Infinity,bestSample=sample,luckCup=false;
          for(let li=0;li<24;li++){
            const cand=li?practiceHumanShot(c,{ci:best.ci,aim:best.aim,power:best.p},session.profile,session.count):sample;
            const so2=swipeOpt(buildSwipe(best.ci,cand.p,cand.sty),best.ci,c.lie);
            const o2=so2.mishap?null:simShot(c,best.ci,cand.aim,so2.power,so2.opt);
            const sc=o2?cost(c.H,o2)+(o2.res==='cup'?-10:0)+tombPenalty(c,o2):99;
            if(sc<bestScore){bestScore=sc;bestSample=cand;luckCup=!!(o2&&o2.res==='cup');}
            if(luckCup)break;
          }
          sample=bestSample;luckNote=' · Ace luck: luckiest of 24 draws'+(luckCup?' — it holes out in the sim':'');
        }
        p=sample.p;sty=sample.sty;
        status(humanLabel()+' · Setting aim…');
        await practiceAimTo(sample.aim,()=>valid()&&ST.club===best.ci);
      }
      const sw = buildSwipe(best.ci, p, sty), so = swipeOpt(sw, best.ci, c.lie);
      const pred = so.mishap ? null : simShot(c, best.ci, ST.aim, so.power, so.opt);
      const pinA = Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z), da = (ST.aim - pinA) * 57.3;
      const line = (CL[best.ci].putter ? 'PUT' : CL[best.ci].s) + ' · ' + (so.power * 100).toFixed(1) + '% · aim ' + Math.abs(da).toFixed(1) + '° ' + (da < 0 ? 'R' : 'L');
      const report=best.stats?' · '+best.stats.tested+' sims / '+best.stats.followups+' follow-ups / '+best.stats.confidence+' confidence'+(best.stats.timedOut?' (time limit)':'')+(best.stats.selectedConfidence?' · modeled cups '+best.stats.selectedConfidence.cups+'/'+best.stats.selectedConfidence.count:''):'';
      const bookNote=best.book?(best.book.hit?' · Book: known shot, visit '+best.book.plays+' ('+best.book.tested+' sims banked)'+(best.book.shifted?', aim corrected from real results':''):' · Book: saved for next time'):'';
      const dispNote=best.disp&&Math.abs(best.disp.shift)>=0.002?' · Dispersion: aim shifted '+(Math.abs(best.disp.shift)*57.3).toFixed(1)+'° for your spread':'';
      status(line + (pred ? ' → ' + fmt(c.H, pred) : '')+report+bookNote+dispNote+luckNote);
      const record={n:c.n,pred,hole:c.hi,round:initialRound,H:c.H,start:{x:c.x,z:c.z},session:h21?session:null,report,bkKey:best.book?bookKey(c):null};
      if(!h21)last=record;
      const expectedAim=ST.aim;
      await sleep(mode === 'auto' ? 350 : 60);
      await skipTut();
      if(!valid()||ST.mode!=='address'||ST.club!==best.ci||ST.aim!==expectedAim)throw new Error('Shot cancelled: state changed');
      if(h2){status(humanLabel()+' · Swinging…'+report);let practiced=true;
        try { await practiceSwipe(sw,()=>valid()&&ST.club===best.ci); }
        catch(pe) { if(!valid()||/cancel/i.test((pe&&pe.message)||'')) throw pe; practiced=false; }
        if(!practiced){ status(humanLabel()+' · Practice swing not accepted — clean swing instead'); doSwipe(sw); }
        session.count++;if(h21)last=record;}
      else {doSwipe(sw);if(hum)store.set('hum_n',warmN()+1);}
    } catch (e) { status('⚠ ' + (e && e.message ? e.message : e)); }
    finally { busy = false; paint(); }
  }
  let last = null;

  /* ---------- trainer: live tempo + power coach ---------- */
  const tr = { sw: null, last: null, target: null, tKey: '', calc: false, t: 0 };
  const gl = $('gl');
  gl.addEventListener('pointerdown', e => {
    if(e.isTrusted&&busy&&human2Selected())shotEpoch++;
    if (!S.train || e.pointerId === 7 || e.pointerId === 8 || e.pointerId === 9 || ST.mode !== 'address') return;
    const t = performance.now();
    tr.sw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, maxY: e.clientY, prevT: t, tb0: t, tTop: t, phase: 'pending', putt: ST.club === PT };
  }, true);
  addEventListener('pointermove', e => {
    const s = tr.sw; if (!s || e.pointerId !== s.id) return;
    const t = performance.now(), x = e.clientX, y = e.clientY;
    if (s.phase === 'pending') {
      const dx = x - s.x0, dy = y - s.y0;
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) { tr.sw = null; return; }
      if (dy > 10) { s.phase = 'back'; s.tb0 = s.prevT; }
    } else if (s.phase === 'back') {
      if (y >= s.maxY) { s.maxY = y; s.tTop = t; }
      if (y < s.maxY - 14) s.phase = 'down';
    } else if (y <= s.y0) {
      const tb = (s.tTop - s.tb0) / 1000, td = Math.max(0.001, (t - s.tTop) / 1000);
      tr.last = { ratio: tb / td, tb, td, putt: s.putt, power: (s.maxY - s.y0) / backLen(s.putt) }; tr.sw = null; return;
    }
    s.prevT = t;
  }, true);
  addEventListener('pointerup', e => { if (tr.sw && e.pointerId === tr.sw.id) tr.sw = null; }, true);
  /* caddie: best club/aim/power for this spot (tr.rec), and the power your current setup needs (tr.target) */
  const posKey = () => { const H = T.hole(); return [H.day, H.no, ST.ball.x.toFixed(2), ST.ball.z.toFixed(2), ST.log ? ST.log.length : 0].join(); };
  const setKey = () => [ST.club, ST.aim.toFixed(3), posKey()].join();
  async function trainerTarget() {
    if (!S.train || tr.calc || busy || ST.mode !== 'address') return;
    const pk = posKey(), k = setKey();
    if (k === tr.tKey && pk === tr.rKey) return;
    if (tr.pend !== k) { tr.pend = k; tr.t = performance.now(); if (k !== tr.tKey) tr.target = null; return; }
    if (performance.now() - tr.t < 350) return;
    tr.calc = true;
    try {
      const c = ctx();
      if (pk !== tr.rKey) {
        tr.rec = null;
        const b = await plan(c, { full: true }, m => { tr.prog = m; });
        if (posKey() === pk) { tr.rec = { ci: b.ci, aim: b.aim, p: b.p, out: fmt(c.H, b.out), pinA: Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z) }; tr.rKey = pk; }
      }
      if (ST.mode === 'address' && setKey() === k) { const b = await plan(c, { full: false, ci: ST.club, aim: ST.aim }, null); if (setKey() === k) { tr.target = { p: b.p, out: fmt(c.H, b.out) }; tr.tKey = k; } }
    } catch (e) {} finally { tr.calc = false; tr.prog = ''; }
  }
  const recText = r => { const da = (r.aim - r.pinA) * 57.3; return (CL[r.ci].putter ? 'Putter' : CL[r.ci].s) + ' · aim ' + (Math.abs(da) < 0.05 ? 'at the flag' : Math.abs(da).toFixed(1) + '° ' + (da < 0 ? 'right' : 'left') + ' of the flag') + ' · power ' + (r.p * 100).toFixed(1) + '% → ' + r.out; };
  function setupForMe() {
    const r = tr.rec;
    if (!r || tr.rKey !== posKey()) { status('Caddie is still working out this shot'); return; }
    if (ST.mode !== 'address') { status('Wait until you are standing over the ball'); return; }
    if (!setClub(r.ci)) { status("Couldn't switch club"); return; }
    aimTo(r.aim); status('Set up: ' + recText(r) + '. Now swipe.');
  }

  /* ---------- UI (shadow DOM so the game's CSS can't touch it) ---------- */
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483000;top:0;left:0;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' +
    '*{box-sizing:border-box;font-family:-apple-system,system-ui,sans-serif}' +
    '.card{width:min(248px,calc(100vw - 16px));max-height:calc(100vh - 20px);overflow:auto;overscroll-behavior:contain;background:rgba(18,24,20,.38);color:#f2f5ef;border-radius:14px;padding:9px;box-shadow:0 6px 24px rgba(0,0,0,.25);font-size:12.5px;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}' +
    '.hd{display:flex;align-items:center;gap:6px;margin-bottom:8px;touch-action:none;cursor:move}.hd b{flex:1;font-size:14px}' +
    'button{font:inherit;color:inherit;background:rgba(45,58,49,.55);border:0;border-radius:9px;padding:6px 9px;min-height:32px}' +
    'button:active{filter:brightness(1.3)}.big{width:100%;background:rgba(255,204,0,.88);color:#1b1b1b;font-weight:700;font-size:14px;min-height:40px;margin-top:6px}.big[disabled]{opacity:.5}' +
    '.tabs{display:flex;gap:4px;margin-bottom:8px}.tabs button{flex:1;padding:6px 0}.tabs button.on{background:rgba(255,204,0,.88);color:#1b1b1b;font-weight:700}' +
    '.pane{display:none}.pane.on{display:block}.row{display:flex;align-items:center;gap:8px;margin:6px 0}.row input[type=range]{flex:1}' +
    'input[type=checkbox]{width:20px;height:20px;accent-color:#ffcc00}input[type=number]{width:64px;font:inherit;padding:4px;border-radius:6px;border:0}' +
    '.small{font-size:11.5px;opacity:.75;line-height:1.35}.hum{border-top:1px solid rgba(255,255,255,.12);margin-top:8px;padding-top:4px}' +
    '[data-v=humanStyleRow][hidden],[data-v=humanSkillRow][hidden],[data-v=classicWarm][hidden],[data-v=human2Note][hidden]{display:none!important}.row select{max-width:130px;font:inherit;padding:4px;border-radius:5px}.tag{font-size:10.5px;padding:2px 6px;border-radius:6px;background:rgba(59,70,62,.55)}.tag.ok{background:rgba(47,107,58,.55)}.tag.off{background:rgba(107,58,47,.55)}' +
    '.rec{margin:6px 0;padding:7px 8px;border-radius:9px;background:rgba(36,48,42,.45);font-size:12.5px;line-height:1.35;min-height:34px}' +
    '.st{margin-top:8px;font-size:12px;line-height:1.35;min-height:32px;color:#d9e8d2}' +
    '.pill{display:none;background:rgba(18,24,20,.38);color:#ffcc00;font-weight:700;border-radius:20px;padding:8px 14px;box-shadow:0 4px 14px rgba(0,0,0,.25)}' +
    '.qp{position:fixed;left:10px;bottom:calc(env(safe-area-inset-bottom) + 175px);z-index:2147483001;background:rgba(255,204,0,.85);color:#1b1b1b;font-weight:700;font-size:15px;border:0;border-radius:24px;padding:13px 18px;min-height:48px;box-shadow:0 4px 14px rgba(0,0,0,.35)}.qp[disabled]{opacity:.5}.qp:active{filter:brightness(1.15)}' +
    '.mini .card{display:none}.mini .pill{display:block}' +
    '.coach{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 150px);width:min(330px,92vw);background:rgba(0,0,0,.35);color:#fff;border-radius:12px;padding:8px 10px;font-size:13px;pointer-events:none;display:none}' +
    '.coach.on{display:block}.bar{position:relative;height:10px;background:rgba(255,255,255,.18);border-radius:5px;margin:6px 0}.bar i{position:absolute;left:0;top:0;bottom:0;background:#ffcc00;border-radius:5px}.bar u{position:absolute;top:-4px;bottom:-4px;width:3px;background:#4ee07a;border-radius:2px}' +
    '.good{color:#4ee07a}.bad{color:#ff8a6b}' +
    '</style>' +
    '<div class=wrap><div class=card>' +
    '<div class=hd data-drag><b>⛳ Swingle Bot 2.3 Null · '+VER+'</b><button data-a=min>–</button><button data-a=close>✕</button></div>' +
    '<div class=tabs><button data-t=auto>Auto</button><button data-t=assist>Assist</button><button data-t=train>Caddie</button></div>' +
    '<div class=pane data-p=auto><div class=small>Picks the club, aim and power, then swings.</div><button class=big data-a=play>Play shot</button><label class=row><input type=checkbox data-k=deep> Precision shot (slower, finer search)</label><label class=row><input type=checkbox data-k=autoplay> Auto-play the whole round</label></div>' +
    '<div class=pane data-p=assist><div class=small>You aim and pick the club with the game controls. The bot does the swing.</div><label class=row><input type=checkbox data-k=autopow> Auto power</label><div class=row><input type=range min=3 max=112 step=0.1 data-k=pow><span data-v=pow></span></div><button class=big data-a=swing>Swing</button></div>' +
    '<div class=pane data-p=train><label class=row><input type=checkbox data-k=train> Caddie overlay</label><div class=rec data-v=rec></div><button class=big data-a=setup>Set club + aim for me</button><div class=small>Pull down until the yellow bar hits the green mark, then swipe straight up. Slow down, fast up: 3.2 : 1 (putts 2 : 1).</div></div>' +
    '<div class=hum><label class=row><input type=checkbox data-k=human> Human mode <span class=tag data-v=humtag></span></label><label class=row data-v=humanStyleRow>Mode <select data-k=humanStyle><option value=classic>Classic</option><option value=human2>Human 2.0</option><option value=human21>Human 2.1</option></select></label><label class=row data-v=humanSkillRow hidden>Skill <select data-k=humanSkill><option value=beginner>Beginner</option><option value=casual>Casual</option><option value=experienced>Experienced</option><option value=expert>Expert</option></select></label><div class="row small" data-v=classicWarm>Warm-up <input type=number min=0 max=5000 step=10 data-k=warm> <span data-v=warmn></span> <button data-a=reset>Reset</button></div><div class=small data-v=human2Note hidden>Daily and past courses. Pick a skill level, then tap Play shot or Swing — or tick Auto-play to play the whole round.</div><label class=row data-v=aceLuckRow hidden><input type=checkbox data-k=aceLuck> Ace luck — on ace-able shots, keep the luckiest human draw (2.0/2.1)</label></div>' +
    '<div class=st data-v=status>Ready</div></div>' +
    '<button class=pill data-a=max>⛳ Bot '+VER+'</button></div>' +
    '<div class=coach data-v=coach></div>' +
    '<button class=qp data-a=qp>▶ Play shot</button>';
  document.body.appendChild(host);
  const q = s => root.querySelector(s), qa = s => [...root.querySelectorAll(s)];
  const wrap = q('.wrap'), coach = q('[data-v=coach]');
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'keydown', 'keyup', 'click', 'wheel']) host.addEventListener(t, e => e.stopPropagation());
  const place = () => { const r = host.getBoundingClientRect(); const x = S.x == null ? 8 : S.x, y = S.y == null ? 118 : S.y; host.style.left = clamp(x, 4, Math.max(4, innerWidth - Math.max(60, r.width) - 4)) + 'px';host.style.top=clamp(y,4,Math.max(4,innerHeight-Math.max(60,r.height)-4))+'px'; };
  function status(t) { q('[data-v=status]').textContent = t; }
  function paint() {
    wrap.classList.toggle('mini', !!S.min);
    qa('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === S.tab));
    qa('[data-p]').forEach(p => p.classList.toggle('on', p.dataset.p === S.tab));
    qa('[data-k]').forEach(i => { const k = i.dataset.k; if (i.type === 'checkbox') i.checked = !!S[k]; else if (root.activeElement !== i) i.value = S[k]; });
    q('[data-v=pow]').textContent = (+S.pow).toFixed(1) + '%';
    q('[data-k=pow]').disabled = !!S.autopow;
    qa('.big').forEach(b => { b.disabled = busy; });
    q('[data-a=qp]').disabled = busy;
    const tag = q('[data-v=humtag]'), h2=['human2','human21'].includes(S.humanStyle);
    q('[data-v=humanStyleRow]').hidden=!S.human;q('[data-v=humanSkillRow]').hidden=!S.human||!h2;
    q('[data-v=classicWarm]').hidden=!S.human||h2;q('[data-v=human2Note]').hidden=!S.human||!h2;q('[data-v=aceLuckRow]').hidden=!S.human||!h2;
    q('[data-v=human2Note]').textContent=S.humanStyle==='human21'?'Human 2.1: '+({beginner:'basic shot search',casual:'wider club and hazard checks',experienced:'lookahead and confidence checks',expert:'ace-focused refinement and confidence checks'}[S.humanSkill]||'practice search')+'. Daily and past courses; tap Play shot or Swing, or Auto-play the round.':'Daily and past courses. Pick a skill level, then tap Play shot or Swing — or tick Auto-play to play the whole round.';
    q('[data-k=autoplay]').disabled=false;
    tag.textContent = !S.human ? 'daily + past courses' : 'on';
    tag.className = 'tag' + (S.human ? ' ok' : '');
    const N = +S.warm || 0, n = warmN();
    q('[data-v=warmn]').textContent = n >= N ? 'done (' + n + ')' : n + '/' + N;
    const fresh = tr.rec && tr.rKey === posKey();
    q('[data-v=rec]').textContent = !S.train ? 'Turn the overlay on and stand over the ball.' : fresh ? recText(tr.rec) : ST.mode === 'address' ? 'Reading the shot… ' + (tr.prog || '') : 'Waiting for your next shot';
    q('[data-a=setup]').disabled = !S.train || !fresh || ST.mode !== 'address';
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) { shotEpoch++; S.tab = b.dataset.t; save(); paint(); return; }
    const a = b.dataset.a;
    if (a === 'play' || a === 'qp') shoot('auto');
    else if (a === 'swing') shoot('assist');
    else if (a === 'setup') setupForMe();
    else if (a === 'min') { S.min = true; save(); paint(); }
    else if (a === 'max') { S.min = false; save(); paint(); place(); }
    else if (a === 'close') { shotEpoch++; S.autoplay = false; S.train = false; host.style.display = 'none'; }
    else if (a === 'reset') { store.set('hum_n', 0); paint(); }
  });
  root.addEventListener('input', e => {
    const i = e.target, k = i.dataset && i.dataset.k; if (!k) return;
    shotEpoch++;
    if(k==='humanStyle'){if(!['classic','human2','human21'].includes(i.value))return;S[k]=i.value;}
    else if(k==='humanSkill'){if(!Object.prototype.hasOwnProperty.call(PRACTICE_HUMAN_SKILLS,i.value))return;S[k]=i.value;}
    else S[k] = i.type === 'checkbox' ? i.checked : +i.value;
    if (k === 'autoplay' && S.autoplay) S.tab = 'auto';
    save(); paint();
  });
  /* drag the panel by its header */
  { let d = null; const h = q('[data-drag]');
    h.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x: e.clientX, y: e.clientY, l: host.offsetLeft, t: host.offsetTop }; try { h.setPointerCapture(e.pointerId); } catch (er) {} });
    h.addEventListener('pointermove', e => { if (!d) return; S.x = d.l + e.clientX - d.x; S.y = d.t + e.clientY - d.y; place(); });
    h.addEventListener('pointerup', () => { if (d) { d = null; save(); } }); }
  addEventListener('resize', place);

  /* ---------- loops: auto-play, trainer HUD, status ---------- */
  let apSince = 0;
  setInterval(() => {
    paint();
    if (S.train) trainerTarget();
    if (last && (!last.session||(T.hole()===last.H&&(!T.round||T.round()===last.round))) && ST.log && ST.log[last.n] && ST.log[last.n].r && !last.done) {
      last.done = true; const L = ST.log[last.n], H = T.hole();
      if(last.session&&last.session===practiceSession)p21UpdateUncertainty(last.session,last,L);
      let bookWet='';
      if(last.bkKey){ const b=store.get('book',{}), e=b[last.bkKey]; if(e&&(L.r==='water'||L.r==='ob')){ e.wet=(e.wet||0)+1; e.cost=(e.cost||0)+3; if(e.wet>=2){ delete b[last.bkKey]; bookWet=' · Book: forgot that shot (wet twice in real play) — line marked wet here'; const px=Number.isFinite(e.ox)?e.ox:(last.pred?last.pred.x:NaN), pz=Number.isFinite(e.oz)?e.oz:(last.pred?last.pred.z:NaN); if(Number.isFinite(px)&&Number.isFinite(pz)){ const tb=store.get('tombs',{}); const list=tb[last.bkKey]||[]; const ex=list.find(p=>Math.hypot(p.x-px,p.z-pz)<12); if(ex)ex.n=(ex.n||1)+1; else list.push({x:px,z:pz,n:2}); tb[last.bkKey]=list.slice(-4); store.set('tombs',tb); } } else bookWet=' · Book: marked that shot wet'; store.set('book',b); } else if(e&&last.pred&&Number.isFinite(L.x)&&Number.isFinite(last.pred.x)){ const off=[L.x-last.pred.x,L.z-last.pred.z]; if(Math.hypot(off[0],off[1])<=40){ e.off=e.off?[e.off[0]*.5+off[0]*.5,e.off[1]*.5+off[1]*.5]:off; store.set('book',b); } } }
      status(q('[data-v=status]').textContent.split(' | ')[0] + ' | got: ' + fmt(H, { res: L.r, x: L.x, z: L.z, pen: 0 }) + bookWet);
    }
    if (!S.autoplay || busy || host.style.display === 'none') { apSince = 0; return; }
    if (T.tut && T.tut().step) { const b = $('tSkip'); if (b) b.click(); return; }
    if (ST.mode === 'intro') { introTap(); return; }
    if (ST.mode === 'address') { if (!apSince) apSince = performance.now(); else if (performance.now() - apSince > 700) { apSince = 0; shoot('auto',true); } return; }
    apSince = 0;
    const nb = $('nextBtn'); if (ST.mode === 'done' && nb && nb.offsetParent) nb.click();
  }, 250);
  const coachLoop = () => {
    requestAnimationFrame(coachLoop);
    const on = S.train && host.style.display !== 'none' && (ST.mode === 'address' || ST.mode === 'swipe' || ST.mode === 'swing' || ST.mode === 'flight' || ST.mode === 'settle');
    coach.classList.toggle('on', on); if (!on) return;
    const s = tr.sw, putt = ST.club === PT, ideal = putt ? 2 : 3.2, L = backLen(putt), tg = tr.target;
    const pw = s && s.phase !== 'pending' ? (s.maxY - s.y0) / L : tr.last ? tr.last.power : 0;
    let h = '';
    if (!s && ST.mode === 'address') {
      const r = tr.rec && tr.rKey === posKey() ? tr.rec : null;
      if (r) {
        const same = ST.club === r.ci && Math.abs(ST.aim - r.aim) < 0.004;
        h += '<div><b style="color:#ffcc00">Caddie:</b> ' + recText(r) + '</div>' + (same ? '<div class="small good">Club and aim are set. Swipe to the green mark.</div>' : '<div class=small>Your club or aim is different. Tap "Set club + aim for me", or swing your own way to the green mark.</div>');
      } else h += '<div class=small><b style="color:#ffcc00">Caddie:</b> reading the shot… ' + (tr.prog || '') + '</div>';
    }
    h += '<div class=row style="margin:0"><b>Power ' + (pw * 100).toFixed(1) + '%</b><span style="flex:1"></span><span>' + (tg ? 'needs ' + (tg.p * 100).toFixed(1) + '%' : tr.calc ? 'working…' : '') + '</span></div>';
    h += '<div class=bar><i style="width:' + clamp(pw / 1.12 * 100, 0, 100) + '%"></i>' + (tg ? '<u style="left:' + clamp(tg.p / 1.12 * 100, 0, 100) + '%"></u>' : '') + '</div>';
    if (s && s.phase === 'back') h += '<div>Backswing ' + ((performance.now() - s.tb0) / 1000).toFixed(2) + 's → then swipe up in about ' + ((performance.now() - s.tb0) / 1000 / ideal).toFixed(2) + 's</div>';
    else if (s && s.phase === 'down') h += '<div>Swipe up! aim for ' + ((s.tTop - s.tb0) / 1000 / ideal).toFixed(2) + 's</div>';
    else if (tr.last) { const r = tr.last.ratio, id = tr.last.putt ? 2 : 3.2, ok = Math.abs(Math.log(r / id)) <= 0.2; h += '<div>Last tempo <b class=' + (ok ? 'good' : 'bad') + '>' + r.toFixed(1) + ' : 1</b> (aim ' + id + ')' + (ok ? '' : r < id ? ' · swipe up quicker' : ' · pull back slower') + (W0.__lastNum ? ' · ' + W0.__lastNum : '') + '</div>'; }
    else h += '<div class=small>Pull down to start. Target: ' + (tg ? tg.out : '…') + '</div>';
    if (tg && !s) h += '<div class=small>At the green mark: ' + tg.out + '</div>';
    coach.innerHTML = h;
  };
  requestAnimationFrame(coachLoop);

  W0.__swb = { open() { host.style.display = ''; S.min = false; paint(); place(); }, plan, simShot, ctx, swipeOpt, buildSwipe };
  paint(); place();
  status('Ready · ' + (isPast() ? 'past course' : "today's course") + ' · ' + VER);
})();


