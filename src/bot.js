/* Swingle Bot: full auto, assist (auto-swing) and tempo trainer for playswingle.com.
   Uses the game's own physics (sim.js) to predict every shot before it is hit. */
(async () => {
  const W0 = window;
  if (W0.__swb) { W0.__swb.open(); return; }
  const T = W0.__tg;
  if (!T || !T.ST || !T.hole) { alert('Swingle Bot: let the game finish loading, then tap the bookmark again.'); return; }

  /* ---------- load the game's physics modules (same URLs = same module instances) ---------- */
  const gs = [...document.scripts].find(s => /\/game\.js/.test(s.src));
  const V = gs ? new URL(gs.src).search : '';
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
    get(k, d) { try { const v = localStorage.getItem('swb_beta21_' + k) ?? localStorage.getItem('swb_beta20_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('swb_beta21_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const S = Object.assign({ tab: 'auto', autoplay: false, autopow: true, pow: 80, train: false, human: false, practiceErrors: false, deep: false, warm: 200, x: null, y: null, min: false }, store.get('cfg', {}));
  S.autoplay = false;
  if (S.tab === 'lab') S.tab = 'auto';
  const save = () => store.set('cfg', S);

  /* ---------- game state helpers ---------- */
  const ctx = () => {
    const H = T.hole(), R = T.round && T.round();
    let hi = R && R.holes ? R.holes.indexOf(H) : 0; if (hi < 0) hi = 0;
    return { H, hi, day: R ? R.day : H.day, W: ball.windVec(H), x: ST.ball.x, z: ST.ball.z, n: ST.log ? ST.log.length : 0, lie: sim.lieAt(H, ST.ball.x, ST.ball.z) };
  };
  /* Course age is informational; use automation only where permitted. */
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
    if (dy <= 11) { P[1].y = y0 + dy; P.push({ x: x0, y: y0 + dy, t: T0 + tb }); }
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
    for (const [type, x, y, t] of pts) { W0.__fakeNow = t; (type === 'pointerdown' ? $('gl') : W0).dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, bubbles: true })); }
    W0.__fakeNow = undefined;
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

  /* ---------- planner: search club / aim / power with the real physics ---------- */
  async function plan(c, o, prog) {
    const H = c.H, pinA = Math.atan2(H.pin.x - c.x, H.pin.z - c.z), dPin = sim.distPinAt(H, c.x, c.z);
    const baseline = o.deep && o.full ? await plan(c, { ...o, deep: false }, prog) : null;
    if (baseline && baseline.cost === 0) return baseline;
    const memo = new Map(); let best = baseline;
    const ev = (ci, aim, p) => {
      p = quant(ci, p);
      const k = ci + ',' + aim.toFixed(6) + ',' + p.toFixed(6);
      let r = memo.get(k); if (r) return r;
      let opt = null, pw = p;
      { const so = swipeOpt(buildSwipe(ci, p, o.sty ? o.sty(ci) : pureStyle(ci)), ci, c.lie); if (so.mishap) return null; opt = so.opt; pw = so.power; }
      const out = simShot(c, ci, aim, pw, opt);
      r = { ci, aim, p, out, cost: cost(H, out) };
      memo.set(k, r); if (!best || r.cost < best.cost) best = r;
      return r;
    };
    const run = async (jobs, label) => {
      let t = performance.now();
      for (let i = 0; i < jobs.length; i++) {
        if (o.cancel && o.cancel()) throw new Error('Shot cancelled');
        if (best && best.cost === 0) break;
        ev(jobs[i][0], jobs[i][1], jobs[i][2]);
        if (performance.now() - t > 35) { prog && prog(label + ' ' + Math.round(100 * i / jobs.length) + '%'); await sleep(0); t = performance.now(); }
      }
    };
    const jobs = [];
    if (o.full) {
      if (c.lie !== 'green') {
        const reach = [], clubs = [];
        for (let i = 0; i < PT; i++) if (ball.fullCarryM(CL[i]) * sim.lieMult(c.lie, CL[i]) * 1.04 >= dPin) reach.push(i);
        if (reach.length) { reach.sort((a, b) => ball.fullCarryM(CL[a]) - ball.fullCarryM(CL[b])); clubs.push(...reach.slice(0, o.deep ? reach.length : 4)); } else clubs.push(...(o.deep ? Array.from({length: PT}, (_, i) => i) : [0, 1, 2, 4]));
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
    await run(jobs, 'Thinking');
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
    return best;
  }

  /* ---------- Human mode; optional misses in practice only ---------- */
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
  let busy = false, shotEpoch = 0;
  const skipTut = async () => { const tut = T.tut && T.tut(); if (tut && tut.step) { const b = $('tSkip'); if (b) b.click(); await sleep(200); } };
  const ready = async () => {
    if (ST.mode === 'intro') { introTap(); await sleep(200); }
    await skipTut();   /* the first-time tutorial turns swings into practice swings */
    if (ST.mode !== 'address') { status('Wait until you are standing over the ball'); return false; }
    return true;
  };
  async function shoot(mode, fromAuto = false) {
    if (busy || S.tab === 'lab') return;
    busy = true; const epoch = ++shotEpoch; paint();
    try {
      if (!(await ready())) return;
      const c = ctx(), hum = humanOn(), hd = hum ? drawHuman(S.practiceErrors && isPast() ? warmE() : 0) : null;
      const key = posKey(), vw = innerWidth, vh = innerHeight, round = T.round && T.round();
      const cancel = () => epoch !== shotEpoch || (fromAuto && !S.autoplay) || ST.mode !== 'address' || T.hole() !== c.H || (T.round && T.round() !== round) || posKey() !== key || ST.ball.x !== c.x || ST.ball.z !== c.z || innerWidth !== vw || innerHeight !== vh;
      const styFn = hd ? (ci => (CL[ci].putter ? hd.putt : hd.full)) : null;
      let best;
      if (mode === 'auto') best = await plan(c, { full: true, sty: styFn, deep: S.deep, cancel }, status);
      else if (S.autopow) best = await plan(c, { full: false, ci: ST.club, aim: ST.aim, sty: styFn, cancel }, status);
      else { const p = quant(ST.club, S.pow / 100); best = { ci: ST.club, aim: ST.aim, p }; }
      if (cancel()) throw new Error('Shot cancelled: state changed');
      if (mode === 'auto') { if (!setClub(best.ci)) throw new Error("couldn't switch club"); aimTo(best.aim); }
      if (ST.club !== best.ci || (mode === 'assist' && ST.aim !== best.aim)) throw new Error('club or aim changed');
      let p = best.p, sty = styFn ? styFn(best.ci) : pureStyle(best.ci);
      if (hd && S.practiceErrors && isPast()) { ST.aim += hd.err.aim; ST.previewDirty = true; p = quant(best.ci, p * hd.err.p); sty = withErr(sty, hd.err, CL[best.ci].putter); }
      const sw = buildSwipe(best.ci, p, sty), so = swipeOpt(sw, best.ci, c.lie);
      if (so.mishap && !(hum && S.practiceErrors && isPast())) throw new Error('Invalid swing; try again');
      const pred = so.mishap ? null : simShot(c, best.ci, ST.aim, so.power, so.opt);
      const pinA = Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z), da = (ST.aim - pinA) * 57.3;
      const line = (CL[best.ci].putter ? 'PUT' : CL[best.ci].s) + ' · ' + (so.power * 100).toFixed(1) + '% · aim ' + Math.abs(da).toFixed(1) + '° ' + (da < 0 ? 'R' : 'L');
      status(line + (pred ? ' → ' + fmt(c.H, pred) : ''));
      last = { n: c.n, pred, hole: c.hi, day: c.day };
      const expectedAim = ST.aim;
      await sleep(mode === 'auto' ? 350 : 60);
      await skipTut();
      if (cancel() || ST.club !== best.ci || ST.aim !== expectedAim) throw new Error('Shot cancelled: state changed');
      doSwipe(sw);
      if (hum && S.practiceErrors && isPast()) store.set('hum_n', warmN() + 1);
    } catch (e) { status('⚠ ' + (e && e.message ? e.message : e)); }
    finally { busy = false; paint(); }
  }
  let last = null;

  /* ---------- trainer: live tempo + power coach ---------- */
  const tr = { sw: null, last: null, target: null, tKey: '', calc: false, t: 0 };
  const gl = $('gl');
  gl.addEventListener('pointerdown', e => {
    if (!S.train || S.tab !== 'train' || e.pointerId === 7 || e.pointerId === 8 || e.pointerId === 9 || ST.mode !== 'address') return;
    const t = performance.now();
    const rec = tr.rec && tr.rKey === posKey() && setupMatches(tr.rec) ? tr.rec : null;
    const target = tr.target && tr.tKey === setKey() ? tr.target : rec;
    tr.sw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, maxY: e.clientY, prevT: t, tb0: t, tTop: t, phase: 'pending', putt: ST.club === PT, goal: target ? target.p : null, L: backLen(ST.club === PT), lastY: e.clientY };
  }, true);
  function finishCoachSwing(s, t, x, y) {
    if (s.phase !== 'down') return;
    const tb = Math.max(0.001, (s.tTop - s.tb0) / 1000), td = Math.max(0.001, (t - s.tTop) / 1000);
    tr.last = { ratio: tb / td, tb, td, putt: s.putt, power: (s.maxY - s.y0) / s.L, goal: s.goal, sideways: x - s.x0, completed: y <= s.y0 + 5 };
    tr.sw = null;
  }
  addEventListener('pointermove', e => {
    const s = tr.sw; if (!s || e.pointerId !== s.id) return;
    const t = performance.now(), x = e.clientX, y = e.clientY;
    if (s.phase === 'pending') {
      const dx = x - s.x0, dy = y - s.y0;
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) { tr.sw = null; return; }
      if (dy > 10) { s.phase = 'back'; s.tb0 = s.prevT; s.maxY = y; s.tTop = t; }
    } else if (s.phase === 'back') {
      if (y >= s.maxY) { s.maxY = y; s.tTop = t; }
      if (y < s.maxY - Math.min(14, Math.max(3, (s.maxY - s.y0) * 0.2))) s.phase = 'down';
    }
    if (s.phase === 'down' && y <= s.y0) { finishCoachSwing(s, t, x, y); return; }
    s.prevT = t; s.lastY = y;
  }, true);
  addEventListener('pointerup', e => {
    const s = tr.sw; if (!s || e.pointerId !== s.id) return;
    if (s.phase === 'down') finishCoachSwing(s, performance.now(), e.clientX, e.clientY);
    else if (s.phase === 'back') tr.last = { incomplete: true, putt: s.putt, power: (s.maxY - s.y0) / s.L, goal: s.goal };
    tr.sw = null;
  }, true);
  addEventListener('pointercancel', e => { if (tr.sw && e.pointerId === tr.sw.id) tr.sw = null; }, true);
  /* caddie: best club/aim/power for this spot (tr.rec), and the power your current setup needs (tr.target) */
  const posKey = () => { const H = T.hole(); return H && ST.ball ? [H.day, H.no, ST.ball.x.toFixed(2), ST.ball.z.toFixed(2), ST.log ? ST.log.length : 0].join() : ''; };
  const setKey = () => [ST.club, ST.aim.toFixed(3), posKey()].join();
  async function trainerTarget() {
    if (!S.train || S.tab !== 'train' || tr.calc || busy || ST.mode !== 'address') return;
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
  const recText = r => {
    const club = CL[r.ci], code = String(club.s || ''), iron = code.match(/^(\d+)I$/i), wood = code.match(/^(\d+)W$/i);
    const name = club.putter ? 'putter' : code === 'DR' ? 'driver' : code === 'PW' ? 'pitching wedge' : code === 'SW' ? 'sand wedge' : code === 'LW' ? 'lob wedge' : iron ? iron[1] + '-iron' : wood ? wood[1] + '-wood' : code;
    return 'Use the ' + name + '. Tap Set club & aim, then pull down to the green line.';
  };
  const setupMatches = r => !!r && ST.club === r.ci && Math.abs(ST.aim - r.aim) < 0.004;
  const swingFeedback = last => {
    if (!last) return '';
    if (last.incomplete || !last.completed) return 'Finish the swipe all the way back to where you started before lifting your finger.';
    if (Math.abs(last.sideways) > 15) return 'Keep your swipe in a straight line next time.';
    if (last.td > (last.putt ? 0.75 : 0.45)) return 'Your upward swipe was too slow. Swipe up faster next time.';
    if (last.ratio < (last.putt ? 2 : 3.2) * Math.exp(-0.2)) return 'Your upward swipe was too slow for your pullback. Pull down slower, then swipe up quickly.';
    if (last.ratio > (last.putt ? 2 : 3.2) * Math.exp(0.2)) return 'Your upward swipe was too fast for your pullback. Use a smoother upward motion.';
    if (last.goal != null && last.power > last.goal + 0.025) return 'Too much power last time. Start your upward swipe sooner.';
    if (last.goal != null && last.power < last.goal - 0.025) return 'Not enough power last time. Pull farther down before swiping up.';
    return 'Good measured swing. Repeat that smooth motion.';
  };
  const caddieInstruction = (phase, power, target, matched, ready, mode, last, putt, elapsed, next) => {
    const backTime = putt ? 0.4 : 0.64, downTime = putt ? 0.2 : 0.2;
    const feedback = swingFeedback(last);
    if (phase === 'down') return ['Keep swiping UP!', 'Return to your starting point in about ' + downTime.toFixed(1) + ' sec, then lift your finger.'];
    if (phase === 'back') {
      if (target == null) return ['Pull down smoothly', 'Reverse direction smoothly; use the target line on your next shot.'];
      if (power > target + 0.025) return ['Too much power — swipe UP', 'You already passed the target. Start the upward swipe sooner next time.'];
      if (power >= target - 0.015) return ['Swipe UP now!', 'Quick, straight motion. Do not pause or lift early.'];
      return ['Keep pulling DOWN', Math.max(0, Math.round((target - power) * 100)) + '% more power to the green line. Aim for about ' + backTime.toFixed(1) + ' sec total down.'];
    }
    if (next) return ['Tap Next', feedback || 'Move on to the next shot.'];
    if (mode !== 'address') return [feedback ? 'Last swing feedback' : 'Shot in progress', feedback || 'For the next shot: slow pull down, quick swipe up.'];
    if (!ready) return ['Preparing your next shot', feedback || 'Use the right-side setup button when it becomes available.'];
    if (!matched) return ['Tap Set club & aim', feedback || 'Then pull down to the green line and swipe up.'];
    return ['Pull DOWN, then swipe UP', feedback || 'Down in about ' + backTime.toFixed(1) + ' sec; up in about ' + downTime.toFixed(1) + ' sec.'];
  };
  function setupForMe() {
    if (busy || tr.sw || !S.train || S.tab !== 'train') return;
    const r = tr.rec;
    if (!r || tr.rKey !== posKey()) { status('Caddie is still working out this shot'); return; }
    if (ST.mode !== 'address') { status('Wait until you are standing over the ball'); return; }
    if (!setClub(r.ci)) { status("Couldn't switch club"); return; }
    aimTo(r.aim); tr.target = { p: r.p, out: r.out }; tr.tKey = setKey(); status('Club and aim are set. Pull down to the green line.'); paint();
  }

  /* ---------- Practice Lab: isolated simulations, never live input ---------- */
  const LAB_BUDGETS = [500, 2000, 5000, 15000, 50000, 100000];
  const normalizeLabBudget = v => LAB_BUDGETS.includes(Number(v)) ? Number(v) : 2000;
  const lab = { humanModel: 'ideal', skill: 'experienced', count: 10, power: 80, searchBudget: 2000, running: false, epoch: 0, exportData: null, analytics: null, histories: new Map(), lastSearchMode: false };
  // Course snapshots may contain callable terrain helpers, which native
  // structuredClone cannot copy. Keep callable references, copy data, and
  // reject unknown host objects rather than falling back to live state.
  function copyLabData(value, path = 'course', seen = new Map()) {
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    let result;
    if (Array.isArray(value)) result = new Array(value.length);
    else if (value instanceof Date) { result = new Date(value.getTime()); seen.set(value, result); return result; }
    else if (value instanceof ArrayBuffer) { result = value.slice(0); seen.set(value, result); return result; }
    else if (ArrayBuffer.isView(value)) {
      const buffer = copyLabData(value.buffer, path + '.buffer', seen);
      result = value instanceof DataView ? new DataView(buffer, value.byteOffset, value.byteLength) : new value.constructor(buffer, value.byteOffset, value.length);
      seen.set(value, result); return result;
    } else if (value instanceof Map) {
      result = new Map(); seen.set(value, result);
      let i = 0; for (const [key, item] of value) { result.set(copyLabData(key, path + '.key' + i, seen), copyLabData(item, path + '.value' + i, seen)); i++; }
      return result;
    } else if (value instanceof Set) {
      result = new Set(); seen.set(value, result);
      let i = 0; for (const item of value) result.add(copyLabData(item, path + '.item' + i++, seen));
      return result;
    } else {
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) throw new Error('Unsupported course object at ' + path + ' (' + Object.prototype.toString.call(value) + ')');
      result = Object.create(proto);
    }
    seen.set(value, result);
    for (const key of Reflect.ownKeys(value)) {
      if (Array.isArray(value) && key === 'length') continue;
      const desc = Object.getOwnPropertyDescriptor(value, key), loc = path + '.' + String(key);
      if (!desc || !('value' in desc)) throw new Error('Unsupported course accessor at ' + loc);
      Object.defineProperty(result, key, { value: copyLabData(desc.value, loc, seen), enumerable: desc.enumerable, configurable: true, writable: true });
    }
    return result;
  }
  function labSnapshot(value) {
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch (e) { if (e.name !== 'DataCloneError') throw e; }
    }
    return copyLabData(value);
  }
  // Illustrative synthetic player, isolated from all live input.
  const LAB_HUMAN_SKILLS={beginner:1.8,casual:1.2,experienced:.7,expert:.38};
  function labHumanProfile(skill, random=gauss) {
    const scale=LAB_HUMAN_SKILLS[skill]??.7;
    return {scale,powerBias:clamp(random(),-2,2)*.018*scale,aimBias:clamp(random(),-2,2)*.008*scale,tempoBias:clamp(random(),-2,2)*.045*scale};
  }
  function labHumanShot(c,input,profile,index,random=gauss) {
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
  function labTrial(c, input, misses, index, warm, model=misses?'classic':'ideal',profile=null,prepared=null) {
    const putt = !!CL[input.ci].putter;
    let aim = input.aim, p = quant(input.ci, input.power), sty = pureStyle(input.ci);
    if(model==='human2'){
      const sample=prepared||labHumanShot(c,input,profile,index);
      ({aim,p,sty}=sample);
    } else if (misses) {
      const e = warm > 0 ? Math.pow(Math.max(0, 1 - index / warm), 0.8) : 0;
      const hd = drawHuman(e);
      aim += hd.err.aim;
      p = quant(input.ci, p * hd.err.p);
      sty = withErr(sty, hd.err, putt);
    }
    const so = swipeOpt(buildSwipe(input.ci, p, sty), input.ci, c.lie);
    const context={...c,n:c.n+index};
    const out=so.mishap?{res:'mishap',remaining:null,landing:{x:null,z:null},tree:false,events:[],penalty:null,eventSamples:[],collisionSamples:[],eventCounts:{}}:labTrace(context,input.ci,aim,so.power,so.opt);
    return {result:out.res,remaining:out.remaining,context,entry:{ci:input.ci,aim,p,so,out}};
  }
  // The trajectory benchmark operates on a copy of the selected course.
  // It never applies a candidate to live aim, club, or swing controls.
  function labHalton(n, base) {
    let f = 1, v = 0;
    while (n > 0) { f /= base; v += f * (n % base); n = Math.floor(n / base); }
    return v;
  }
  function labCoarseCandidate(i, clubs, pinAngle) {
    const ci = clubs[i % clubs.length], j = Math.floor(i / clubs.length);
    const powers = [.3, .5, .7, .85, 1, 1.12];
    if (j < powers.length) return { ci, aim: pinAngle, p: powers[j] };
    const k = Math.floor((j - powers.length) / 2) + 1;
    const span = (j - powers.length) % 2 ? Math.PI : 70 * Math.PI / 180;
    return { ci, aim: pinAngle + (2 * labHalton(k, 2) - 1) * span, p: .10 + 1.02 * labHalton(k, 3) };
  }
  function labTrace(c, ci, aim, p, opt) {
    const b = sim.launch(c.H, c.x, c.z, ci, aim, p, 0, opt, sim.shotRng(c.day, c.hi, c.n));
    let kind = null;
    const events = new Set(), eventSamples = [], collisionSamples = [], eventCounts = Object.create(null);
    const finite = v => Number.isFinite(v) ? v : null;
    for (let n = 1; n <= sim.MAX_STEPS && !kind; n++) {
      const ev = sim.shotStep(c.H, b, c.W, n);
      if (typeof ev === 'string' && ev) {
        events.add(ev); eventCounts[ev] = (eventCounts[ev] || 0) + 1;
        const sample = { event: ev, step: n, x: finite(b.x), y: finite(b.y), z: finite(b.z) };
        if (eventSamples.length < 32) eventSamples.push(sample);
        if (/tree|trunk|canopy|branch|water|ob|collision/i.test(ev) && collisionSamples.length < 32) collisionSamples.push(sample);
      }
      if (ev && sim.TERMINAL[ev]) kind = ev;
    }
    const out = sim.settle(c.H, kind || 'rest', b, { x: c.x, z: c.z });
    const tree = [...events].some(e => /tree|trunk|canopy|branch/i.test(e));
    const remaining = out.res === 'cup' ? 0 : sim.distPinAt(c.H, out.x, out.z) / YD;
    return { res: out.res, remaining: Number.isFinite(remaining) ? remaining : null, tree, events: [...events], eventCounts, eventSamples,
      collisionSamples, samplesTruncated: Object.values(eventCounts).reduce((a,b)=>a+b,0) > eventSamples.length,
      landing: { x: finite(out.x), z: finite(out.z) }, penalty: finite(out.pen) };
  }
  function labRank(out) {
    if (out.res === 'cup') return -1;
    const hazard = out.res === 'water' || out.res === 'ob';
    return (out.remaining == null ? 1e8 : out.remaining) + (hazard ? 1e6 : 0) + (out.tree ? 1e4 : 0);
  }
  function labRefineCandidate(i, leaders, budget) {
    const r = leaders[i % leaders.length], k = Math.floor(i / leaders.length) + 1;
    const scale = Math.max(.08, 1 - i / Math.max(1, budget));
    return { ci: r.ci, aim: r.aim + (2 * labHalton(k, 2) - 1) * .3 * scale,
      p: clamp(r.p + (2 * labHalton(k, 3) - 1) * .18 * scale, .035, 1.12) };
  }
  const labHazard = out => out.res === 'water' || out.res === 'ob';
  const labSurfacePenalty = out => out.res === 'rough' ? 25 : out.res === 'sand' ? 40 : 0;
  function labShotRecord(c, ci, aim, p, so, out) {
    const pinA = Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z);
    const delta = Math.atan2(Math.sin(aim-pinA),Math.cos(aim-pinA));
    return { club: CL[ci].s || CL[ci].name || String(ci), clubIndex: ci,
      requestedPowerPercent: p*100, simulatedPowerPercent: so.power*100,
      aimRadians: aim, aimDegrees: aim*180/Math.PI, relativeToPinDegrees: delta*180/Math.PI,
      swingOptions: so.opt, tempoRatio: so.ratio ?? null, spin: 0,
      shotSeedIndex: c.n, start: { x:c.x,z:c.z,lie:c.lie }, pin: {x:c.H.pin.x,z:c.H.pin.z},
      result: out.res, landing:out.landing, remainingYards:out.remaining,
      travelYards: out.landing.x == null || out.landing.z == null ? null : Math.hypot(out.landing.x-c.x,out.landing.z-c.z)/YD,
      penalty:out.penalty, treeReported:out.tree, physicsEvents:out.events,
      physicsEventCounts:out.eventCounts, postStepEventPositions:out.eventSamples, postStepCollisionPositions:out.collisionSamples, eventSamplesTruncated:out.samplesTruncated };
  }
  function labKeepRouteSeed(seeds, entry) {
    const o=entry.out;
    if (labHazard(o) || o.tree || o.res === 'cup' || o.remaining == null || o.landing.x == null || o.landing.z == null || (o.penalty || 0)>0) return;
    const cell=Math.floor(o.landing.x/(12*YD))+','+Math.floor(o.landing.z/(12*YD));
    const rank=o.remaining+labSurfacePenalty(o), prior=seeds.findIndex(x=>x.cell===cell);
    if (prior>=0 && seeds[prior].rank<=rank) return;
    if (prior>=0) seeds.splice(prior,1);
    seeds.push({cell,rank,entry}); seeds.sort((a,b)=>a.rank-b.rank); if(seeds.length>12)seeds.pop();
  }
  function labNextCandidate(i,c,clubs) {
    const ci=clubs[i%clubs.length], j=Math.floor(i/clubs.length), club=CL[ci];
    const d=sim.distPinAt(c.H,c.x,c.z), pinA=Math.atan2(c.H.pin.x-c.x,c.H.pin.z-c.z);
    let p0;
    if(club.putter) {
      const lf=c.lie==='green'?1:c.lie==='fringe'?1.18:1.35;
      p0=sim.puttEff(c.H,c.x,c.z)/sim.puttRange(c.H,c.x,c.z)/(lf*lf);
    } else {
      const fc=ball.fullCarryM(club)*sim.lieMult(c.lie,club), r=Math.min(d,fc*1.04)/fc;
      p0=r>1?1+(r-1)/.4:club.wedge?(-.8+Math.sqrt(.64+.8*r))/.4:r;
    }
    if(!Number.isFinite(p0))p0=.75;
    const factors=[1,.85,1.12,.7,1.25];
    if(j<factors.length)return {ci,aim:pinA,p:clamp(p0*factors[j],.035,1.12)};
    const k=j-factors.length+1, span=club.putter?.18:(k%5===0?Math.PI:.55);
    return {ci,aim:pinA+(2*labHalton(k,2)-1)*span,p:clamp(p0*(.45+1.1*labHalton(k,3)),.035,1.12)};
  }
  // Results analytics only. Coordinates are settled locations and reported
  // post-step events, never inferred terrain or exact collision points.
  const LAB_COLUMNS=['stage','route','club','requestedPowerPercent','modeledPowerPercent','aimRadians','startX','startZ','landingX','landingZ','surface','remainingYards','treeReported','waterOrOB','penalty','events'];
  function newLabAnalytics(c, mode) {
    return {mode,terrain:c.H,terrainCache:null,course:c.day,hole:c.hi+1,start:{x:c.x,z:c.z},pin:{x:c.H.pin.x,z:c.H.pin.z},rows:[],collisions:new Map(),routes:new Map(),missingLandings:0,collisionSamples:0,collisionSamplesTruncated:0};
  }
  function labAddAnalytics(a,c,entry,stage,route='') {
    const o=entry.out, p=o.landing || {}, hazard=labHazard(o);
    if(!Number.isFinite(p.x)||!Number.isFinite(p.z))a.missingLandings++;
    a.rows.push([stage,route,CL[entry.ci].s||CL[entry.ci].name||String(entry.ci),entry.p*100,entry.so.power*100,entry.aim,c.x,c.z,p.x??null,p.z??null,o.res,o.remaining,!!o.tree,hazard,o.penalty??null,(o.events||[]).join('|')]);
    for(const e of o.collisionSamples||[]) {
      if(!Number.isFinite(e.x)||!Number.isFinite(e.z))continue;
      const type=/tree|trunk|canopy|branch/i.test(e.event)?'tree':/^(water|ob)$/i.test(e.event)?'hazard':'other';
      const step=5*YD, gx=Math.floor(e.x/step),gz=Math.floor(e.z/step),key=[stage,type,gx,gz].join('|');
      let cell=a.collisions.get(key);
      if(!cell){cell={stage,type,x:(gx+.5)*step,z:(gz+.5)*step,count:0};a.collisions.set(key,cell);}
      cell.count++;a.collisionSamples++;
    }
    if(o.samplesTruncated)a.collisionSamplesTruncated++;
    if(stage===2) {
      const t=a.routes.get(route);if(t){t.tested++;if(o.tree)t.tree++;if(hazard)t.hazard++;if(o.res==='green'||o.res==='cup')t.green++;if(o.res==='cup')t.cup++;if(o.remaining!=null)t.closest=t.closest==null?o.remaining:Math.min(t.closest,o.remaining);}
    }
  }
  function labAnalyticsSummary(a) {
    return {rows:a.rows.length,missingLandings:a.missingLandings,collisionSamples:a.collisionSamples,collisionSamplesTruncated:a.collisionSamplesTruncated,
      collisionCellSizeYards:5,collisionCells:a.collisions.size,routeComparison:[...a.routes.values()].map(r=>({...r}))};
  }
  function labDataFile(a,report) {
    return {version:'2.1-beta',simulationOnly:true,mode:a.mode,course:a.course,hole:a.hole,coordinateUnits:'native game coordinates',start:a.start,pin:a.pin,columns:LAB_COLUMNS,rows:a.rows,collisionCells:[...a.collisions.values()],analytics:labAnalyticsSummary(a),report};
  }
  function labCSV(a) {
    const escape=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    return [LAB_COLUMNS,...a.rows].map(row=>row.map(escape).join(',')).join('\r\n');
  }
  function labMapPoints(a,filter,stage) {
    const match=s=>stage==='all'||Number(stage)===s;
    if(filter==='routes')return stage==='2'?[]:[...a.routes.values()].filter(r=>Number.isFinite(r.first.landing?.x)&&Number.isFinite(r.first.landing?.z)).map(r=>({x:r.first.landing.x,z:r.first.landing.z,weight:1,type:'landing',stage:1}));
    if(filter==='collision')return [...a.collisions.values()].filter(p=>match(p.stage)).map(p=>({...p,weight:p.count}));
    return a.rows.filter(r=>match(r[0])&&Number.isFinite(r[8])&&Number.isFinite(r[9])&&
      (filter==='all'||filter==='safe'&&!r[12]&&!r[13]&&!(r[14]>0)||filter==='tree'&&r[12]||filter==='hazard'&&r[13])).map(r=>({x:r[8],z:r[9],weight:1,type:r[13]?'hazard':r[12]?'tree':'landing',stage:r[0]}));
  }
  const mapCamera={zoom:1,dx:0,dy:0,fit:'all',opacity:.65};
  function labMapGeometry(a,points,w,h,camera=mapCamera) {
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    const add=p=>{if(Number.isFinite(p?.x)&&Number.isFinite(p?.z)){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}};
    add(a.start);add(a.pin);
    if(camera.fit!=='hole'){
      for(const r of a.rows)add({x:r[8],z:r[9]});
      for(const p of a.collisions.values())add(p);
      for(const p of points)add(p);
    }
    if(!Number.isFinite(minX)){minX=minZ=0;maxX=maxZ=1;}
    const scale=Math.min((w-110)/Math.max(1,maxX-minX),(h-165)/Math.max(1,maxZ-minZ))*camera.zoom;
    const cx=(minX+maxX)/2-camera.dx/scale,cz=(minZ+maxZ)/2+camera.dy/scale,midY=(72+h-64)/2;
    return {scale,cx,cz,project:p=>[w/2+(p.x-cx)*scale,midY-(p.z-cz)*scale],unproject:(x,y)=>({x:cx+(x-w/2)/scale,z:cz-(y-midY)/scale})};
  }
  function labDensity(points,project,size=10) {
    const cells=new Map();
    for(const p of points){const [x,y]=project(p),i=Math.floor(x/size),j=Math.floor(y/size),key=i+','+j;cells.set(key,(cells.get(key)||0)+p.weight);}
    return cells;
  }
  const LAB_TERRAIN_COLORS={tee:'#81a86b',fairway:'#5c9257',rough:'#355e40',green:'#a8c77c',fringe:'#80a66c',sand:'#dac69b',water:'#356f99',ob:'#303c36',trees:'#254833',tree:'#254833',path:'#8e9290'};
  function labTerrainGrid(a,geo,w,h,moving=false) {
    const step=moving?14:4;
    const key=[w,h,geo.cx,geo.cz,geo.scale,step].join('|');
    if(a.terrainCache?.key===key)return a.terrainCache;
    const cells=[],counts=Object.create(null);let known=0,unknown=0;
    if(a.terrain)for(let y=66;y<h-56;y+=step)for(let x=25;x<w-25;x+=step){
      const p=geo.unproject(x+step/2,y+step/2);let lie;
      try{lie=String(sim.lieAt(a.terrain,p.x,p.z)).toLowerCase();}catch(e){lie='unknown';}
      const color=Object.prototype.hasOwnProperty.call(LAB_TERRAIN_COLORS,lie)?LAB_TERRAIN_COLORS[lie]:null;
      if(color){known++;counts[lie]=(counts[lie]||0)+1;cells.push([x,y,Math.min(step,w-25-x),Math.min(step,h-56-y),color]);}else unknown++;
    }
    return a.terrainCache={key,cells,known,unknown,counts,step};
  }
  function renderLabMap(canvas,a,report,filter='all',stage='all',style='heat',base='course',camera=mapCamera,moving=false) {
    const g=canvas.getContext('2d');if(!g)throw Error('Canvas unavailable');
    const w=canvas.width,h=canvas.height,points=labMapPoints(a,filter,stage),geo=labMapGeometry(a,points,w,h,camera),project=geo.project;
    g.fillStyle='#12251f';g.fillRect(0,0,w,h);g.fillStyle='#dce8dd';g.font='bold 19px system-ui';g.fillText('Swingle Lab | '+a.course+' | Hole '+a.hole,20,30);
    const terrain=base==='course'?labTerrainGrid(a,geo,w,h,moving):null,courseDrawn=!!terrain?.known;
    g.font='13px system-ui';g.fillStyle='#b8cbbf';g.fillText(filter+' / '+stage+' / '+style+' | '+(courseDrawn?'sampled course surfaces':base==='course'?'terrain unavailable; coordinates':'coordinate grid'),20,52);
    const visible=points.filter(p=>{const [x,y]=project(p);return x>=25&&x<=w-25&&y>=66&&y<=h-56;});
    const size=8,cells=labDensity(visible,project,size);let max=1;for(const n of cells.values())max=Math.max(max,n);
    g.save();g.beginPath();g.rect(25,66,w-50,h-122);g.clip();
    if(courseDrawn){for(const [x,y,cw,ch,color] of terrain.cells){g.fillStyle=color;g.fillRect(x,y,cw,ch);}}else{g.strokeStyle='#294238';g.lineWidth=1;for(let x=40;x<w-25;x+=40){g.beginPath();g.moveTo(x,65);g.lineTo(x,h-55);g.stroke();}for(let y=65;y<h-50;y+=40){g.beginPath();g.moveTo(25,y);g.lineTo(w-25,y);g.stroke();}}
    if(style==='dots'){
      g.globalAlpha=camera.opacity;for(const p of visible){const [x,y]=project(p);g.fillStyle=p.type==='tree'?'#fb8358':p.type==='hazard'?'#ef5d70':'#77d9ce';g.fillRect(x-1,y-1,3,3);}g.globalAlpha=1;
    }else{
      for(const [key,n] of cells){const [x,y]=key.split(',').map(Number),t=Math.log1p(n)/Math.log1p(max);g.fillStyle='hsla('+(205-200*t)+',90%,55%,'+((.24+.72*t)*camera.opacity)+')';g.fillRect(x*size,y*size,size,size);}
    }
    const marker=(p,label,color)=>{if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z))return;const [x,y]=project(p);if(x<25||x>w-25||y<66||y>h-56)return;g.fillStyle=color;g.beginPath();g.arc(x,y,5,0,Math.PI*2);g.fill();g.font='bold 13px system-ui';const tx=clamp(x+8,30,w-130),ty=clamp(y-9,80,h-65);g.lineWidth=3;g.strokeStyle='#12251f';g.strokeText(label,tx,ty);g.fillText(label,tx,ty);};
    const route=report?.bestTwoShotRoute;
    if(route){const path=[route.first.start,route.first.landing,route.second.landing];if(path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z))){g.strokeStyle='#fff2a0';g.lineWidth=2;g.setLineDash([6,5]);g.beginPath();path.forEach((p,i)=>{const [x,y]=project(p);if(i)g.lineTo(x,y);else g.moveTo(x,y);});g.stroke();g.setLineDash([]);marker(path[1],'Route 1','#fff2a0');marker(path[2],'Route 2','#fff2a0');}}
    if(filter==='routes')for(const r of a.routes.values())marker(r.first.landing,r.id,'#82e9e1');
    marker(a.start,'Start','#fff');marker(a.pin,'Pin','#ffcc55');
    const closest=report?.closestShot?.landing,best=report?.bestRankedShot?.landing;
    const overlap=closest&&best&&Math.hypot(closest.x-best.x,closest.z-best.z)*geo.scale<24;
    if(overlap)marker(best,'Best / closest','#82f5a7');else{marker(closest,'Closest','#9fb9ff');marker(best,'Best ranked','#82f5a7');}g.restore();
    g.font='13px system-ui';g.fillStyle='#dce8dd';g.fillText((filter==='collision'?'Sampled events':'Settled positions')+': '+visible.reduce((n,p)=>n+p.weight,0).toLocaleString()+' visible / '+points.reduce((n,p)=>n+p.weight,0).toLocaleString()+' | '+(style==='heat'?'Peak cell: '+max:'Dots colored by event') ,20,h-30);
    const line=Math.min(w/4,25*YD*geo.scale);g.strokeStyle='#dce8dd';g.beginPath();g.moveTo(20,h-13);g.lineTo(20+line,h-13);g.stroke();g.fillText((line/geo.scale/YD).toFixed(0)+' yd',26+line,h-8);
    if(style==='heat'){
      const legendX=w-190;
      for(let i=0;i<12;i++){const t=i/11;g.fillStyle='hsl('+(205-200*t)+',90%,55%)';g.fillRect(legendX+i*12,h-19,12,8);}
      g.fillStyle='#dce8dd';g.font='10px system-ui';g.fillText('Low',legendX-23,h-10);g.fillText('High',legendX+147,h-10);
    }
    return {points:points.length,max,courseDrawn,terrainKnown:terrain?.known||0,terrainUnknown:terrain?.unknown||0};
  }
  function resetMapCamera(fit='all'){Object.assign(mapCamera,{zoom:1,dx:0,dy:0,fit});}
  function zoomMapAt(factor,x,y,w,h){const next=clamp(mapCamera.zoom*factor,1,12),r=next/mapCamera.zoom;mapCamera.dx=(x-w/2)*(1-r)+mapCamera.dx*r;mapCamera.dy=(y-(72+h-64)/2)*(1-r)+mapCamera.dy*r;mapCamera.zoom=next;}
  function showLabViewer() {
    if(!lab.analytics||lab.running)return;
    q('[data-v=labViewer]').hidden=false;place();q('.lab-viewer-body').scrollTop=0;q('[data-v=downloadStatus]').textContent='';updateLabViewer();
  }
  function updateLabViewer(mapOnly=false,moving=false) {
    const a=lab.analytics;if(!a)return;
    const filter=q('[data-v=mapFilter]').value,stage=q('[data-v=mapStage]').value,style=q('[data-v=mapStyle]').value,base=q('[data-v=mapBase]').value;
    const map=renderLabMap(q('[data-v=mapCanvas]'),a,lab.exportData,filter,stage,style,base,mapCamera,moving);
    q('[data-v=mapZoom]').textContent=mapCamera.zoom.toFixed(2)+'×';
    if(mapOnly)return;
    q('[data-v=mapTerrainStatus]').textContent=base==='coordinates'?'Coordinate grid.':map.courseDrawn?'Sampled course surfaces: '+map.terrainKnown.toLocaleString()+' classified cells, '+map.terrainUnknown+' unknown. Trees are not drawn unless reported by a simulation event.':'Course surfaces unavailable for this hole; showing coordinates instead.';
    const summary=labAnalyticsSummary(a);
    const hotspots=[...a.collisions.values()].filter(p=>stage==='all'||p.stage===Number(stage)).sort((a,b)=>b.count-a.count).slice(0,5);
    q('[data-v=mapStats]').textContent=summary.rows.toLocaleString()+' simulated outcomes · '+summary.missingLandings+' without valid settled coordinates. '+summary.collisionSamples.toLocaleString()+' sampled collision events. Heat density reflects search sampling, not real-world probability.\nTop reported collision cells (5 yd):\n'+(hotspots.map(p=>p.type+' | '+p.count+' samples | stage '+p.stage+' | x '+p.x.toFixed(1)+', z '+p.z.toFixed(1)).join('\n')||'None reported.');
    const rate=(n,d)=>d?n/d:0;
    const routes=[...a.routes.values()].sort((a,b)=>rate(b.cup,b.tested)-rate(a.cup,a.tested)||rate(b.green,b.tested)-rate(a.green,a.tested)||((a.closest??Infinity)-(b.closest??Infinity)));
    q('[data-v=routeStats]').textContent=routes.length?routes.map(r=>r.id+' · '+r.first.result+' · '+(r.first.remainingYards??0).toFixed(1)+' yd left\nFollow-ups '+r.tested+' | Green '+r.green+' | Holed '+r.cup+' | Tree '+r.tree+' | Water/OB '+r.hazard+' | Green rate '+(100*rate(r.green,r.tested)).toFixed(1)+'% | Closest '+(r.closest==null?'—':r.closest.toFixed(1)+' yd')).join('\n\n'):'No two-shot comparison in this run.';
  }
  function downloadLabFile(kind) {
    if(!lab.analytics||lab.running)return;
    const a=lab.analytics, name='swingle-'+a.course+'-hole'+a.hole;
    let href,object=false;
    try{
      if(kind==='png'){updateLabViewer();href=q('[data-v=mapCanvas]').toDataURL('image/png');}
      else{const content=kind==='json'?JSON.stringify(labDataFile(a,lab.exportData)):labCSV(a);href=URL.createObjectURL(new Blob([content],{type:kind==='json'?'application/json':'text/csv;charset=utf-8'}));object=true;}
      const link=document.createElement('a');link.href=href;link.download=name+'.'+kind;link.rel='noopener';root.appendChild(link);link.click();link.remove();
      if(object)setTimeout(()=>URL.revokeObjectURL(href),60000);
      q('[data-v=downloadStatus]').textContent='Download requested. Check Safari Downloads.';
    }catch(e){if(object&&href)URL.revokeObjectURL(href);q('[data-v=downloadStatus]').textContent='Download failed: '+e.message;}
  }
  async function copyLabResults() {
    if (!lab.exportData) return;
    const btn=q('[data-a=labCopy]'), manual=q('[data-v=labExport]');
    const value=JSON.stringify(lab.exportData,null,2);
    let ok=false;
    try { if(navigator.clipboard && navigator.clipboard.writeText){await navigator.clipboard.writeText(value);ok=true;} }catch(e){}
    if(!ok) {
      manual.hidden=false; manual.value=value; manual.focus(); manual.select(); manual.setSelectionRange(0,value.length);
      try {ok=document.execCommand('copy');}catch(e){}
      if(ok)manual.hidden=true;
    }
    btn.textContent=ok?'Copied boss!':'Select text and copy';
  }
  function clearLabExport() {
    q('[data-v=labGesture]').hidden=true;q('[data-v=labGestureNote]').hidden=true;resetMapCamera();lab.exportData=null; lab.analytics=null; q('[data-v=labViewer]').hidden=true;
    q('[data-a=labCopy]').textContent='Copy Results';
    q('[data-v=labExport]').hidden=true;
  }
  // A session is limited to one course snapshot, viewport and simulation mode.
  // Keep candidate sets and cursors in memory. Do not alter live game state.
  function labHistoryKey(c,twoShot,vw,vh) {
    const wind=c.W&&typeof c.W==='object'?Object.keys(c.W).sort().map(k=>[k,c.W[k]]).filter(p=>Number.isFinite(p[1])):c.W;
    return JSON.stringify(['2.0',c.day,c.hi,c.n,c.x,c.z,c.lie,c.H.pin.x,c.H.pin.z,wind,twoShot,vw,vh]);
  }
  function newSearchHistory(c,twoShot) {
    return {analytics:newLabAnalytics(c,twoShot?'two-shot':'single-shot'),seen:new Set(),leaders:[],events:new Set(),routeSeeds:[],totals:{tested:0,green:0,cup:0,hazard:0,tree:0},
      best:null,closest:null,bestRoute:null,secondTested:0,secondCups:0,secondGreens:0,secondTrees:0,secondHazards:0,
      coarseCursor:0,refineCursor:0,refineSeeds:null,precisionCursor:0,confidence:null,starts:new Map(),secondCursor:0,batches:0,duplicates:0,terminal:null};
  }
  function labGetHistory(c,twoShot,vw,vh) {
    const key=labHistoryKey(c,twoShot,vw,vh);
    let h=lab.histories.get(key);
    if(!h){h=newSearchHistory(c,twoShot);lab.histories.set(key,h);}
    else {lab.histories.delete(key);lab.histories.set(key,h);}
    // Keep at most two contexts to limit mobile memory. Most recent survives.
    while(lab.histories.size>2)lab.histories.delete(lab.histories.keys().next().value);
    return h;
  }
  function resetLabHistory() {
    if(lab.running)return;
    lab.histories.clear();clearLabExport();q('[data-v=labResult]').textContent='Search history cleared. Next batch starts fresh.';paint();
  }
  // Dedicated Lab refinement uses saved candidates, never the live planner.
  function labPrecisionCandidate(i, leaders) {
    const seed=leaders[i%leaders.length], k=Math.floor(i/leaders.length)+1;
    const spans=[.16,.07,.025,.008], powers=[.10,.045,.02,.008], band=k%4;
    return {ci:seed.ci,aim:seed.aim+(2*labHalton(k,2)-1)*spans[band],p:clamp(seed.p+(2*labHalton(k,3)-1)*powers[band],.035,1.12)};
  }
  function labMatchingHistory(c,twoShot=lab.lastSearchMode) {
    return lab.histories.get(labHistoryKey(c,twoShot,innerWidth,innerHeight));
  }
  async function runLabConfidence() {
    if(lab.running||busy||ST.mode!=='address'||S.tab!=='lab')return;
    const result=q('[data-v=labResult]');
    let c,h;
    try{c=labSnapshot(ctx());h=labMatchingHistory(c);}catch(e){result.textContent='Confidence test unavailable: '+e.message;return;}
    if(!h?.best){result.textContent='Run a trajectory search for this starting position first.';return;}
    const candidate=h.best,key=posKey(),epoch=++lab.epoch;
    lab.running=true;paint();
    const stats={tested:0,cup:0,green:0,tree:0,hazard:0,valid:0,sum:0,worst:null};
    const count=100;
    try{
      for(let i=0;i<count;i++){
        if(epoch!==lab.epoch||S.tab!=='lab'||ST.mode!=='address'||posKey()!==key)break;
        // Sensitivity to alternate simulated random seeds at unchanged shot inputs.
        // These are separate diagnostic trials, not new search candidates.
        const out=labTrace(labSnapshot({...c,n:c.n+i+1}),candidate.ci,candidate.aim,candidate.so.power,candidate.so.opt);
        stats.tested++;if(out.res==='cup')stats.cup++;if(out.res==='green'||out.res==='cup')stats.green++;if(out.tree)stats.tree++;if(labHazard(out))stats.hazard++;
        if(out.remaining!=null){stats.valid++;stats.sum+=out.remaining;stats.worst=Math.max(stats.worst??0,out.remaining);}
        if(i%5===0){result.textContent='Confidence diagnostic · '+stats.tested+'/'+count+' alternate simulated seeds';await sleep(0);}
      }
      h.confidence={method:'alternate simulated RNG seeds; identical modeled shot inputs',candidate:labShotRecord(c,candidate.ci,candidate.aim,candidate.p,candidate.so,candidate.out),...stats,meanRemainingYards:stats.valid?stats.sum/stats.valid:null,complete:stats.tested===count};
      if(lab.exportData&&lab.analytics===h.analytics)lab.exportData.confidence=h.confidence;
      result.textContent='Confidence diagnostic '+stats.tested+'/'+count+'\nHoled: '+stats.cup+' · Green/cup: '+stats.green+'\nTree: '+stats.tree+' · Water/OB: '+stats.hazard+'\nMean distance: '+(stats.valid?(stats.sum/stats.valid).toFixed(1)+' yd':'—')+'\nWorst distance: '+(stats.worst==null?'—':stats.worst.toFixed(1)+' yd')+'\nBest search result unchanged. These are simulated sensitivity trials, not real-world probabilities.';
    }catch(e){result.textContent='Confidence test unavailable: '+e.message;}
    finally{lab.running=false;paint();}
  }
  async function runLabSearch(twoShot = false, precision = false) {
    if (lab.running || busy || ST.mode !== 'address' || S.tab !== 'lab') return;
    const result = q('[data-v=labResult]');
    if(precision){try{if(!labMatchingHistory(ctx(),twoShot)?.best){result.textContent='Run a trajectory search for this starting position first.';return;}}catch(e){result.textContent='No matching search history.';return;}}
    clearLabExport(); lab.running = true; const epoch = ++lab.epoch;
    try {
      const c = labSnapshot(ctx()), key = posKey(), vw = innerWidth, vh = innerHeight;
      const history=labGetHistory(c,twoShot,vw,vh),analytics=lab.analytics=history.analytics;lab.lastSearchMode=twoShot;
      const budget = normalizeLabBudget(lab.searchBudget), firstBudget = twoShot ? Math.floor(budget*.6) : budget, coarse = Math.floor(firstBudget * .7);
      const pinAngle = Math.atan2(c.H.pin.x - c.x, c.H.pin.z - c.z);
      const clubs = CL.map((club, i) => i).filter(i => c.lie === 'green' ? !!CL[i].putter : (!CL[i].putter || sim.distPinAt(c.H,c.x,c.z) < 25));
      if (!clubs.length || !Number.isFinite(pinAngle)) throw new Error('Course or club data unavailable');
      const {seen,leaders,events,routeSeeds,totals}=history;
      let {best,closest,bestRoute,secondTested,secondCups,secondGreens,secondTrees,secondHazards}=history;
      const initialFirst=totals.tested, initialSecond=secondTested, initialDuplicates=history.duplicates;
      const initialTotal=initialFirst+initialSecond;
      let lastYield=performance.now(), batchStarted=false;
      const checkpoint=()=>{
        Object.assign(history,{best,closest,bestRoute,secondTested,secondCups,secondGreens,secondTrees,secondHazards});
      };
      const report = suffix => {
        const bestText = best ? (best.out.res === 'cup' ? 'Simulated ace found!' : best.out.res + ' · ' + (best.out.remaining == null ? 'distance unavailable' : best.out.remaining.toFixed(1) + ' yd left')) : 'No valid result yet';
        checkpoint(); const totalTested=totals.tested+secondTested, statusText=suffix||'Searching…';
        const record=e=>e?labShotRecord(c,e.ci,e.aim,e.p,e.so,e.out):null;
        const route=bestRoute?{first:record(bestRoute.first),second:labShotRecord(bestRoute.context,bestRoute.second.ci,bestRoute.second.aim,bestRoute.second.p,bestRoute.second.so,bestRoute.second.out),rank:bestRoute.score}:null;
        const wind={}; if(c.W && typeof c.W==='object') for(const k of Object.keys(c.W))if(Number.isFinite(c.W[k]))wind[k]=c.W[k];
        lab.exportData={version:'2.1-beta',mode:twoShot?'two-shot':'single-shot',simulationOnly:true,course:c.day,hole:c.hi+1,initialShotSeedIndex:c.n,startingLie:c.lie,startingPosition:{x:c.x,z:c.z},pin:{x:c.H.pin.x,z:c.H.pin.z},wind,coordinateUnits:'native game coordinates (distance converted to yards)',budget,firstShotBudget:firstBudget,precisionRefinement:precision,confidence:history.confidence,history:{scope:'current page session, same course/start/seed/mode/viewport',batches:history.batches,newInBatch:totalTested-initialTotal,cumulativeTested:totalTested,duplicateCandidatesSkipped:history.duplicates,duplicatesSkippedThisBatch:history.duplicates-initialDuplicates,attemptedFirstKeys:seen.size},totals:{...totals},secondShotTotals:{tested:secondTested,green:secondGreens,cup:secondCups,tree:secondTrees,hazard:secondHazards},routeSeeds:routeSeeds.length,reportedEvents:[...events],closestShot:record(closest),bestRankedShot:record(best),bestTwoShotRoute:route,status:statusText,notes:'Fixed simulated seed per stage; second shot uses next seed. Event positions are post-step samples, not exact impact points. No reported collision does not prove clearance. Ranked route is a heuristic, not a guaranteed result.'};
        result.textContent = 'Course ' + c.day + ' · Hole ' + (c.hi + 1) + '\n' +
          (totalTested-initialTotal) + '/' + budget + ' new trajectories · '+totalTested+' lifetime in this history · Batch '+history.batches+'\nDuplicates skipped: '+history.duplicates+'\nGreen: ' + totals.green + ' · Aces: ' + totals.cup + '\n' +
          'Water/OB: ' + totals.hazard + ' · Tree events: ' + totals.tree + '\n' +
          'Closest settled shot: ' + (closest?closest.out.remaining.toFixed(1)+' yd left':'—') + '\nBest ranked first shot: ' + bestText + '\n' +
          (twoShot?'Second shots: '+secondTested+' · Green: '+secondGreens+' · Holed: '+secondCups+'\nBest two-shot result: '+(route?(route.second.result==='cup'?'Holed in two (simulation)':route.second.result+' · '+(route.second.remainingYards==null?'unknown':route.second.remainingYards.toFixed(1)+' yd left')):'—')+'\n':'') +
          'Reported physics events: ' + ([...events].slice(0, 12).join(', ') || 'none') + '\n' +
          statusText + '\nSimulation only. No live shot applied.';
      };
      const cancelled = () => epoch !== lab.epoch || S.tab !== 'lab' || ST.mode !== 'address' || posKey() !== key || innerWidth !== vw || innerHeight !== vh;
      paint();
      const priorSuccess=!!history.terminal;
      history.batches++;batchStarted=true;report();
      for (let attempt = 0; attempt < firstBudget * 16 && totals.tested-initialFirst < firstBudget; attempt++) {
        if (cancelled()) { report('Stopped: cancelled or course changed.'); return; }
        const focus=precision&&leaders.length&&attempt%5!==0;
        const refine=!focus&&totals.tested-initialFirst>=coarse&&leaders.length&&attempt%3!==0;
        if(refine&&!history.refineSeeds)history.refineSeeds=leaders.slice();
        const cand=focus?labPrecisionCandidate(history.precisionCursor++,leaders):refine?labRefineCandidate(history.refineCursor++,history.refineSeeds,Math.max(1,firstBudget-coarse)):labCoarseCandidate(history.coarseCursor++,clubs,pinAngle);
        if(refine&&history.refineCursor%256===0){history.refineSeeds=leaders.slice();}
        const aim = Math.atan2(Math.sin(cand.aim), Math.cos(cand.aim)), p = quant(cand.ci, cand.p);
        const id = cand.ci + '|' + aim.toFixed(6) + '|' + p.toFixed(6);
        if (!seen.has(id)) {
          seen.add(id);
          const so = swipeOpt(buildSwipe(cand.ci, p, pureStyle(cand.ci)), cand.ci, c.lie);
          if (!so.mishap) {
            const out = labTrace(labSnapshot(c), cand.ci, aim, so.power, so.opt);
            totals.tested++;
            if (out.res === 'green' || out.res === 'cup') totals.green++;
            if (out.res === 'cup') totals.cup++;
            if (out.res === 'water' || out.res === 'ob') totals.hazard++;
            if (out.tree) totals.tree++;
            for (const ev of out.events) events.add(ev);
            const entry = { ci: cand.ci, aim, p, so, out, score: labRank(out) };
            labAddAnalytics(analytics,c,entry,1);
            if(out.remaining!=null && (!closest || out.remaining<closest.out.remaining))closest=entry;
            if(twoShot)labKeepRouteSeed(routeSeeds,entry);
            if (!best || entry.score < best.score) {best=entry;history.confidence=null;}
            leaders.push(entry); leaders.sort((a,b) => a.score - b.score); if (leaders.length > 8) leaders.pop();
            if (out.res === 'cup' && !priorSuccess) { history.terminal='a simulated ace'; report('Stopped early: simulated ace found. Run again to explore more.'); return; }
          }
        } else history.duplicates++;
        if (performance.now() - lastYield >= 30 || attempt % 20 === 0) {
          report(); await sleep(0); lastYield = performance.now();
        }
      }
      if(twoShot && routeSeeds.length && !cancelled()) {
        const starts=routeSeeds.map((seed,index)=>{
          const first=seed.entry, landing=first.out.landing;
          const next={...c,x:landing.x,z:landing.z,n:c.n+1,lie:sim.lieAt(c.H,landing.x,landing.z)};
          const clubs=CL.map((club,i)=>i).filter(i=>next.lie==='green'?!!CL[i].putter:(!CL[i].putter||sim.distPinAt(next.H,next.x,next.z)<25));
          const routeKey=JSON.stringify([next.x,next.z,next.n,next.lie]);
          let saved=history.starts.get(routeKey);
          if(!saved&&clubs.length){const id='Route '+(history.starts.size+1);saved={id,seen:new Set(),cursor:0};history.starts.set(routeKey,saved);analytics.routes.set(id,{id,first:labShotRecord(c,first.ci,first.aim,first.p,first.so,first.out),tested:0,green:0,cup:0,tree:0,hazard:0,closest:null});}
          return {first,next,clubs,saved,id:saved?.id};
        }).filter(x=>x.clubs.length);
        const secondBudget=budget-(totals.tested-initialFirst);
        for(let j=0;starts.length && j<secondBudget*16 && secondTested-initialSecond<secondBudget;j++) {
          if(cancelled()){report('Stopped: cancelled or course changed.');return;}
          const start=starts[history.secondCursor++%starts.length], cand=labNextCandidate(start.saved.cursor++,start.next,start.clubs);
          const aim=Math.atan2(Math.sin(cand.aim),Math.cos(cand.aim)),p=quant(cand.ci,cand.p),id=cand.ci+'|'+aim.toFixed(6)+'|'+p.toFixed(6);
          if(!start.saved.seen.has(id)) {
            start.saved.seen.add(id);
            const so=swipeOpt(buildSwipe(cand.ci,p,pureStyle(cand.ci)),cand.ci,start.next.lie);
            if(!so.mishap){
              const out=labTrace(labSnapshot(start.next),cand.ci,aim,so.power,so.opt);
              secondTested++;
              if(out.res==='cup')secondCups++;
              if(out.res==='green'||out.res==='cup')secondGreens++;
              if(out.tree)secondTrees++;
              if(labHazard(out))secondHazards++;
              for(const ev of out.events)events.add(ev);
              const score=labRank(out)+ (out.res==='cup'?(out.tree?10000:0):labSurfacePenalty(out)) + (out.penalty||0)*100000;
              const candidate={first:start.first,context:start.next,second:{ci:cand.ci,aim,p,so,out},score};
              labAddAnalytics(analytics,start.next,candidate.second,2,start.id);
              if(!bestRoute||score<bestRoute.score)bestRoute=candidate;
              if(out.res==='cup'&&!out.tree&&!labHazard(out)&&!(out.penalty>0)&&!priorSuccess){history.terminal='a clean simulated two-shot hole-out';report('Stopped early: clean simulated two-shot hole-out found. Run again to explore more.');return;}
            }
          } else history.duplicates++;
          if(performance.now()-lastYield>=30||j%20===0){report('Testing second shots…');await sleep(0);lastYield=performance.now();}
        }
      }
      report(cancelled()?'Stopped: cancelled or course changed.':twoShot&&!routeSeeds.length?'No eligible first-shot landing for route test.':totals.tested+secondTested-initialTotal===budget?'Batch complete. Run again to continue.':'Search exhausted unique candidates before budget.');
    } catch (e) { result.textContent = 'Trajectory search unavailable: ' + (e && e.message ? e.message : e); }
    finally { if(lab.exportData&&lab.analytics)lab.exportData.analytics=labAnalyticsSummary(lab.analytics); lab.running = false; paint(); }
  }
  // Animate only the Lab's own canvas, with no game input or state writes.
  const labEase=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  function labPreviewFrame(sample,elapsed,inputAim) {
    const aimMs=450,backMs=sample.sty.tb,downMs=backMs/sample.sty.ratio,t=elapsed-aimMs;
    const turn=Math.atan2(Math.sin(sample.aim-inputAim),Math.cos(sample.aim-inputAim));
    const phase=t<0?'Aiming':t<backMs?'Pulling back':t<backMs+downMs?'Releasing':'Released';
    const pull=t<0?0:t<backMs?labEase(t/backMs):t<backMs+downMs?1-labEase((t-backMs)/downMs):0;
    return {phase,aimOffset:turn*labEase(elapsed/aimMs),power:sample.p*pull,done:t>=backMs+downMs};
  }
  function drawLabPreview(canvas,frame,sample) {
    const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,cx=w*.50,top=46,base=93,reach=105;
    g.clearRect(0,0,w,h);g.fillStyle='#14261e';g.fillRect(0,0,w,h);
    g.font='12px system-ui';g.fillStyle='#c3d6c8';g.fillText('Aim offset '+(frame.aimOffset*180/Math.PI).toFixed(2)+'°',12,17);
    g.strokeStyle='#779284';g.lineWidth=2;g.beginPath();g.moveTo(cx,top+16);g.lineTo(cx,top-16);g.stroke();
    const a=frame.aimOffset;g.strokeStyle='#ffcc00';g.lineWidth=3;g.beginPath();g.moveTo(cx,top+16);g.lineTo(cx+Math.sin(a)*34,top+16-Math.cos(a)*34);g.stroke();
    g.strokeStyle='#51695a';g.lineWidth=4;g.beginPath();g.moveTo(cx,base);g.lineTo(cx,base+reach*1.12);g.stroke();
    const target=base+reach*sample.p;g.strokeStyle='#86d9aa';g.setLineDash([5,4]);g.beginPath();g.moveTo(cx-40,target);g.lineTo(cx+40,target);g.stroke();g.setLineDash([]);
    const y=base+reach*frame.power;g.strokeStyle='#ffcc00';g.lineWidth=4;g.beginPath();g.moveTo(cx,base);g.lineTo(cx,y);g.stroke();
    g.fillStyle='#ffcc00';g.beginPath();g.arc(cx,y,8,0,Math.PI*2);g.fill();
    g.font='12px system-ui';g.fillStyle='#e8f3ea';g.fillText('Pull '+Math.round(frame.power*100)+'%',12,h-12);g.fillText('Target '+Math.round(sample.p*100)+'%',w-100,h-12);
  }
  async function playLabPreview(sample,inputAim,cancelled) {
    const canvas=q('[data-v=labGesture]'),note=q('[data-v=labGestureNote]');
    canvas.hidden=false;note.hidden=false;
    const started=performance.now();
    for(;;){
      if(cancelled()){note.textContent='Preview stopped.';return false;}
      const frame=labPreviewFrame(sample,performance.now()-started,inputAim);
      drawLabPreview(canvas,frame,sample);note.textContent=frame.phase+' · simulated gesture';
      if(frame.done)return true;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
  }
  async function runLab(preview=false) {
    if (lab.running || busy || ST.mode !== 'address' || S.tab !== 'lab') return;
    const result = q('[data-v=labResult]');
    clearLabExport(); lab.running = true; const epoch = ++lab.epoch;
    try {
      const raw = ctx(), c = labSnapshot(raw), analytics=lab.analytics=newLabAnalytics(c,'fixed-shot');
      const input = { ci: ST.club, aim: ST.aim, power: clamp(lab.power / 100, .035, 1.12) };
      const model=lab.humanModel,misses=model==='classic',count=preview?1:lab.count,warm=clamp(Number(S.warm)||0,0,5000);
      const profile=model==='human2'?labHumanProfile(lab.skill):null;
      const initialKey=posKey(), initialHole=T.hole(), initialWidth=innerWidth,initialHeight=innerHeight;
      const cancelled=()=>epoch!==lab.epoch||S.tab!=='lab'||host.style.display==='none'||ST.mode!=='address'||posKey()!==initialKey||T.hole()!==initialHole||innerWidth!==initialWidth||innerHeight!==initialHeight;
      const totals = { cup: 0, hazard: 0, mishap: 0, sum: 0, valid: 0 }; let closest=null,best=null;
      const label = 'Course ' + c.day + ' · ' + (CL[input.ci].s || 'club') + ' · ' + Math.round(input.power * 100) + '% · ' + (model==='human2'?'Human 2.0 · '+lab.skill:model==='classic'?'Human Classic':'Ideal');
      paint();
      for (let i = 0; i < count; i++) {
        if(cancelled())return;
        const prepared=model==='human2'?labHumanShot(c,input,profile,i):null;
        if(preview&&prepared&&!(await playLabPreview(prepared,input.aim,cancelled)))return;
        if(cancelled())return;
        const trial=labTrial(labSnapshot(c),input,misses,i,warm,model,profile,prepared);
        if(preview&&prepared)q('[data-v=labGestureNote]').textContent='Simulated result: '+trial.result+(trial.remaining==null?'':' · '+trial.remaining.toFixed(1)+' yd left');
        labAddAnalytics(analytics,trial.context,trial.entry,1);
        if(trial.remaining!=null){const rec=labShotRecord(trial.context,trial.entry.ci,trial.entry.aim,trial.entry.p,trial.entry.so,trial.entry.out);if(!closest||rec.remainingYards<closest.remainingYards)closest=rec;if(!best||labRank(trial.entry.out)<best.rank)best={rank:labRank(trial.entry.out),shot:rec};}
        if (trial.result === 'cup') totals.cup++;
        if (trial.result === 'water' || trial.result === 'ob') totals.hazard++;
        if (trial.result === 'mishap') totals.mishap++;
        if (trial.remaining != null) { totals.valid++; totals.sum += trial.remaining; }
        result.textContent = label + '\n' + (i + 1) + '/' + count + ' simulated · Holed: ' + totals.cup + ' · Water/OB: ' + totals.hazard + ' · Mishaps: ' + totals.mishap + '\nAverage distance left: ' + (totals.valid ? (totals.sum / totals.valid).toFixed(1) + ' yd' : 'n/a');
        lab.exportData={version:'2.1-beta',mode:'fixed-shot',simulationOnly:true,course:c.day,hole:c.hi+1,budget:count,totals:{...totals,tested:i+1},misses:model!=='ideal',humanModel:model,humanSkill:model==='human2'?lab.skill:null,closestShot:closest,bestRankedShot:best?.shot||null,status:i+1===count?'Search complete.':'Partial result'};
        if (i % 2 === 0) await sleep(0);
      }
    } catch(e) { result.textContent = 'Simulation unavailable: ' + (e && e.message ? e.message : e); }
    finally { if(lab.exportData&&lab.analytics)lab.exportData.analytics=labAnalyticsSummary(lab.analytics); lab.running = false; paint(); }
  }

  /* ---------- UI (shadow DOM so the game's CSS can't touch it) ---------- */
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483000;top:0;left:0;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' +
    '*{box-sizing:border-box;font-family:-apple-system,system-ui,sans-serif}' +
    '.wrap{position:relative;z-index:2}.card{width:min(268px,calc(100vw - 16px));max-height:var(--panel-height,calc(100vh - 24px));display:flex;flex-direction:column;overflow:hidden;overscroll-behavior:contain;background:rgba(15,25,21,.97);color:#f2f5ef;border:1px solid #43534a;border-radius:16px;padding:12px;box-shadow:0 8px 28px #0006;font-size:13px;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}' +
    '.panel-body{min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:#71897a transparent;padding-right:3px}.hd,.tabs{flex-shrink:0}.hd{display:flex;align-items:center;gap:6px;margin-bottom:12px;touch-action:none;cursor:move}.brand{flex:1;min-width:0}.brand b{display:block;font-size:15px;letter-spacing:-.3px}.brand span{display:block;color:#aab9af;font-size:10px;margin-top:2px}.hd button{width:34px;height:36px;padding:0;font-size:18px}' +
    'button{font:inherit;color:inherit;background:#293a31;border:1px solid transparent;border-radius:9px;padding:7px 10px;min-height:36px;touch-action:manipulation}button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffcc00;outline-offset:2px}' +
    'button:active{filter:brightness(1.3)}.big{width:100%;background:#ffcc00;color:#1b1b1b;font-weight:700;font-size:14px;min-height:40px;margin-top:6px}.big[disabled]{opacity:.5}' +
    '.tabs{display:flex;gap:3px;margin-bottom:12px;padding:3px;background:#0d1712;border-radius:10px}.tabs button{flex:1;padding:6px 0;background:transparent;color:#becbc3}.tabs button.on{background:#374c40;color:#fff;font-weight:700;border-color:#597366}' +
    '.pane{display:none}.pane.on{display:block}.row{display:flex;align-items:center;gap:8px;margin:7px 0;min-height:30px}.row input[type=range]{flex:1;min-width:0;accent-color:#ffcc00}.row input[type=checkbox]{flex:none;margin:0 2px 0 0}.row:has(input:disabled){opacity:.55}.mode-title{font-size:14px;font-weight:700;margin:2px 0 4px}' +
    'input[type=checkbox]{width:20px;height:20px;accent-color:#ffcc00}input[type=number]{width:64px;font:inherit;padding:4px;border-radius:6px;border:0}' +
    '.small{font-size:11.5px;color:#b9c8be;line-height:1.4}.hum{border-top:1px solid #384a40;margin-top:12px;padding-top:6px}.hum summary{cursor:pointer;font-weight:600;color:#d5e2d9;padding:7px 0;min-height:34px}.advanced-body{padding:2px 0 0}.warm-row{flex-wrap:wrap;gap:5px}.warm-row input{max-width:62px}.warm-row button{min-height:32px;font-size:11px}.hum .small{margin:4px 0}' +
    '.tag{font-size:10.5px;padding:2px 6px;border-radius:6px;background:#3b463e}.tag.ok{background:#2f6b3a}.tag.off{background:#6b3a2f}' +
    '[data-v=labSkillRow][hidden],[data-v=labHumanInfo][hidden],[data-a=labPreview][hidden],[data-v=labGesture][hidden],[data-v=labGestureNote][hidden]{display:none!important}.rec{margin:6px 0;padding:7px 8px;border-radius:9px;background:#24302a;font-size:12.5px;line-height:1.35;min-height:34px}' +
    '.st{margin-top:10px;font-size:11px;line-height:1.4;color:#b8c8bc;background:#0d1712;padding:8px 9px;border-radius:9px;overflow-wrap:anywhere;max-height:72px;overflow:auto}' +
    '.pill{display:none;background:rgba(15,25,21,.94);color:#f7f9f4;font-weight:700;border:1px solid #617467;border-radius:20px;padding:8px 12px;min-height:40px;box-shadow:0 4px 14px #0005}.pill small{font-weight:400;color:#b8c8bc;margin-left:5px}' +
    '.mini .card{display:none}.mini .pill{display:block}' +
    '.coach{position:fixed;inset:0;z-index:1;pointer-events:none;display:none;color:#fff;font-size:13px}' +
    '.coach.on{display:block}.coach-note{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 130px);width:min(260px,calc(100vw - 112px));background:rgba(12,22,16,.92);border:1px solid #526257;border-radius:12px;text-align:center;padding:8px 10px;line-height:1.3}.coach-note b{display:block;font-size:14px;color:#f5f8ef}.coach-note span{display:block;font-size:11px;margin-top:4px;color:#e5ede0}' +
    '.quick{position:absolute;right:max(8px,env(safe-area-inset-right));top:54%;width:86px;min-height:48px;padding:8px 5px;font-weight:700;background:#ffcc00;color:#192014;border-radius:12px;box-shadow:0 3px 12px #0005;pointer-events:auto;touch-action:manipulation}.quick:disabled{opacity:.65;pointer-events:none}.quick[hidden]{display:none}.quick.is-set{background:#223d2d;color:#b7f3c8;border:1px solid #6a9b7a}' +
    '.meter{position:absolute;left:max(6px,env(safe-area-inset-left));top:39%;background:rgba(12,22,16,.9);border-radius:9px;width:50px;display:flex;flex-direction:column;align-items:center;padding:7px 4px;gap:4px;font-size:10px;font-weight:700;font-variant-numeric:tabular-nums}.meter-track{height:clamp(84px,23vh,200px);width:14px;position:relative;background:#4c5b50;border-radius:7px}.meter-fill{position:absolute;bottom:0;left:0;right:0;background:#ffcc00;border-radius:7px;max-height:100%}.meter-mark{position:absolute;left:-5px;right:-5px;height:3px;background:#65f18a;border-radius:2px;transform:translateY(50%)}.meter-mark[hidden]{display:none}.meter-value{font-size:11px}.meter-target{font-size:9px;color:#85f4a0}.meter.hit .meter-fill{background:#65f18a}' +
    '@media(max-height:480px){.meter{top:30%}.meter-track{height:clamp(55px,20vh,100px)}.coach-note{bottom:90px}.quick{top:44%}}' +
    '.good{color:#4ee07a}.bad{color:#ff8a6b}.lab-viewer[hidden]{display:none}.lab-viewer{position:fixed;inset:8px;z-index:10;background:#12251f;color:#edf5ee;border:1px solid #547061;border-radius:14px;padding:12px;display:flex;flex-direction:column;max-width:900px;margin:auto;box-shadow:0 0 0 100vmax #000a;font-size:13px}.lab-viewer-head{display:flex;align-items:center;justify-content:space-between;flex-shrink:0}.lab-viewer-body{overflow:auto;min-height:0;touch-action:pan-y;overscroll-behavior:contain;-webkit-overflow-scrolling:touch} .lab-viewer canvas{width:100%;height:auto;display:block;border-radius:8px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab}.map-controls{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0}.map-controls button{min-width:38px}.map-controls input{max-width:110px;accent-color:#ffcc00}.lab-filters,.lab-downloads{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;align-items:center}.lab-filters select{max-width:100%;font:inherit}.lab-viewer pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px system-ui;background:#20372b;padding:8px;border-radius:8px}' +
    '</style>' +
    '<div class=wrap><div class=card>' +
    '<div class=hd data-drag><div class=brand><b>Swingle Bot</b><span>v2.1 beta</span></div><button data-a=min aria-label="Minimize panel">−</button><button data-a=close aria-label="Close bot">×</button></div>' +
    '<div class=tabs><button data-t=auto>Auto</button><button data-t=assist>Assist</button><button data-t=train>Caddie</button><button data-t=lab>Lab</button></div>' +
    '<div class=panel-body tabindex=0 aria-label="Scrollable Swingle settings">' +
    '<div class=pane data-p=auto><div class=mode-title>Automatic play</div><div class=small>Choose a shot or play the round.</div><button class=big data-a=play>Play shot</button><label class=row><input type=checkbox data-k=autoplay> Auto-play round</label></div>' +
    '<div class=pane data-p=assist><div class=mode-title>Swing assist</div><div class=small>Choose your club and aim first.</div><label class=row><input type=checkbox data-k=autopow> Auto power</label><div class=row><input type=range min=3 max=112 step=0.1 data-k=pow><span data-v=pow></span></div><button class=big data-a=swing>Swing</button></div>' +
    '<div class=pane data-p=train><div class=mode-title>Manual swing coach</div><label class=row><input type=checkbox data-k=train> Caddie overlay</label><div data-v=caddieDetails hidden><div class=rec data-v=rec></div><button class=big data-a=setup>Set club &amp; aim</button><div class=small>Minimize the panel to use the on-screen coach.</div></div></div>' +
    '<div class=pane data-p=lab><div class=mode-title>Practice Lab</div><div class=small>Uses the current course, ball position, club and aim. Simulates only; no live shots or scores.</div><label class=row>Shot model <select data-lab=humanModel><option value=ideal>Ideal</option><option value=classic>Human Classic</option><option value=human2>Human 2.0</option></select></label><label class=row data-v=labSkillRow hidden>Skill <select data-lab=skill><option value=beginner>Beginner</option><option value=casual>Casual</option><option value=experienced selected>Experienced</option><option value=expert>Expert</option></select></label><div class=small data-v=labHumanInfo hidden>Synthetic player with a consistent bias per test, correlated misses and difficulty-based variation. No live inputs.</div><label class=row>Power <input type=number min=4 max=112 step=1 data-lab=power value=80> %</label><label class=row>Shots <select data-lab=count><option value=10>10</option><option value=50>50</option><option value=100>100</option></select></label><button class=big data-a=labRun>Run fixed-shot test</button><button class=big data-a=labPreview hidden>Preview &amp; simulate one shot</button><canvas data-v=labGesture width=236 height=232 hidden aria-label="Simulated swing gesture" style="width:100%;height:auto;margin-top:6px;border-radius:8px"></canvas><div data-v=labGestureNote class=small hidden aria-live=polite></div><div class=mode-title style="margin-top:12px">Trajectory search</div><div class=small>Scan clubs, angles and power. Fixed shot seed, no practice misses. Stops if a simulated ace is found.</div><label class=row>Budget <select data-lab=searchBudget><option value=500>500</option><option value=2000 selected>2,000</option><option value=5000>5,000</option><option value=15000>15,000</option><option value=50000>50,000</option><option value=100000>100,000</option></select></label><div class=small>Large searches may be slow on phones. You can stop a running search.</div><button class=big data-a=labSearch>Search / continue trajectories</button><button class=big data-a=labRoute>Test / continue two-shot strategy</button><button class=big data-a=labRefine>Refine remembered shots (Lab)</button><button class=big data-a=labConfidence>Confidence test (100 simulations)</button><div class=small>Refinement continues the last matching search. Confidence checks the best first shot with alternate simulated seeds; it does not replace the best result.</div><button class=big data-a=labResetHistory>Reset search history</button><div class=small>Each batch remembers prior candidates and results on this page. Reloading clears history. Separate course, position or mode starts a new history.</div><div class=small>Two-shot test splits the budget between first-shot landings and follow-up shots.</div><button data-a=labStop hidden>Stop simulation</button><div class=rec data-v=labResult style="white-space:pre-line">Ready. Choose your club and aim in the game.</div><button class=big data-a=labCopy disabled>Copy Results</button><button class=big data-a=labView disabled>Open Results Viewer</button><textarea data-v=labExport hidden readonly aria-label="Simulation report" style="width:100%;min-height:110px;font-size:12px"></textarea></div>' +
    '<details class=hum><summary>Advanced settings</summary><div class=advanced-body><label class=row><input type=checkbox data-k=human> Human mode (Classic) <span class=tag data-v=humtag></span></label><label class=row><input type=checkbox data-k=deep> Precision search (slower)</label><label class=row><input type=checkbox data-k=practiceErrors> Practice misses</label><div data-v=warmDetails hidden><div class="small">Past courses only.</div><div class="row small warm-row">Warm-up <input type=number min=0 max=5000 step=10 data-k=warm aria-label="Warm-up shots"> <span data-v=warmn></span> <button data-a=reset>Reset</button></div></div><div class=small>Use automation only where allowed.</div></div></details>' +
    '<div class=st data-v=status>Ready</div></div></div>' +
    '<button class=pill data-a=max>Swingle <small data-v=pillMode>Menu</small></button></div>' +
    '<div class=lab-viewer data-v=labViewer hidden><div class=lab-viewer-head><b>Practice Lab Results</b><button data-a=labViewClose>Close ×</button></div><div class=lab-viewer-body><div class=lab-filters><label>Map <select data-v=mapBase><option value=course>Course map</option><option value=coordinates>Coordinates</option></select></label><label>Filter <select data-v=mapFilter><option value=all>All landings</option><option value=safe>No reported hazards</option><option value=tree>Tree-hit landings</option><option value=hazard>Water/OB landings</option><option value=collision>Collision samples</option><option value=routes>Route seed locations</option></select></label><label>Stage <select data-v=mapStage><option value=all>All</option><option value=1>First</option><option value=2>Second</option></select></label><label>View <select data-v=mapStyle><option value=heat>Heat map</option><option value=dots>Scatter</option></select></label></div><div class=map-controls><button data-a=mapMinus aria-label="Zoom out">−</button><b data-v=mapZoom>1.00×</b><button data-a=mapPlus aria-label="Zoom in">+</button><button data-a=mapFit>Fit hole</button><button data-a=mapReset>Fit all</button><label>Overlay <input type=range min=0 max=100 value=65 data-v=mapOpacity></label></div><div class=small>Pinch or use +/− to zoom. Drag on the map to move around. Swipe outside the map to scroll.</div><canvas width=760 height=620 data-v=mapCanvas></canvas><div class=small><span data-v=mapTerrainStatus></span> Course colors: light green = green, medium green = fairway, dark green = rough, tan = sand, blue = water, gray = OB. Dotted route lines connect settled positions, not flight paths. Heat colors: blue = fewer, red = more. Scatter: teal = landing, orange = tree, red = water/OB.</div><div class=lab-downloads><button data-a=labPNG>Download PNG</button><button data-a=labJSON>Download JSON</button><button data-a=labCSV>Download CSV</button></div><div data-v=downloadStatus class=small></div><pre data-v=mapStats></pre><b>Route comparison</b><pre data-v=routeStats></pre></div></div>' +
    '<div class=coach data-v=coach><div class=meter><span>POWER</span><div class=meter-track><i class=meter-fill></i><u class=meter-mark hidden></u></div><span class=meter-value>0%</span><span class=meter-target>--</span></div><button class=quick data-a=setupQuick hidden>Set club &amp; aim</button><div class=coach-note aria-live=polite><b></b><span></span></div></div>';
  document.body.appendChild(host);
  const q = s => root.querySelector(s), qa = s => [...root.querySelectorAll(s)];
  const wrap = q('.wrap'), coach = q('[data-v=coach]'), quick = q('[data-a=setupQuick]'), meter = q('.meter'), fill = q('.meter-fill'), mark = q('.meter-mark'), meterValue = q('.meter-value'), meterTarget = q('.meter-target'), noteTitle = q('.coach-note b'), noteDetail = q('.coach-note span');
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'keydown', 'keyup', 'click', 'wheel']) host.addEventListener(t, e => e.stopPropagation());
  const panelBounds = (x, y, w, h, vw, vh) => [clamp(x, 4, Math.max(4, vw - w - 4)), clamp(y, 4, Math.max(4, vh - h - 4))];
  const visibleViewport = () => {
    const v = window.visualViewport;
    return v ? { x: v.offsetLeft, y: v.offsetTop, w: v.width, h: v.height } : { x: 0, y: 0, w: innerWidth, h: innerHeight };
  };
  const place = () => {
    const v = visibleViewport(), maxH = Math.max(96, Math.floor(v.h - 24));
    const viewer=q('[data-v=labViewer]');viewer.style.top=(v.y+8)+'px';viewer.style.left=(v.x+8)+'px';viewer.style.right='auto';viewer.style.bottom='auto';viewer.style.width=Math.max(120,Math.min(900,v.w-16))+'px';viewer.style.height=Math.max(100,v.h-16)+'px';
    host.style.setProperty('--panel-height', maxH + 'px');
    const r = wrap.getBoundingClientRect(), x = S.x == null ? 8 : S.x, y = S.y == null ? 118 : S.y;
    const [left, top] = panelBounds(x - v.x, y - v.y, Math.max(60, r.width), Math.max(40, r.height), v.w, v.h);
    host.style.left = (left + v.x) + 'px'; host.style.top = (top + v.y) + 'px';
  };
  // iOS game canvases may suppress page-level gestures. Scroll only the
  // settings body on vertical touch drags, without forwarding game input.
  const panelBody = q('.panel-body');
  const viewerBody=q('.lab-viewer-body'); let viewerTouch=null;
  const mapCanvas=q('[data-v=mapCanvas]'),mapPointers=new Map();let mapFrame=0,mapFinish=0;
  const mapPoint=e=>{const r=mapCanvas.getBoundingClientRect();return {x:(e.clientX-r.left)*mapCanvas.width/r.width,y:(e.clientY-r.top)*mapCanvas.height/r.height};};
  const scheduleMap=()=>{if(!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;if(!q('[data-v=labViewer]').hidden)updateLabViewer(true,true);});clearTimeout(mapFinish);mapFinish=setTimeout(()=>{if(!q('[data-v=labViewer]').hidden)updateLabViewer();},150);};
  mapCanvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;mapPointers.set(e.pointerId,mapPoint(e));try{mapCanvas.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();});
  mapCanvas.addEventListener('pointermove',e=>{if(!mapPointers.has(e.pointerId))return;const old=mapPointers.get(e.pointerId),next=mapPoint(e),other=[...mapPointers.entries()].find(([id])=>id!==e.pointerId)?.[1];if(other){const oldDist=Math.hypot(old.x-other.x,old.y-other.y),newDist=Math.hypot(next.x-other.x,next.y-other.y);if(oldDist>1)zoomMapAt(newDist/oldDist,(old.x+other.x)/2,(old.y+other.y)/2,mapCanvas.width,mapCanvas.height);mapCamera.dx+=(next.x-old.x)/2;mapCamera.dy+=(next.y-old.y)/2;}else{mapCamera.dx+=next.x-old.x;mapCamera.dy+=next.y-old.y;}mapPointers.set(e.pointerId,next);scheduleMap();e.preventDefault();});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])mapCanvas.addEventListener(event,e=>{mapPointers.delete(e.pointerId);scheduleMap();});
  mapCanvas.addEventListener('wheel',e=>{e.preventDefault();const p=mapPoint(e);zoomMapAt(Math.exp(-e.deltaY*.002),p.x,p.y,mapCanvas.width,mapCanvas.height);scheduleMap();},{passive:false});
  viewerBody.addEventListener('touchstart',e=>{if(e.touches.length!==1||e.target.closest('input,select,textarea,canvas')){viewerTouch=null;return;}const t=e.touches[0];viewerTouch={id:t.identifier,x:t.clientX,y:t.clientY,top:viewerBody.scrollTop,dragging:false};},{passive:true});
  viewerBody.addEventListener('touchmove',e=>{const v=viewerTouch;if(!v||e.touches.length!==1||viewerBody.scrollHeight<=viewerBody.clientHeight)return;const t=e.touches[0];if(t.identifier!==v.id)return;const dy=t.clientY-v.y,dx=t.clientX-v.x;if(!v.dragging&&Math.abs(dy)<Math.max(6,Math.abs(dx)))return;v.dragging=true;if(e.cancelable){e.preventDefault();viewerBody.scrollTop=v.top-dy;}},{passive:false});
  for(const type of ['touchend','touchcancel'])viewerBody.addEventListener(type,()=>{viewerTouch=null;},{passive:true});
  let scrollTouch = null;
  panelBody.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input,select,textarea')) { scrollTouch = null; return; }
    const t = e.touches[0];
    scrollTouch = { id: t.identifier, x: t.clientX, y: t.clientY, top: panelBody.scrollTop, dragging: false };
  }, { passive: true });
  panelBody.addEventListener('touchmove', e => {
    const s = scrollTouch;
    if (!s || e.touches.length !== 1 || panelBody.scrollHeight <= panelBody.clientHeight) return;
    const t = Array.from(e.touches).find(p => p.identifier === s.id);
    if (!t) return;
    const dy = t.clientY - s.y, dx = t.clientX - s.x;
    if (!s.dragging && Math.abs(dy) < Math.max(6, Math.abs(dx))) return;
    s.dragging = true;
    if (e.cancelable) { e.preventDefault(); panelBody.scrollTop = s.top - dy; }
  }, { passive: false });
  for (const type of ['touchend','touchcancel']) panelBody.addEventListener(type, () => { scrollTouch = null; }, { passive: true });
  panelBody.addEventListener('wheel', e => { if (panelBody.scrollHeight > panelBody.clientHeight && e.cancelable) { e.preventDefault(); panelBody.scrollTop += e.deltaY; } }, { passive: false });
  function status(t) { q('[data-v=status]').textContent = t; }
  function paint() {
    wrap.classList.toggle('mini', !!S.min);
    qa('[data-t]').forEach(b => { const on = b.dataset.t === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    q('[data-v=pillMode]').textContent = S.tab === 'lab' ? 'Lab' : S.tab === 'train' ? 'Caddie' : S.tab === 'assist' ? 'Assist' : 'Auto';
    q('[data-v=caddieDetails]').hidden = !S.train;
    q('[data-v=warmDetails]').hidden = !S.human || !S.practiceErrors;
    qa('[data-p]').forEach(p => p.classList.toggle('on', p.dataset.p === S.tab));
    qa('[data-k]').forEach(i => { const k = i.dataset.k; if (i.type === 'checkbox') i.checked = !!S[k]; else if (root.activeElement !== i) i.value = S[k]; });
    q('[data-v=pow]').textContent = (+S.pow).toFixed(1) + '%';
    q('[data-k=pow]').disabled = !!S.autopow;
    qa('.big').forEach(b => { b.disabled = busy; });
    const past = isPast(), tag = q('[data-v=humtag]');
    tag.textContent = S.human ? 'on' : 'off';
    tag.className = 'tag' + (S.human ? ' ok' : '');
    q('[data-k=warm]').disabled = !S.practiceErrors || !S.human || !past;
    q('[data-k=practiceErrors]').disabled = !S.human || !past;
    const N = +S.warm || 0, n = warmN();
    q('[data-v=warmn]').textContent = n >= N ? 'done (' + n + ')' : n + '/' + N;
    const fresh = tr.rec && tr.rKey === posKey();
    q('[data-v=rec]').textContent = !S.train ? 'Turn the overlay on and stand over the ball.' : fresh ? recText(tr.rec) : ST.mode === 'address' ? 'Reading the shot… ' + (tr.prog || '') : 'Waiting for your next shot';
    q('[data-a=setup]').disabled = busy || !S.train || !fresh || ST.mode !== 'address';
    q('[data-a=labRun]').disabled = busy || lab.running || ST.mode !== 'address';
    const human2=lab.humanModel==='human2';
    q('[data-v=labSkillRow]').hidden=!human2;q('[data-v=labHumanInfo]').hidden=!human2;
    q('[data-a=labPreview]').hidden=!human2;q('[data-a=labPreview]').disabled=busy||lab.running||ST.mode!=='address';
    q('[data-a=labSearch]').disabled = busy || lab.running || ST.mode !== 'address';
    q('[data-a=labResetHistory]').disabled = lab.running;
    q('[data-a=labRefine]').disabled=busy||lab.running||ST.mode!=='address'||!lab.histories.size;
    q('[data-a=labConfidence]').disabled=busy||lab.running||ST.mode!=='address'||!lab.histories.size;
    q('[data-a=labRoute]').disabled = busy || lab.running || ST.mode !== 'address';
    q('[data-a=labCopy]').disabled = !lab.exportData || lab.running;
    q('[data-a=labView]').disabled = !lab.analytics || !lab.analytics.rows.length || lab.running;
    q('[data-a=labStop]').hidden = !lab.running;
    qa('[data-lab]').forEach(i => { i.disabled = lab.running; });
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) { panelBody.scrollTop = 0; if (b.dataset.t !== 'lab') lab.epoch++; shotEpoch++; if (b.dataset.t !== 'train') { tr.sw = null; coach.classList.remove('on'); } S.tab = b.dataset.t; if (S.tab === 'train' || S.tab === 'lab') S.autoplay = false; save(); paint(); return; }
    const a = b.dataset.a;
    if (a === 'labRun') runLab();
    else if (a === 'labPreview') runLab(true);
    else if (a === 'labSearch') runLabSearch();
    else if (a === 'labResetHistory') resetLabHistory();
    else if (a === 'labRefine') runLabSearch(lab.lastSearchMode,true);
    else if (a === 'labConfidence') runLabConfidence();
    else if (a === 'labRoute') runLabSearch(true);
    else if (a === 'labCopy') copyLabResults();
    else if (a === 'labView') showLabViewer();
    else if (a === 'labViewClose') {mapPointers.clear();q('[data-v=labViewer]').hidden=true;}
    else if(a==='mapPlus'||a==='mapMinus'){zoomMapAt(a==='mapPlus'?1.4:1/1.4,mapCanvas.width/2,(72+mapCanvas.height-64)/2,mapCanvas.width,mapCanvas.height);updateLabViewer();}
    else if(a==='mapFit'||a==='mapReset'){resetMapCamera(a==='mapFit'?'hole':'all');updateLabViewer();}
    else if (a === 'labPNG') downloadLabFile('png');
    else if (a === 'labJSON') downloadLabFile('json');
    else if (a === 'labCSV') downloadLabFile('csv');
    else if (a === 'labStop') { lab.epoch++; q('[data-v=labResult]').textContent += '\nStopped.'; }
    else if (a === 'play') shoot('auto');
    else if (a === 'swing') shoot('assist');
    else if (a === 'setup' || a === 'setupQuick') setupForMe();
    else if (a === 'min') { S.min = true; save(); paint(); place(); }
    else if (a === 'max') { S.min = false; save(); paint(); place(); }
    else if (a === 'close') { q('[data-v=labViewer]').hidden=true; lab.epoch++; shotEpoch++; S.autoplay = false; S.train = false; host.style.display = 'none'; }
    else if (a === 'reset') { store.set('hum_n', 0); paint(); }
  });
  root.addEventListener('input', e => {
    const i = e.target, k = i.dataset && i.dataset.k;
    if(i.dataset?.v==='mapOpacity'){mapCamera.opacity=clamp(Number(i.value)/100,0,1);scheduleMap();return;}
    if(['mapFilter','mapStage','mapStyle','mapBase'].includes(i.dataset?.v)){updateLabViewer();return;}
    const lk = i.dataset && i.dataset.lab;
    if (lk === 'humanModel') { if (['ideal','classic','human2'].includes(i.value)) lab.humanModel=i.value; q('[data-v=labGesture]').hidden=true;q('[data-v=labGestureNote]').hidden=true;paint();return; }
    if (lk === 'skill') { if (Object.prototype.hasOwnProperty.call(LAB_HUMAN_SKILLS,i.value)) lab.skill=i.value; q('[data-v=labGesture]').hidden=true;q('[data-v=labGestureNote]').hidden=true;return; }
    if (lk === 'power') { if (i.value !== '') lab.power = clamp(Number(i.value) || 80, 4, 112); return; }
    if (lk === 'count') { lab.count = [10,50,100].includes(+i.value) ? +i.value : 10; return; }
    if (lk === 'searchBudget') { lab.searchBudget = normalizeLabBudget(i.value); return; }
    if (!k) return;
    shotEpoch++;
    S[k] = i.type === 'checkbox' ? i.checked : +i.value;
    if (k === 'train' && !S.train) { tr.sw = null; coach.classList.remove('on'); }
    if (k === 'autoplay' && S.autoplay) S.tab = 'auto';
    save(); paint();
  });
  /* drag the panel by its header */
  { let d = null; const h = q('[data-drag]');
    h.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x: e.clientX, y: e.clientY, l: host.offsetLeft, t: host.offsetTop }; try { h.setPointerCapture(e.pointerId); } catch (er) {} });
    h.addEventListener('pointermove', e => { if (!d) return; S.x = d.l + e.clientX - d.x; S.y = d.t + e.clientY - d.y; place(); });
    h.addEventListener('pointerup', () => { if (d) { d = null; save(); } }); }
  addEventListener('resize', place);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', place); window.visualViewport.addEventListener('scroll', place); }
  if (typeof ResizeObserver === 'function') new ResizeObserver(place).observe(wrap);

  /* ---------- loops: auto-play, trainer HUD, status ---------- */
  let apSince = 0;
  setInterval(() => {
    paint();
    if (S.train && S.tab === 'train') trainerTarget();
    if (last && T.hole() && ctx().day === last.day && ctx().hi === last.hole && ST.log && ST.log[last.n] && ST.log[last.n].r && !last.done) {
      last.done = true; const L = ST.log[last.n], H = T.hole();
      status(q('[data-v=status]').textContent.split(' | ')[0] + ' | got: ' + fmt(H, { res: L.r, x: L.x, z: L.z, pen: 0 }));
    }
    if (!S.autoplay || S.tab === 'lab' || busy || host.style.display === 'none') { apSince = 0; return; }
    if (T.tut && T.tut().step) { const b = $('tSkip'); if (b) b.click(); return; }
    if (ST.mode === 'intro') { introTap(); return; }
    if (ST.mode === 'address') { if (!apSince) apSince = performance.now(); else if (performance.now() - apSince > 700) { apSince = 0; shoot('auto', true); } return; }
    apSince = 0;
    const nb = $('nextBtn'); if (ST.mode === 'done' && nb && nb.offsetParent) nb.click();
  }, 250);
  const caddieVisible = (enabled, tab, display, mode) => !!enabled && tab === 'train' && display !== 'none' && ['address', 'swipe', 'swing', 'flight', 'settle', 'done'].includes(mode);
  const coachLoop = () => {
    requestAnimationFrame(coachLoop);
    const on = caddieVisible(S.train, S.tab, host.style.display, ST.mode);
    coach.classList.toggle('on', on); if (!on) return;
    const s = tr.sw, putt = ST.club === PT, ideal = putt ? 2 : 3.2, L = backLen(putt);
    const r = tr.rec && tr.rKey === posKey() ? tr.rec : null;
    const matched = setupMatches(r);
    const tg = tr.target && tr.tKey === setKey() ? tr.target : matched ? r : null;
    const pw = s && s.phase !== 'pending' ? (s.maxY - s.y0) / L : ST.mode === 'address' ? 0 : tr.last ? tr.last.power : 0;
    const p = s ? s.goal : tg ? tg.p : null;
    quick.hidden = ST.mode !== 'address' || !!s;
    quick.disabled = busy || !r;
    const quickLabel = !r ? 'Finding shot…' : matched ? 'Club & aim set' : 'Set club & aim';
    if (quick.textContent !== quickLabel) quick.textContent = quickLabel;
    quick.classList.toggle('is-set', !!matched);
    fill.style.height = clamp(pw / 1.12 * 100, 0, 100) + '%';
    mark.hidden = p == null;
    if (p != null) mark.style.bottom = clamp(p / 1.12 * 100, 0, 100) + '%';
    meter.classList.toggle('hit', p != null && !!s && Math.abs(pw - p) <= .015);
    const value = Math.round(pw * 100) + '%', targetLabel = p == null ? 'Wait' : 'Goal ' + Math.round(p * 100) + '%';
    if (meterValue.textContent !== value) meterValue.textContent = value;
    if (meterTarget.textContent !== targetLabel) meterTarget.textContent = targetLabel;
    const nextButton = $('nextBtn'), next = !!(nextButton && nextButton.offsetParent && !nextButton.disabled && ST.mode !== 'address' && !s);
    const instruction = caddieInstruction(s && s.phase, pw, p, matched, !!r, ST.mode, tr.last, putt, s ? (performance.now() - s.tb0) / 1000 : 0, next);
    if (noteTitle.textContent !== instruction[0]) noteTitle.textContent = instruction[0];
    if (noteDetail.textContent !== instruction[1]) noteDetail.textContent = instruction[1];
  };
  requestAnimationFrame(coachLoop);

  W0.__swb = { open() { host.style.display = ''; S.min = false; paint(); place(); }, plan, simShot, ctx, swipeOpt, buildSwipe };
  paint(); place();
  status('Ready · ' + (isPast() ? 'past course' : "today's course"));
})();
