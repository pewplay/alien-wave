// ================================================================
//  ALIEN WAVE — PewPlay
//  @bg #05060f
//  @accent #7cf0a4
//  @files art.js
//  Una flotta aliena scende a zig-zag: abbattila prima che tocchi
//  terra. Scudi che si sgretolano, disco volante bonus, ondate.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;

  const GAME_ID = 'alien-wave';
  const VW = 480, VH = 640;
  const ROWS = 5, COLS = 9;
  const KIND_COL = ['#ff5f8f', '#ffb13b', '#7cf0a4', '#7cf0a4', '#6fb8ff'];
  const KIND_PTS = [40, 30, 20, 20, 10];

  let aliens, dir, stepT, player, bullets, bombs, shields, ufo, wave, score, lives, over, hitT, stars, fireCd, beat;
  let geo = {};

  function setupWave() {
    aliens = [];
    const top = 90 + Math.min(5, wave - 1) * 14;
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
    wave = 1; score = 0; lives = 3; over = false; hitT = 0; fireCd = 0;
    player = { x: VW / 2 };
    setupWave();
  }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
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
    if (aimX !== null) player.x += clamp(aimX - player.x, -sp * 1.4 * dt, sp * 1.4 * dt);
    player.x = clamp(player.x, 24, VW - 24);
    if (PP.keys.Space || holdFire) fire();
    // la flotta: più veloce quando restano pochi alieni
    const left = alive();
    const interval = Math.max(0.05, 0.75 * (left.length / (ROWS * COLS)) + 0.05 - (wave - 1) * 0.04);
    stepT -= dt;
    if (stepT <= 0) {
      stepT = interval;
      const minX = Math.min(...left.map(a => a.x)), maxX = Math.max(...left.map(a => a.x));
      if ((dir > 0 && maxX + 10 > VW - 20) || (dir < 0 && minX - 10 < 20)) { dir *= -1; for (const a of left) a.y += 16; }
      else for (const a of left) a.x += dir * 10;
      beat = (beat + 1) % 4;
      sfx.tone([110, 98, 87, 82][beat], 0.08, 'square', 0.035);
      // bombe dal basso di ogni colonna
      if (Math.random() < 0.35 + wave * 0.05 && bombs.length < 2 + wave) {
        const shooters = left.filter(a => !left.some(b => b.x === a.x && b.y > a.y));
        const s = shooters[Math.floor(Math.random() * shooters.length)];
        if (s) bombs.push({ x: s.x, y: s.y + 12, v: 170 + wave * 15, zig: Math.random() < 0.5 });
      }
    }
    if (left.some(a => a.y > 540)) { lives = 0; hitT = 1.2; PP.shake = 10; sfx.lose(); return; }
    // disco volante
    if (!ufo && Math.random() < dt * 0.06) ufo = { x: Math.random() < 0.5 ? -30 : VW + 30, v: 0 };
    if (ufo) { if (!ufo.v) ufo.v = ufo.x < 0 ? 90 : -90; ufo.x += ufo.v * dt; if (ufo.x < -40 || ufo.x > VW + 40) ufo = null; }
    // proiettili
    for (const b of bullets) {
      b.y -= 620 * dt;
      for (const a of left) if (Math.abs(a.x - b.x) < 15 && Math.abs(a.y - b.y) < 13) {
        a.alive = false; b.dead = true; score += KIND_PTS[a.r];
        boom(a.x, a.y, KIND_COL[a.r]); sfx.noise(0.12, 0.08, 1800); break;
      }
      if (!b.dead && ufo && Math.abs(ufo.x - b.x) < 22 && Math.abs(60 - b.y) < 12) { const pts = [50, 100, 150, 300][Math.floor(Math.random() * 4)]; score += pts; PP.floatText(`${pts}`, gx(ufo.x), gy(60), '#ff5f8f', 18); boom(ufo.x, 60, '#ff5f8f'); ufo = null; b.dead = true; sfx.tone(300, 0.3, 'sawtooth', 0.06, 900); }
      if (!b.dead) hitShield(b, true);
      if (b.y < 30) b.dead = true;
    }
    bullets = bullets.filter(b => !b.dead);
    for (const m of bombs) {
      m.y += m.v * dt; if (m.zig) m.x += Math.sin(m.y * 0.08) * 1.2;
      hitShield(m, false);
      if (!m.dead && m.y > 588 && m.y < 612 && Math.abs(m.x - player.x) < 20) { m.dead = true; lives--; hitT = 1.4; PP.shake = 10; boom(player.x, 600, '#7cf0a4'); sfx.noise(0.5, 0.15, 600); bombs = []; break; }
      if (m.y > VH) m.dead = true;
    }
    bombs = bombs.filter(m => !m.dead);
    if (!alive().length) { wave++; score += 100; PP.floatText(`Wave ${wave}`, PP.W / 2, PP.H / 2, '#7cf0a4', 28); sfx.win(); setupWave(); }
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
  function boom(x, y, col) { PP.burst(gx(x), gy(y), [col, '#fff'], 16, 200 * geo.s, 3 * geo.s, 0.5, 0); }
  function end() {
    over = true;
    const b = store.get('best', 0), rec = score > b;
    if (rec) store.set('best', score);
    PP.game.overDelay = 400;
    PP.result({ title: 'Invasion complete', score, record: rec && b > 0, best: Math.max(b, score), stats: [{ label: 'Wave', value: wave }] });
  }

  // ── DISEGNO ─────────────────────────────────────
  function layout() { const W = PP.W, H = PP.H, s = Math.min(W / VW, (H - 10) / VH); geo = { W, H, s, x0: (W - VW * s) / 2, y0: (H - VH * s) / 2 + 5 }; }
  const gx = x => geo.x0 + x * geo.s, gy = y => geo.y0 + y * geo.s;

  function alien(ctx, x, y, r, frame, s) {
    const col = KIND_COL[r];
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    A.glow(ctx, 0, 0, 22, col, 0.18);
    if (r === 0) { // calamaro
      A.ball(ctx, 0, -2, 9, col, { light: 0.4 });
      ctx.fillStyle = A.shade(col, -0.3);
      for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 3.5 - 1.5, 4); ctx.quadraticCurveTo(k * 4 + (frame ? 2 : -2), 10, k * 4, 13); ctx.lineTo(k * 3.5 + 1.5, 4); ctx.fill(); }
    } else if (r < 3) { // granchio
      ctx.fillStyle = A.shade(col, -0.25);
      ctx.beginPath(); ctx.moveTo(-14, frame ? -8 : 2); ctx.lineTo(-9, 0); ctx.lineTo(-12, 8); ctx.lineTo(-7, 3); ctx.fill();
      ctx.beginPath(); ctx.moveTo(14, frame ? -8 : 2); ctx.lineTo(9, 0); ctx.lineTo(12, 8); ctx.lineTo(7, 3); ctx.fill();
      const g = ctx.createRadialGradient(-3, -4, 1, 0, 0, 12); g.addColorStop(0, A.shade(col, 0.5)); g.addColorStop(1, A.shade(col, -0.35));
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-10, -7, 20, 13, 6); ctx.fill();
    } else { // medusa
      const g = ctx.createRadialGradient(-3, -5, 1, 0, -2, 14); g.addColorStop(0, A.shade(col, 0.5)); g.addColorStop(1, A.shade(col, -0.35));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -1, 12, Math.PI, 0); ctx.lineTo(12, 4);
      for (let k = 0; k < 4; k++) ctx.lineTo(12 - (k + 0.5) * 6, frame ? 9 : 6), ctx.lineTo(12 - (k + 1) * 6, 4);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -2, 2.6, 0, 7); ctx.arc(4, -2, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#10121c'; ctx.beginPath(); ctx.arc(-4, -1.5, 1.3, 0, 7); ctx.arc(4, -1.5, 1.3, 0, 7); ctx.fill();
    ctx.restore();
  }
  function cannon(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    A.glow(ctx, 0, 6, 30, '#7cf0a4', 0.2);
    const g = ctx.createLinearGradient(0, -14, 0, 10); g.addColorStop(0, '#e8f0f6'); g.addColorStop(1, '#5a6a7a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-20, 8); ctx.lineTo(-14, -2); ctx.lineTo(-5, -4); ctx.lineTo(-3, -14); ctx.lineTo(3, -14); ctx.lineTo(5, -4); ctx.lineTo(14, -2); ctx.lineTo(20, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7cf0a4'; ctx.fillRect(-12, 3, 24, 3);
    ctx.fillStyle = 'rgba(160,240,255,.9)'; ctx.beginPath(); ctx.ellipse(0, -4, 3, 4, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  function draw(ctx, W, H) {
    if (!aliens) prep();
    layout();
    ctx.fillStyle = '#04050c'; ctx.fillRect(0, 0, W, H);
    // nebulosa colorata
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22;
    ctx.fillStyle = A.pat(ctx, 'clouds', { seed: 41, scale: 3 }); ctx.translate(0, PP.time * 3); ctx.fillRect(0, -PP.time * 3, W, H); ctx.restore();
    A.glow(ctx, W * 0.75, H * 0.25, Math.max(W, H) * 0.45, '#5a2a9a', 0.35);
    A.glow(ctx, W * 0.2, H * 0.7, Math.max(W, H) * 0.4, '#1a4a8a', 0.3);
    if (!stars) stars = Array.from({ length: 120 }, () => [Math.random(), Math.random(), Math.random()]);
    for (const [x, y, b] of stars) { const yy = (y + PP.time * 0.01 * (b + 0.2)) % 1; ctx.fillStyle = `rgba(255,255,255,${0.3 + b * 0.6})`; ctx.fillRect(x * W, yy * H, b > 0.85 ? 2 : 1, b > 0.85 ? 2 : 1); }
    const s = geo.s;
    // terreno
    ctx.strokeStyle = 'rgba(124,240,164,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(gx(0), gy(618)); ctx.lineTo(gx(VW), gy(618)); ctx.stroke();
    // scudi
    for (const sh of shields) for (const c of sh) if (c.hp > 0) { ctx.fillStyle = c.hp > 1 ? '#3fd07a' : '#2a8a50'; ctx.fillRect(gx(c.x), gy(c.y), 4 * s + 0.5, 4 * s + 0.5); }
    for (const a of aliens) if (a.alive) alien(ctx, gx(a.x), gy(a.y), a.r, beat % 2, s);
    if (ufo) { ctx.save(); ctx.translate(gx(ufo.x), gy(60)); ctx.scale(s, s); A.glow(ctx, 0, 0, 34, '#ff5f8f', 0.4); ctx.fillStyle = '#d0d8e8'; ctx.beginPath(); ctx.ellipse(0, 2, 24, 7, 0, 0, 7); ctx.fill(); A.ball(ctx, 0, -3, 9, '#ff8fb0'); for (let k = -2; k <= 2; k++) { ctx.fillStyle = Math.sin(PP.time * 10 + k) > 0 ? '#ffd23f' : '#ff5f8f'; ctx.beginPath(); ctx.arc(k * 8, 4, 1.8, 0, 7); ctx.fill(); } ctx.restore(); }
    for (const b of bullets) { A.glow(ctx, gx(b.x), gy(b.y), 10 * s, '#bfffd8', 0.6); ctx.fillStyle = '#e8fff0'; ctx.fillRect(gx(b.x) - 1.5 * s, gy(b.y) - 7 * s, 3 * s, 12 * s); }
    for (const m of bombs) { ctx.strokeStyle = '#ffb13b'; ctx.lineWidth = 2.5 * s; ctx.beginPath(); for (let k = 0; k < 4; k++) ctx.lineTo(gx(m.x + (k % 2 ? 3 : -3)), gy(m.y - 10 + k * 4)); ctx.stroke(); A.glow(ctx, gx(m.x), gy(m.y), 8 * s, '#ffb13b', 0.5); }
    if (!(hitT > 0 && Math.sin(PP.time * 30) > 0)) cannon(ctx, gx(player.x), gy(600), s);
    PP.drawFx();
    PP.text(`${score}`, 14, 26, 24, '#fff', 'left', 900);
    PP.text(`wave ${wave} · best ${Math.max(store.get('best', 0), score)}`, 14, 47, 11.5, 'rgba(255,255,255,.7)', 'left', 650);
    for (let k = 0; k < lives; k++) cannon(ctx, PP.W - 140 - k * 30, 30, 0.6);
    A.vignette(ctx, W, H, 0.45);
  }

  let aimX = null, holdFire = false, auto = false;
  function pointerDown(p) { aimX = (p.x - geo.x0) / geo.s; holdFire = true; }
  function pointerMove(p) { if (holdFire || p.type === 'mouse') aimX = (p.x - geo.x0) / geo.s; }
  function pointerUp() { holdFire = false; if (PP.game && 'ontouchstart' in window) aimX = null; }
  function keyDown(code) { if (code.startsWith('Arrow')) aimX = null; }
  const _start = start;

  function demo(n) {
    _start(); auto = true;
    wave = [1, 2, 4, 1][n]; setupWave();
    if (n) { aliens.forEach((a, i) => { if (Math.random() < [0, 0.3, 0.55, 0.1][n]) a.alive = false; }); score = [0, 820, 3410, 90][n]; for (const sh of shields) for (const c of sh) if (Math.random() < 0.15 * n) c.hp = 0; }
  }

  function icon(c, S) {
    c.fillStyle = '#04050c'; c.fillRect(0, 0, S, S);
    A.glow(c, S * 0.6, S * 0.3, S * 0.6, '#5a2a9a', 0.5);
    const s = S / 140;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) alien(c, S * (0.25 + k * 0.25), S * (0.22 + r * 0.17), [0, 1, 4][r], 0, s);
    cannon(c, S * 0.5, S * 0.86, s * 1.1);
    c.fillStyle = '#e8fff0'; c.fillRect(S * 0.495, S * 0.62, S * 0.012, S * 0.08);
  }

  PP.run({
    id: GAME_ID,
    title: 'Alien Wave',
    intro: 'A fleet of aliens is marching down from the stars.\nMove your cannon, shoot them all and hide behind the shields.',
    stats: () => [{ label: 'Best', value: store.get('best', 0), hi: true }, { label: 'Games', value: store.get('played', 0) }],
    playLabel: 'Defend Earth',
    pauseText: () => `Wave ${wave} · ${score} points`,
    start() { auto = false; aimX = null; _start(); }, update, draw, pointerDown, pointerMove, pointerUp, keyDown, demo, icon,
  });
})();
