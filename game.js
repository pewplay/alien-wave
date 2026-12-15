// ================================================================
//  ALIEN WAVE — PewPlay
//  Una flotta aliena scende a zig-zag: abbattila prima che tocchi
//  terra. Scudi che si sgretolano, disco volante bonus, ondate.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;

  const GAME_ID = 'alien-wave';
  PP.id = GAME_ID;   // prefisso dei salvataggi già prima di PP.run
  const VW = 480, VH = 640;
  const ROWS = 5, COLS = 9;
  const KIND_COL = ['#ff4fa3', '#ffb000', '#ffb000', '#3ad6ff', '#3ad6ff'];
  const KIND_PTS = [40, 30, 20, 20, 10];

  // livelli: passo della flotta, probabilità e velocità delle bombe
  const LEVELS = ['Easy', 'Normal', 'Hard'];
  const DIFF = [
    { step: 1.25, bomb: -0.12, bombV: 0.85 },
    { step: 1, bomb: 0, bombV: 1 },
    { step: 0.85, bomb: 0.08, bombV: 1.12 },
  ];
  const LAST = { step: 0.95, bomb: 0.1, bombV: 1.05 };

  // colori che cambiano con il tema del sito (chiaro / scuro)
  const THEMES = {
    dark: {
      sky: ['#0d0b1f', '#16112f', '#221a4d'], sun: ['#ffcf5a', '#ffab4c', '#ff8650', '#ff5f6b'],
      hills: '#171233', ground: '#110d26', lines: 'rgba(157,139,255,.16)', star: 'rgba(255,255,255,.55)',
      edge: '#6a4af0', shield: '#9d8bff', shieldLow: '#5c4bb8', bullet: '#ffffff', text: '#f2f2f7', muted: '#a1a1b3',
      btn: '#1d1838', btnLine: '#3a3266',
    },
    light: {
      sky: ['#f1effa', '#e8e4f7', '#ddd6f3'], sun: ['#ffc24d', '#ffa043', '#ff8048', '#f2606a'],
      hills: '#c8bfe9', ground: '#e9e6f4', lines: 'rgba(106,74,240,.14)', star: null,
      edge: '#6a4af0', shield: '#6a4af0', shieldLow: '#a99cf0', bullet: '#161622', text: '#161622', muted: '#5f5f73',
      btn: '#ffffff', btnLine: '#d6d0ee',
    },
  };
  let COL = THEMES.dark;
  function applyTheme() {
    const t = (window.PewPlayTheme && window.PewPlayTheme.get()) || 'dark';
    COL = THEMES[t] || THEMES.dark;
    skyCache = null;
  }

  let aliens, dir, stepT, player, bullets, bombs, shields, ufo, wave, score, lives, over, hitT, fireCd, beat, landed;
  let geo = {};
  let level = clamp(store.get('level', 1), 0, 2), mode = 'classic', D = DIFF[level];
  const modeKey = () => (mode === 'last' ? 'last' : 'c' + level);
  const bestOf = k => store.get('best-' + k, k === 'c1' ? store.get('best', 0) : 0);

  function setupWave() {
    aliens = [];
    const top = 90 + Math.min(5, wave - 1) * 14 + (mode === 'last' ? 42 : 0);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) aliens.push({ x: 60 + c * 42, y: top + r * 36, r, alive: true });
    dir = 1; stepT = 0; bullets = []; bombs = []; ufo = null; beat = 0;
    shields = [];
    for (let k = 0; k < 4; k++) {
      const cells = [];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) { if ((y < 2 && (x < 2 - y || x > 9 + y)) || (y > 5 && x > 3 && x < 8)) continue; cells.push({ x: 60 + k * 112 + x * 4, y: 520 + y * 4, hp: 2 }); }
      shields.push(cells);
    }
  }
  function prep() {
    D = mode === 'last' ? LAST : DIFF[level];
    wave = 1; score = 0; lives = mode === 'last' ? 1 : 3; over = false; landed = false; hitT = 0; fireCd = 0;
    player = { x: VW / 2 };
    setupWave();
  }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
  const pts = n => (mode === 'last' ? n * 2 : n);
  const alive = () => aliens.filter(a => a.alive);

  function fire() {
    if (over || hitT > 0 || fireCd > 0 || bullets.length >= 2) return;
    bullets.push({ x: player.x, y: 590 });
    fireCd = 0.28;
    sfx.tone(880, 0.06, 'square', 0.04, 1600);
  }

  function update(dt) {
    if (!aliens) return;
    dt = Math.min(dt, 1 / 30);
    if (over) return;
    if (auto) { const t = alive().sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0]; if (t) aimX = t.x; if (Math.random() < 0.1) fire(); }
    fireCd -= dt;
    if (hitT > 0) { hitT -= dt; if (hitT <= 0 && lives <= 0) return end(); return; }
    // movimento del giocatore
    const sp = 260;
    if (PP.keys.ArrowLeft || PP.keys.KeyA) player.x -= sp * dt;
    if (PP.keys.ArrowRight || PP.keys.KeyD) player.x += sp * dt;
    if (holdBtn.left) player.x -= sp * dt;
    if (holdBtn.right) player.x += sp * dt;
    if (aimX !== null) player.x += clamp(aimX - player.x, -sp * 1.4 * dt, sp * 1.4 * dt);
    player.x = clamp(player.x, 24, VW - 24);
    if (PP.keys.Space || holdFire || holdBtn.fire) fire();
    // la flotta: più veloce quando restano pochi alieni
    const left = alive();
    const interval = Math.max(0.05, (0.75 * (left.length / (ROWS * COLS)) + 0.05 - (wave - 1) * 0.04) * D.step);
    stepT -= dt;
    if (stepT <= 0) {
      stepT = interval;
      const minX = Math.min(...left.map(a => a.x)), maxX = Math.max(...left.map(a => a.x));
      if ((dir > 0 && maxX + 10 > VW - 20) || (dir < 0 && minX - 10 < 20)) { dir *= -1; for (const a of left) a.y += 16; }
      else for (const a of left) a.x += dir * 10;
      beat = (beat + 1) % 4;
      sfx.tone([110, 98, 87, 82][beat], 0.08, 'square', 0.035);
      // bombe dal basso di ogni colonna
      if (Math.random() < 0.35 + wave * 0.05 + D.bomb && bombs.length < 2 + wave) {
        const shooters = left.filter(a => !left.some(b => b.x === a.x && b.y > a.y));
        const s = shooters[Math.floor(Math.random() * shooters.length)];
        if (s) bombs.push({ x: s.x, y: s.y + 12, v: (170 + wave * 15) * D.bombV, zig: Math.random() < 0.5 });
      }
    }
    if (left.some(a => a.y > 540)) { landed = true; lives = 0; hitT = 1.2; PP.shake = 10; sfx.lose(); return; }
    // disco volante
    if (!ufo && Math.random() < dt * 0.06) ufo = { x: Math.random() < 0.5 ? -30 : VW + 30, v: 0 };
    if (ufo) { if (!ufo.v) ufo.v = ufo.x < 0 ? 90 : -90; ufo.x += ufo.v * dt; if (ufo.x < -40 || ufo.x > VW + 40) ufo = null; }
    // proiettili
    for (const b of bullets) {
      b.y -= 620 * dt;
      for (const a of left) if (Math.abs(a.x - b.x) < 15 && Math.abs(a.y - b.y) < 13) {
        a.alive = false; b.dead = true; score += pts(KIND_PTS[a.r]);
        boom(a.x, a.y, KIND_COL[a.r]); sfx.noise(0.12, 0.08, 1800); break;
      }
      if (!b.dead && ufo && Math.abs(ufo.x - b.x) < 22 && Math.abs(60 - b.y) < 12) { const p = pts([50, 100, 150, 300][Math.floor(Math.random() * 4)]); score += p; PP.floatText(`${p}`, gx(ufo.x), gy(60), COL.text, 18); boom(ufo.x, 60, '#ff5f8f'); ufo = null; b.dead = true; sfx.tone(300, 0.3, 'sawtooth', 0.06, 900); }
      if (!b.dead) hitShield(b, true);
      if (b.y < 30) b.dead = true;
    }
    bullets = bullets.filter(b => !b.dead);
    for (const m of bombs) {
      m.y += m.v * dt; if (m.zig) m.x += Math.sin(m.y * 0.08) * 1.2;
      hitShield(m, false);
      if (!m.dead && m.y > 588 && m.y < 612 && Math.abs(m.x - player.x) < 20) { m.dead = true; lives--; hitT = 1.4; PP.shake = 10; boom(player.x, 600, '#5df2b0'); sfx.noise(0.5, 0.15, 600); bombs = []; break; }
      if (m.y > VH) m.dead = true;
    }
    bombs = bombs.filter(m => !m.dead);
    if (!alive().length) { wave++; score += pts(100); PP.floatText(`Wave ${wave}`, PP.W / 2, PP.H / 2, COL.text, 28); sfx.win(); setupWave(); }
  }
  function hitShield(b, up) {
    for (const s of shields) for (const c of s) {
      if (c.hp <= 0) continue;
      if (b.x > c.x - 2 && b.x < c.x + 6 && b.y > c.y - 4 && b.y < c.y + 8) {
        b.dead = true;
        // erosione: toglie un piccolo cerchio di celle
        for (const d of s) if (Math.hypot(d.x - c.x, d.y - c.y) < (up ? 6 : 9)) d.hp -= Math.random() < 0.7 ? 2 : 1;
        return;
      }
    }
  }
  function boom(x, y, col) { PP.burst(gx(x), gy(y), [col, COL.bullet, INK], 16, 200 * geo.s, 3 * geo.s, 0.5, 0); }
  const modeName = () => (mode === 'last' ? 'Last stand' : 'Classic · ' + LEVELS[level]);
  function end() {
    over = true;
    const k = modeKey(), b = bestOf(k), rec = score > b;
    if (rec) store.set('best-' + k, score);
    const head = rec && b > 0 ? 'New record!' : landed ? 'The aliens have landed.' : 'Your last cannon is gone.';
    PP.over(rec && b > 0 ? 'New record' : 'Game over',
      `${head}\n${score.toLocaleString('en-US')} points · Wave ${wave}\n${modeName()} best: ${Math.max(b, score).toLocaleString('en-US')}`, 400);
  }

  // ── DISEGNO (stile piatto "tramonto arcade": niente bagliori, contorni scuri) ──
  const INK = '#120b2e';
  // Sul touch: pulsanti ◀ ▶ e FIRE disegnati in uno spazio riservato (mai sopra il campo).
  // Si sceglie la disposizione che lascia il campo più grande: tutti sotto (◀ ▶ a sinistra,
  // FIRE a destra) oppure ai lati (◀ ▶ affiancati in basso a sinistra, FIRE in basso a destra).
  let touchUI = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  let ctrls = [];
  // margini dal bordo: il campo e la scritta non toccano il bordo; i pulsanti stanno più dentro,
  // lontani dagli angoli arrotondati e dalla barra dei gesti; in più la zona sicura del telefono.
  // HEAD_X: la barra in alto sta a 24 px dai lati (negli angoli arrotondati 16 px non bastano)
  const EDGE = 16, CTRL_SIDE = 24, CTRL_BOTTOM = 26, GAP = 12, HEAD_X = 24;
  let SAFE = { t: 0, r: 0, b: 0, l: 0 }, safeKey = '';
  function readSafe() {
    const key = PP.W + 'x' + PP.H;
    if (key === safeKey) return;
    safeKey = key;
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    const cs = getComputedStyle(d);
    SAFE = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    d.remove();
  }
  function layout() {
    readSafe();
    const W = PP.W, H = PP.H, S = SAFE;
    const full = { x: S.l + EDGE, y: S.t + 8, w: W - S.l - S.r - EDGE * 2, h: H - S.t - S.b - 8 - EDGE };
    const cands = [];
    if (!touchUI || PP.state === 'menu') cands.push({ A: full, c: [] });
    else {
      const r = clamp(Math.round(Math.min(W, H) * 0.1), 30, 40), fr = Math.round(r * 1.35);
      const y = H - S.b - CTRL_BOTTOM - fr;                       // stessa riga per i tre pulsanti
      const lx = S.l + CTRL_SIDE + r, rx = lx + 2 * r + 14, fx = W - S.r - CTRL_SIDE - fr;
      // tutti sotto: ◀ ▶ a sinistra, FIRE a destra
      cands.push({ A: { ...full, h: y - fr - GAP - full.y }, c: [
        { k: 'left', x: lx, y, r }, { k: 'right', x: rx, y, r }, { k: 'fire', x: fx, y, r: fr }] });
      // ai lati, in basso vicino ai pollici
      const x0 = rx + r + GAP, x1 = fx - fr - GAP;
      cands.push({ A: { ...full, x: x0, w: x1 - x0 }, c: [
        { k: 'left', x: lx, y, r }, { k: 'right', x: rx, y, r }, { k: 'fire', x: fx, y, r: fr }] });
    }
    const fit = A => Math.min(A.w / VW, (A.h - 10) / VH);
    let best = cands[0];
    for (const c of cands) if (fit(c.A) > fit(best.A) + 0.001) best = c;
    const A = best.A, sc = fit(A);
    geo = { W, H, s: sc, x0: A.x + (A.w - VW * sc) / 2, y0: A.y + (A.h - VH * sc) / 2 + 5 };
    ctrls = best.c;
  }
  function drawCtrls(ctx) {
    if (PP.state !== 'playing' && fingers.size) { fingers.clear(); syncBtns(); }   // pausa: niente pulsanti rimasti premuti
    if (!touchUI || PP.state !== 'playing') return;
    for (const b of ctrls) {
      const on = b.k === 'fire' ? holdBtn.fire : holdBtn[b.k];
      PP.circle(b.x, b.y, b.r, on ? COL.edge : COL.btn);
      ctx.lineWidth = 2; ctx.strokeStyle = COL.btnLine; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = on ? '#ffffff' : COL.text;
      if (b.k === 'fire') PP.text('FIRE', b.x, b.y + 1, Math.round(b.r * 0.36), on ? '#ffffff' : COL.text, 'center', 800);
      else {
        const d = b.k === 'left' ? -1 : 1, a = b.r * 0.36;
        ctx.beginPath(); ctx.moveTo(b.x + d * a, b.y); ctx.lineTo(b.x - d * a * 0.7, b.y - a); ctx.lineTo(b.x - d * a * 0.7, b.y + a); ctx.closePath(); ctx.fill();
      }
    }
  }
  const gx = x => geo.x0 + x * geo.s, gy = y => geo.y0 + y * geo.s;

  function outline(ctx, w) { ctx.lineWidth = w; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); }
  function alien(ctx, x, y, r, frame, s) {
    const col = KIND_COL[r];
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = col;
    if (r === 0) { // sfera con antenna
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(frame ? 4 : -4, -16); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(frame ? 4 : -4, -16, 2.6, 0, 7); ctx.fill(); outline(ctx, 2);
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill(); outline(ctx, 2.5);
      ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(frame ? -10 : -6, 13); ctx.moveTo(7, 7); ctx.lineTo(frame ? 10 : 6, 13); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    } else if (r < 3) { // granchio squadrato
      ctx.beginPath();
      ctx.moveTo(-15, frame ? -9 : 1); ctx.lineTo(-10, -2); ctx.lineTo(-10, 4); ctx.lineTo(-15, frame ? 4 : 10); ctx.closePath();
      ctx.moveTo(15, frame ? -9 : 1); ctx.lineTo(10, -2); ctx.lineTo(10, 4); ctx.lineTo(15, frame ? 4 : 10); ctx.closePath();
      ctx.fill(); outline(ctx, 2);
      ctx.beginPath(); ctx.roundRect(-11, -8, 22, 15, 5); ctx.fill(); outline(ctx, 2.5);
      ctx.fillStyle = INK; ctx.fillRect(-6, 4, 3, frame ? 6 : 4); ctx.fillRect(3, 4, 3, frame ? 4 : 6);
    } else { // medusa a cupola
      ctx.beginPath(); ctx.arc(0, -1, 12, Math.PI, 0); ctx.lineTo(12, 4);
      for (let k = 0; k < 4; k++) { ctx.lineTo(12 - (k + 0.5) * 6, frame ? 10 : 7); ctx.lineTo(12 - (k + 1) * 6, 4); }
      ctx.closePath(); ctx.fill(); outline(ctx, 2.5);
    }
    // un solo grande occhio
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, r === 0 ? -1 : -2, 4.6, 0, 7); ctx.fill(); outline(ctx, 1.5);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(frame ? 1.2 : -1.2, r === 0 ? -0.5 : -1.5, 2, 0, 7); ctx.fill();
    ctx.restore();
  }
  function cannon(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = '#5df2b0';
    ctx.beginPath(); ctx.roundRect(-3.5, -16, 7, 12, 3); ctx.fill(); outline(ctx, 2);
    ctx.beginPath(); ctx.moveTo(-19, 9); ctx.lineTo(-15, -1); ctx.quadraticCurveTo(0, -9, 15, -1); ctx.lineTo(19, 9); ctx.closePath();
    ctx.fill(); outline(ctx, 2.5);
    ctx.fillStyle = INK; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(k * 6, 5, 1.6, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  let skyCache = null;
  function sky(ctx, W, H) {
    if (!skyCache || skyCache.W !== W || skyCache.H !== H) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * PP.dpr)); c.height = Math.max(1, Math.round(H * PP.dpr));
      const x = c.getContext('2d'); x.scale(PP.dpr, PP.dpr);
      const hz = gy(560);
      // cielo a tre bande piatte
      COL.sky.forEach((b, i) => { x.fillStyle = b; x.fillRect(0, (hz * i) / 3, W, hz / 3 + 1); });
      // stelle fisse (solo di notte)
      if (COL.star) {
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        x.fillStyle = COL.star;
        for (let i = 0; i < 60; i++) { const yy = rnd() * hz * 0.7; const z = rnd() > 0.85 ? 2 : 1; x.fillRect(rnd() * W, yy, z, z); }
      }
      // sole basso a righe piene
      const sr = 150 * geo.s, sx = W / 2, sy = hz + 10 * geo.s;
      x.save(); x.beginPath(); x.rect(0, 0, W, hz); x.clip();
      for (let i = 0; i < 4; i++) { x.fillStyle = COL.sun[i]; x.beginPath(); x.rect(sx - sr, sy - sr + (i * sr) / 4, sr * 2, sr / 4 - (i ? i * 2.5 * geo.s : 0)); x.save(); x.clip(); x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill(); x.restore(); }
      x.restore();
      // colline
      x.fillStyle = COL.hills; x.beginPath(); x.moveTo(0, hz);
      for (let i = 0; i <= 12; i++) x.lineTo((W * i) / 12, hz - (i % 2 ? 28 : 8 + (i % 3) * 10) * geo.s);
      x.lineTo(W, hz); x.closePath(); x.fill();
      // terreno con poche linee sottili
      x.fillStyle = COL.ground; x.fillRect(0, hz, W, H - hz);
      x.strokeStyle = COL.lines; x.lineWidth = 1;
      for (let i = 1; i < 4; i++) { const yy = Math.round(hz + Math.pow(i / 4, 1.6) * (H - hz)) + 0.5; x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
      skyCache = { W, H, c };
    }
    ctx.drawImage(skyCache.c, 0, 0, W, H);
  }
  function draw(ctx, W, H) {
    if (!aliens) prep();
    const oldS = geo.s; layout(); if (geo.s !== oldS) skyCache = null;
    sky(ctx, W, H);
    const s = geo.s;
    // linea di terra
    ctx.fillStyle = COL.edge; ctx.fillRect(gx(0), gy(617), VW * s, 2 * s);
    // scudi a mattoncini
    for (const sh of shields) for (const c of sh) if (c.hp > 0) { ctx.fillStyle = c.hp > 1 ? COL.shield : COL.shieldLow; ctx.fillRect(gx(c.x), gy(c.y), 4 * s + 0.5, 4 * s + 0.5); }
    for (const a of aliens) if (a.alive) alien(ctx, gx(a.x), gy(a.y), a.r, beat % 2, s);
    if (ufo) {
      ctx.save(); ctx.translate(gx(ufo.x), gy(60)); ctx.scale(s, s);
      ctx.fillStyle = '#ff9ec7'; ctx.beginPath(); ctx.arc(0, -2, 9, Math.PI, 0); ctx.fill(); outline(ctx, 2);
      ctx.fillStyle = '#ff4fa3'; ctx.beginPath(); ctx.ellipse(0, 3, 24, 7, 0, 0, 7); ctx.fill(); outline(ctx, 2.5);
      for (let k = -2; k <= 2; k++) { ctx.fillStyle = Math.sin(PP.time * 10 + k) > 0 ? '#ffcf5a' : '#fff'; ctx.beginPath(); ctx.arc(k * 8, 4, 2, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    for (const b of bullets) { ctx.fillStyle = COL.bullet; ctx.beginPath(); ctx.roundRect(gx(b.x) - 2 * s, gy(b.y) - 8 * s, 4 * s, 13 * s, 2 * s); ctx.fill(); }
    for (const m of bombs) {
      ctx.save(); ctx.translate(gx(m.x), gy(m.y)); ctx.scale(s, s); ctx.rotate(Math.PI / 4 + m.y * 0.05);
      ctx.fillStyle = '#ffb000'; ctx.fillRect(-4, -4, 8, 8); ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
    }
    if (!(hitT > 0 && Math.sin(PP.time * 30) > 0)) cannon(ctx, gx(player.x), gy(600), s);
    PP.drawFx();
    const hx = SAFE.l + HEAD_X, hy = SAFE.t + 10;     // barra in alto lontana dagli angoli arrotondati
    PP.text(`${score}`, hx, hy + 26, 22, COL.text, 'left', 800);
    PP.text(`Wave ${wave} · Best ${Math.max(bestOf(modeKey()), score)}`, hx, hy + 47, 12, COL.muted, 'left', 600);
    for (let k = 0; k < lives; k++) cannon(ctx, PP.W - SAFE.r - 142 - k * 30, hy + 24, 0.6);
    drawCtrls(ctx);
  }

  let aimX = null, holdFire = false, auto = false;
  // pulsanti a schermo: ogni dito tiene premuto il suo pulsante (anche due insieme: muovi e spara)
  const holdBtn = { left: false, right: false, fire: false };
  const fingers = new Map();               // pointerId → pulsante
  function syncBtns() {
    holdBtn.left = holdBtn.right = holdBtn.fire = false;
    for (const k of fingers.values()) holdBtn[k] = true;
  }
  function btnAt(p) { return ctrls.find(b => Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 10); }
  function pointerDown(p) {
    if (p.type === 'touch' && !touchUI) { touchUI = true; layout(); }
    const b = touchUI ? btnAt(p) : null;
    if (b) { fingers.set(p.id, b.k); syncBtns(); aimX = null; return; }
    aimX = (p.x - geo.x0) / geo.s; holdFire = true;
  }
  function pointerMove(p) {
    if (fingers.has(p.id)) { const b = btnAt(p); if (b && b.k !== 'fire' && fingers.get(p.id) !== 'fire') { fingers.set(p.id, b.k); syncBtns(); } return; }
    if (holdFire || p.type === 'mouse') aimX = (p.x - geo.x0) / geo.s;
  }
  function pointerUp(p) {
    if (p && fingers.has(p.id)) { fingers.delete(p.id); syncBtns(); return; }
    holdFire = false; if (PP.game && 'ontouchstart' in window) aimX = null;
  }
  function keyDown(code) { if (code.startsWith('Arrow')) aimX = null; }
  const _start = start;

  function demo(n) {
    _start(); auto = true;
    wave = [1, 2, 4, 1][n]; setupWave();
    if (n) { aliens.forEach((a, i) => { if (Math.random() < [0, 0.3, 0.55, 0.1][n]) a.alive = false; }); score = [0, 820, 3410, 90][n]; for (const sh of shields) for (const c of sh) if (Math.random() < 0.15 * n) c.hp = 0; }
  }

  // ── SCHERMATA INIZIALE ───────────────────────────
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));
  const recordEl = document.getElementById('record');
  function paintMenu() {
    segBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === level)));
    const c = bestOf('c' + level), l = bestOf('last');
    const parts = [];
    if (c) parts.push(`Classic ${LEVELS[level]} best: ${c.toLocaleString('en-US')}`);
    if (l) parts.push(`Last stand best: ${l.toLocaleString('en-US')}`);
    recordEl.textContent = parts.join(' · ');
  }
  segBtns.forEach(b => b.addEventListener('click', () => { b.blur(); PP.sfx.click(); level = Number(b.dataset.level); store.set('level', level); paintMenu(); }));
  document.getElementById('btn-classic').addEventListener('click', e => { e.currentTarget.blur(); PP.start({ mode: 'classic' }); });
  document.getElementById('btn-last').addEventListener('click', e => { e.currentTarget.blur(); PP.start({ mode: 'last' }); });

  window.addEventListener('pewplay-theme', applyTheme);
  applyTheme();

  const game = {
    id: GAME_ID,
    lastOpts: { mode: 'classic' },
    menu: paintMenu,
    pauseText: () => `${modeName()}\nWave ${wave} · ${score.toLocaleString('en-US')} points`,
    start(opts) { if (opts && opts.mode) { mode = opts.mode; game.lastOpts = opts; } auto = false; aimX = null; holdFire = false; fingers.clear(); syncBtns(); _start(); layout(); },
    update, draw, pointerDown, pointerMove, pointerUp, keyDown, demo,
  };
  PP.run(game);
})();
