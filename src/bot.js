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
  const S = Object.assign({ tab: 'auto', autoplay: false, deep: false, autopow: true, pow: 80, train: false, human: false, humanStyle: 'classic', warm: 200, x: null, y: null, min: false }, store.get('cfg', {}));
  S.autoplay = false;
  /* Stable-branch build number — shown in the panel header, the shrunk
     pill and the Ready line. The stable line carries only the basics:
     clean Auto, Human Classic, Precision, the Shot Book and the Caddie.
     Human 2.0/2.1 and Ace luck live on the muse line (see CHANGELOG.md).
     s1: first stable build, cut from b22. */
  const VER = 's1';
  S.humanStyle='classic';   /* stable: Classic is the only human mode */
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
      const c=ctx(),hum=humanOn(),hd=hum?drawHuman(warmE()):null;
      const initialRound=T.round&&T.round(),vw=innerWidth,vh=innerHeight,logCount=ST.log?ST.log.length:0;
      const valid=()=>epoch===shotEpoch&&!document.hidden&&host.style.display!=='none'&&T.hole()===c.H&&(!T.round||T.round()===initialRound)&&ST.ball.x===c.x&&ST.ball.z===c.z&&(ST.log?ST.log.length:0)===logCount&&innerWidth===vw&&innerHeight===vh;
      if(!valid())throw new Error('Shot cancelled');
      const styFn = hd ? (ci => (CL[ci].putter ? hd.putt : hd.full)) : null;
      let best;
      if (mode === 'auto') best = await plan(c, { full: true, sty: styFn, deep: S.deep, cancel:()=>!valid()||ST.mode!=='address' }, status);
      else if (S.autopow) best = await plan(c, { full: false, ci: ST.club, aim: ST.aim, sty: styFn, cancel:()=>!valid()||ST.mode!=='address' }, status);
      else { const p = quant(ST.club, S.pow / 100); best = { ci: ST.club, aim: ST.aim, p }; }
      if(!valid()||ST.mode!=='address')throw new Error('Shot cancelled: state changed');
      if(mode==='auto'){if(!setClub(best.ci))throw new Error("couldn't switch club");aimTo(best.aim);}
      if (ST.club !== best.ci) throw new Error('club changed');
      let p = best.p, sty = styFn ? styFn(best.ci) : pureStyle(best.ci);
      if (hd) { ST.aim += hd.err.aim; ST.previewDirty = true; p = quant(best.ci, p * hd.err.p); sty = withErr(sty, hd.err, CL[best.ci].putter); }
      const sw = buildSwipe(best.ci, p, sty), so = swipeOpt(sw, best.ci, c.lie);
      const pred = so.mishap ? null : simShot(c, best.ci, ST.aim, so.power, so.opt);
      const pinA = Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z), da = (ST.aim - pinA) * 57.3;
      const line = (CL[best.ci].putter ? 'PUT' : CL[best.ci].s) + ' · ' + (so.power * 100).toFixed(1) + '% · aim ' + Math.abs(da).toFixed(1) + '° ' + (da < 0 ? 'R' : 'L');
      const bookNote=best.book?(best.book.hit?' · Book: known shot, visit '+best.book.plays+' ('+best.book.tested+' sims banked)'+(best.book.shifted?', aim corrected from real results':''):' · Book: saved for next time'):'';
      status(line + (pred ? ' → ' + fmt(c.H, pred) : '')+bookNote);
      last={n:c.n,pred,hole:c.hi,round:initialRound,H:c.H,start:{x:c.x,z:c.z},bkKey:best.book?bookKey(c):null};
      const expectedAim=ST.aim;
      await sleep(mode === 'auto' ? 350 : 60);
      await skipTut();
      if(!valid()||ST.mode!=='address'||ST.club!==best.ci||ST.aim!==expectedAim)throw new Error('Shot cancelled: state changed');
      doSwipe(sw);if(hum)store.set('hum_n',warmN()+1);
    } catch (e) { status('⚠ ' + (e && e.message ? e.message : e)); }
    finally { busy = false; paint(); }
  }
  let last = null;

  /* ---------- trainer: live tempo + power coach ---------- */
  const tr = { sw: null, last: null, target: null, tKey: '', calc: false, t: 0 };
  const gl = $('gl');
  gl.addEventListener('pointerdown', e => {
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
    '[data-v=classicWarm][hidden]{display:none!important}.row select{max-width:130px;font:inherit;padding:4px;border-radius:5px}.tag{font-size:10.5px;padding:2px 6px;border-radius:6px;background:rgba(59,70,62,.55)}.tag.ok{background:rgba(47,107,58,.55)}.tag.off{background:rgba(107,58,47,.55)}' +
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
    '<div class=hd data-drag><b>⛳ Swingle Bot Stable · '+VER+'</b><button data-a=min>–</button><button data-a=close>✕</button></div>' +
    '<div class=tabs><button data-t=auto>Auto</button><button data-t=assist>Assist</button><button data-t=train>Caddie</button></div>' +
    '<div class=pane data-p=auto><div class=small>Picks the club, aim and power, then swings.</div><button class=big data-a=play>Play shot</button><label class=row><input type=checkbox data-k=deep> Precision shot (slower, finer search)</label><label class=row><input type=checkbox data-k=autoplay> Auto-play the whole round</label></div>' +
    '<div class=pane data-p=assist><div class=small>You aim and pick the club with the game controls. The bot does the swing.</div><label class=row><input type=checkbox data-k=autopow> Auto power</label><div class=row><input type=range min=3 max=112 step=0.1 data-k=pow><span data-v=pow></span></div><button class=big data-a=swing>Swing</button></div>' +
    '<div class=pane data-p=train><label class=row><input type=checkbox data-k=train> Caddie overlay</label><div class=rec data-v=rec></div><button class=big data-a=setup>Set club + aim for me</button><div class=small>Pull down until the yellow bar hits the green mark, then swipe straight up. Slow down, fast up: 3.2 : 1 (putts 2 : 1).</div></div>' +
    '<div class=hum><label class=row><input type=checkbox data-k=human> Human mode (Classic) <span class=tag data-v=humtag></span></label><div class="row small" data-v=classicWarm>Warm-up <input type=number min=0 max=5000 step=10 data-k=warm> <span data-v=warmn></span> <button data-a=reset>Reset</button></div><div class=small>Classic human swing: a timed swipe with warm-up errors that fade as you play. Daily and past courses.</div></div>' +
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
    const tag = q('[data-v=humtag]');
    q('[data-v=classicWarm]').hidden=!S.human;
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
    S[k] = i.type === 'checkbox' ? i.checked : +i.value;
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
    if (last && T.hole()===last.H && (!T.round||T.round()===last.round) && ST.log && ST.log[last.n] && ST.log[last.n].r && !last.done) {
      last.done = true; const L = ST.log[last.n], H = T.hole();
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


