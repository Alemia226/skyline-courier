// Chase-view renderer: layered terrain, checkpoint corridor, hazards, HUD.
import { STAGES, clamp } from './levels.js';

const W = 1280, H = 800, HORIZON = 330, FOCAL = 620;

export class Renderer {
  constructor(ctx) { this.ctx = ctx; this.time = 0; }

  project(game, x, y, z) {
    const dz = Math.max(1, z - game.plane.z);
    const s = FOCAL / dz;
    return {
      x: W / 2 + (x - game.plane.x * 0.82) * s,
      y: HORIZON + (game.plane.y * 0.55 - y) * s + dz * 0.012,
      s, dz,
    };
  }

  draw(game, dt) {
    this.time += dt;
    const c = this.ctx, st = STAGES[game.stage];
    c.save();
    if (game.shake > 0) c.translate((Math.random() - 0.5) * 14 * game.shake, (Math.random() - 0.5) * 10 * game.shake);
    this.drawSky(game, st);
    this.drawTerrain(game, st);
    this.drawGuide(game);
    this.drawObjects(game, st);
    this.drawPlane(game);
    c.restore();
    if (game.flash > 0) { c.fillStyle = `rgba(255,70,40,${game.flash * 0.22})`; c.fillRect(0, 0, W, H); }
    if (game.screen !== 'title') this.drawHud(game, st);
    if (game.screen === 'title') this.drawTitle(game);
    if (game.screen === 'paused') this.overlay('PAUSED', 'P / Esc resume · R restart stage · M mute');
    if (game.screen === 'stageclear') this.drawStageClear(game);
    if (game.screen === 'victory') this.drawEnd(game, true);
    if (game.screen === 'defeat') this.drawEnd(game, false);
    if (game.bannerT > 0 && game.screen === 'flying') this.drawBanner(game.banner);
  }

  drawSky(game, st) {
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, HORIZON + 60);
    g.addColorStop(0, st.sky[0]); g.addColorStop(0.62, st.sky[1]); g.addColorStop(1, st.sky[2]);
    c.fillStyle = g; c.fillRect(0, 0, W, HORIZON + 60);
    // Sun with halo, drifting slowly against heading.
    const sunX = W * 0.72 - game.plane.x * 0.35, sunY = 128;
    const halo = c.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
    halo.addColorStop(0, 'rgba(255,230,180,0.95)'); halo.addColorStop(0.25, 'rgba(255,205,140,0.45)'); halo.addColorStop(1, 'rgba(255,205,140,0)');
    c.fillStyle = halo; c.fillRect(sunX - 160, sunY - 160, 320, 320);
    c.fillStyle = st.sun; c.beginPath(); c.arc(sunX, sunY, 34, 0, 7); c.fill();
    // Cloud bands at two depths.
    for (let layer = 0; layer < 2; layer++) {
      c.fillStyle = layer ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.28)';
      const speed = layer ? 14 : 6, base = layer ? 210 : 96, size = layer ? 46 : 30;
      for (let i = 0; i < 9; i++) {
        const cx = ((i * 263 + this.time * speed - game.plane.x * (layer ? 0.5 : 0.2)) % (W + 320)) - 160;
        const cy = base + Math.sin(i * 2.7) * 26;
        this.cloud(cx, cy, size + (i % 3) * 12);
      }
    }
    // Distant mountain ridge.
    c.fillStyle = st.far;
    c.beginPath(); c.moveTo(0, HORIZON);
    for (let x = 0; x <= W; x += 64) {
      const h = 46 + 58 * Math.abs(Math.sin((x + game.plane.x * 0.6) * 0.011)) + 26 * Math.sin(x * 0.03);
      c.lineTo(x, HORIZON - h);
    }
    c.lineTo(W, HORIZON); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    for (let x = 32; x <= W; x += 128) {
      const h = 46 + 58 * Math.abs(Math.sin((x + game.plane.x * 0.6) * 0.011)) + 26 * Math.sin(x * 0.03);
      if (h > 92) { c.beginPath(); c.moveTo(x - 13, HORIZON - h + 15); c.lineTo(x, HORIZON - h); c.lineTo(x + 13, HORIZON - h + 15); c.lineTo(x + 4, HORIZON - h + 10); c.lineTo(x - 4, HORIZON - h + 13); c.closePath(); c.fill(); }
    }
  }

  cloud(x, y, r) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(x, y, r * 1.7, r * 0.52, 0, 0, 7);
    c.ellipse(x - r * 0.7, y + r * 0.14, r, r * 0.42, 0, 0, 7);
    c.ellipse(x + r * 0.75, y + r * 0.1, r * 1.1, r * 0.46, 0, 0, 7);
    c.fill();
  }

  drawTerrain(game, st) {
    const c = this.ctx;
    // Ground base then perspective field strips scrolling toward camera.
    c.fillStyle = st.ground[2]; c.fillRect(0, HORIZON, W, H - HORIZON);
    const rows = 26;
    for (let i = rows - 1; i >= 0; i--) {
      const z0 = i * 90 - (game.plane.z % 90), z1 = z0 + 90;
      const y0 = this.groundY(game, z0), y1 = this.groundY(game, z1);
      const band = Math.floor((game.plane.z + z0) / 90);
      for (let col = -4; col < 4; col++) {
        const x0a = this.groundX(game, col * 220, z0), x0b = this.groundX(game, (col + 1) * 220, z0);
        const x1a = this.groundX(game, col * 220, z1), x1b = this.groundX(game, (col + 1) * 220, z1);
        c.fillStyle = st.ground[Math.abs(band + col) % st.ground.length];
        c.beginPath(); c.moveTo(x0a, y0); c.lineTo(x0b, y0); c.lineTo(x1b, y1); c.lineTo(x1a, y1); c.closePath(); c.fill();
      }
    }
    // River winding through the fields.
    c.strokeStyle = st.water; c.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const z0 = i * 110 - (game.plane.z % 110), z1 = z0 + 110;
      const rx = (zz) => Math.sin((game.plane.z + zz) * 0.0021) * 300 - 60;
      c.lineWidth = Math.max(2, 9000 / (z0 + 160));
      c.beginPath();
      c.moveTo(this.groundX(game, rx(z0), z0), this.groundY(game, z0));
      c.lineTo(this.groundX(game, rx(z1), z1), this.groundY(game, z1));
      c.stroke();
    }
    // Tree dots on near ground for speed sensation.
    c.fillStyle = 'rgba(18,52,38,0.8)';
    for (let i = 0; i < 46; i++) {
      const seed = i * 137.5;
      const zz = ((seed * 7 - game.plane.z) % 1500 + 1500) % 1500;
      const xx = Math.sin(seed) * 620;
      const px = this.groundX(game, xx, zz), py = this.groundY(game, zz);
      const r = clamp(2600 / (zz + 120), 1.5, 13);
      c.beginPath(); c.ellipse(px, py, r, r * 1.5, 0, 0, 7); c.fill();
    }
    // Runway strip far ahead at course end.
    const end = this.project(game, 0, -150, game.course.length + 60);
    if (end.dz < 1400) {
      const wdt = 150 * end.s;
      c.fillStyle = '#3a3f4a';
      c.beginPath();
      c.moveTo(end.x - wdt, end.y + 120 * end.s); c.lineTo(end.x + wdt, end.y + 120 * end.s);
      c.lineTo(end.x + wdt * 0.35, end.y); c.lineTo(end.x - wdt * 0.35, end.y);
      c.closePath(); c.fill();
      c.fillStyle = '#f5f2e4';
      for (let i = 0; i < 5; i++) c.fillRect(end.x - 3 * end.s, end.y + i * 24 * end.s, 6 * end.s, 12 * end.s);
    }
  }

  groundY(game, dz) { return HORIZON + (game.plane.y * 0.55 + 150) * (FOCAL / Math.max(30, dz + 60)) * 0.62 + dz * 0.012; }
  groundX(game, x, dz) { return W / 2 + (x - game.plane.x * 0.82) * (FOCAL / Math.max(30, dz + 60)); }

  drawGuide(game) {
    // Light ribbon linking the next three rings: the readable racing line.
    const c = this.ctx;
    const upcoming = game.course.rings.filter(r => !r.passed && !r.missed && r.z > game.plane.z - 40).slice(0, 3);
    if (upcoming.length < 2) return;
    c.save();
    c.strokeStyle = 'rgba(255,209,102,0.4)';
    c.lineWidth = 5; c.setLineDash([16, 14]); c.lineDashOffset = -this.time * 60;
    c.beginPath();
    const start = this.project(game, game.plane.x, game.plane.y, game.plane.z + 60);
    c.moveTo(W / 2, 585);
    for (const ring of upcoming) { const p = this.project(game, ring.x, ring.y, ring.z); c.lineTo(p.x, p.y); }
    c.stroke();
    c.restore();
    void start;
  }

  drawObjects(game, st) {
    const items = [];
    for (const ring of game.course.rings) if (!ring.passed && ring.z > game.plane.z - 30) items.push({ z: ring.z, fn: () => this.drawRing(game, ring) });
    for (const star of game.course.stars) if (!star.taken && star.z > game.plane.z - 30) items.push({ z: star.z, min: 170, fn: () => this.drawStar(game, star) });
    for (const hz of game.course.hazards) if (hz.z > game.plane.z - 40) items.push({ z: hz.z, fn: () => this.drawHazard(game, hz, st) });
    items.sort((a, b) => b.z - a.z);
    for (const item of items) { const dz = item.z - game.plane.z; if (dz > (item.min || 105) && dz < 2400) item.fn(); }
    // Tracers from turrets.
    const c = this.ctx;
    for (const tr of game.tracers) {
      const a = this.project(game, tr.x, tr.y, tr.z);
      const bx = tr.x + (tr.tx - tr.x) * tr.t, by = tr.y + (tr.ty - tr.y) * tr.t, bz = tr.z + (tr.tz - tr.z) * tr.t;
      const b = this.project(game, bx, by, bz);
      c.strokeStyle = 'rgba(255,120,80,0.9)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      c.fillStyle = '#ffd9a0'; c.beginPath(); c.arc(b.x, b.y, 5, 0, 7); c.fill();
    }
    // Particles and floating text.
    for (const pt of game.particles) {
      const p = this.project(game, pt.x, pt.y, Math.max(pt.z, game.plane.z + 40));
      c.globalAlpha = clamp(pt.life, 0, 1);
      if (pt.text) {
        c.font = `900 ${Math.round(pt.size * clamp(p.s, 0.5, 1.4))}px "Segoe UI",sans-serif`;
        c.textAlign = 'center';
        c.lineWidth = 5; c.strokeStyle = 'rgba(10,16,34,0.85)';
        c.strokeText(pt.text, p.x, p.y);
        c.fillStyle = pt.color; c.fillText(pt.text, p.x, p.y);
      } else {
        c.fillStyle = pt.color;
        c.beginPath(); c.arc(p.x, p.y, pt.size * clamp(p.s, 0.4, 1.6), 0, 7); c.fill();
      }
      c.globalAlpha = 1;
    }
  }

  drawRing(game, ring) {
    const c = this.ctx, p = this.project(game, ring.x, ring.y, ring.z);
    const isNext = game.nextRing === ring;
    const r = ring.r * p.s;
    if (r < 4) return;
    const pulse = isNext ? 1 + Math.sin(this.time * 5) * 0.045 : 1;
    c.save();
    c.translate(p.x, p.y);
    // Ground shadow pillar so altitude reads at a glance.
    c.strokeStyle = 'rgba(255,209,102,0.22)'; c.lineWidth = Math.max(2, 4 * p.s);
    c.setLineDash([8, 10]);
    c.beginPath(); c.moveTo(0, r * pulse); c.lineTo(0, (ring.y + 150) * p.s); c.stroke();
    c.setLineDash([]);
    c.shadowColor = isNext ? '#ffd166' : 'rgba(255,209,102,0.5)';
    c.shadowBlur = isNext ? 26 : 10;
    c.strokeStyle = ring.missed ? 'rgba(255,110,90,0.55)' : isNext ? '#ffd166' : 'rgba(255,209,102,0.72)';
    c.lineWidth = Math.max(3, 13 * p.s);
    c.beginPath(); c.arc(0, 0, r * pulse, 0, 7); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = Math.max(1.5, 4 * p.s);
    c.beginPath(); c.arc(0, 0, r * pulse, -0.6, 0.7); c.stroke();
    // Chevrons on the next ring.
    if (isNext && r > 26 && p.dz > 90) {
      c.fillStyle = '#fff3d6';
      for (const a of [-Math.PI / 2, Math.PI / 2]) {
        const cx = Math.cos(a) * r * pulse, cy = Math.sin(a) * r * pulse;
        c.beginPath(); c.moveTo(cx - 11, cy); c.lineTo(cx + 11, cy); c.lineTo(cx, cy + (a < 0 ? -14 : 14)); c.closePath(); c.fill();
      }
      c.font = `900 ${Math.min(27, Math.max(15, 30 * p.s))}px "Segoe UI",sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 5; c.strokeStyle = 'rgba(10,16,34,0.8)';
      const label = Math.round(p.dz) + 'm';
      c.strokeText(label, 0, -r * pulse - 14);
      c.fillStyle = '#ffd166'; c.fillText(label, 0, -r * pulse - 14);
    }
    c.restore();
  }

  drawStar(game, star) {
    const c = this.ctx, p = this.project(game, star.x, star.y, star.z);
    const r = 30 * p.s;
    if (r < 3) return;
    c.save(); c.translate(p.x, p.y); c.rotate(Math.sin(this.time * 3) * 0.25);
    c.shadowColor = '#7ef0d4'; c.shadowBlur = 18;
    c.fillStyle = '#7ef0d4';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath(); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(8,40,34,0.8)'; c.lineWidth = Math.max(1.5, 3 * p.s); c.stroke();
    c.restore();
  }

  drawHazard(game, hz, st) {
    const c = this.ctx;
    if (hz.kind === 'balloon') {
      const p = this.project(game, hz.x, hz.y, hz.z);
      const r = 46 * p.s;
      if (r < 3) return;
      c.save(); c.translate(p.x, p.y + Math.sin(this.time * 1.6 + hz.z) * 4 * p.s);
      c.save();
      c.beginPath(); c.ellipse(0, 0, r, r * 1.12, 0, 0, 7); c.clip();
      for (let i = 0; i < 7; i++) {
        c.fillStyle = i % 2 ? '#e4572e' : '#f6f1e7';
        const sx = -r + (i * 2 * r) / 7;
        c.beginPath(); c.ellipse(sx + r / 7, 0, r / 7, r * 1.12, 0, 0, 7); c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.beginPath(); c.ellipse(-r * 0.35, -r * 0.45, r * 0.32, r * 0.5, -0.4, 0, 7); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(60,30,20,0.55)'; c.lineWidth = Math.max(1.5, 3 * p.s);
      c.beginPath(); c.ellipse(0, 0, r, r * 1.12, 0, 0, 7); c.stroke();
      c.strokeStyle = '#5a4030';
      c.beginPath(); c.moveTo(-r * 0.4, r * 1.05); c.lineTo(-r * 0.28, r * 1.5); c.moveTo(r * 0.4, r * 1.05); c.lineTo(r * 0.28, r * 1.5); c.stroke();
      c.fillStyle = '#7a5230'; c.fillRect(-r * 0.34, r * 1.5, r * 0.68, r * 0.42);
      c.restore();
      return;
    }
    // Towers and turrets rise from the ground with a cast shadow.
    const base = this.project(game, hz.x, -150, hz.z);
    const top = this.project(game, hz.x, -150 + hz.h, hz.z);
    const wdt = (hz.kind === 'turret' ? 52 : 40) * base.s;
    if (wdt < 2) return;
    c.fillStyle = 'rgba(10,20,26,0.3)';
    c.beginPath(); c.ellipse(base.x + wdt * 0.7, base.y, wdt * 1.15, wdt * 0.3, 0, 0, 7); c.fill();
    const grad = c.createLinearGradient(base.x - wdt / 2, 0, base.x + wdt / 2, 0);
    grad.addColorStop(0, '#4c4238'); grad.addColorStop(0.5, '#8a7a63'); grad.addColorStop(1, '#57493a');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(base.x - wdt / 2, base.y); c.lineTo(base.x - wdt * 0.32, top.y);
    c.lineTo(base.x + wdt * 0.32, top.y); c.lineTo(base.x + wdt / 2, base.y);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(30,22,16,0.6)'; c.lineWidth = Math.max(1.5, 3 * base.s); c.stroke();
    // Hazard stripes near the top: the shared danger language.
    c.save();
    c.beginPath(); c.rect(base.x - wdt / 2, top.y, wdt, Math.max(8, 34 * base.s)); c.clip();
    for (let i = -2; i < 6; i++) {
      c.fillStyle = i % 2 ? '#e4572e' : '#f6f1e7';
      c.beginPath();
      const sx = base.x - wdt / 2 + i * wdt * 0.34;
      c.moveTo(sx, top.y + 40 * base.s); c.lineTo(sx + wdt * 0.2, top.y); c.lineTo(sx + wdt * 0.37, top.y); c.lineTo(sx + wdt * 0.17, top.y + 40 * base.s);
      c.closePath(); c.fill();
    }
    c.restore();
    if (hz.kind === 'turret') {
      const r = 30 * base.s;
      c.fillStyle = '#37414f';
      c.beginPath(); c.arc(top.x, top.y - r * 0.3, r, Math.PI, 0); c.fill();
      c.strokeStyle = '#1d242e'; c.lineWidth = Math.max(2, 5 * base.s);
      const aim = Math.atan2(585 - (top.y - r * 0.3), W / 2 - top.x);
      c.beginPath(); c.moveTo(top.x, top.y - r * 0.3);
      c.lineTo(top.x + Math.cos(aim) * r * 1.9, top.y - r * 0.3 + Math.sin(aim) * r * 1.9); c.stroke();
      // Lock warning: shrinking reticle + line to the plane.
      if (hz.lock > 0.05 && !hz.fired) {
        const k = clamp(hz.lock / 1.15, 0, 1);
        c.strokeStyle = `rgba(255,60,50,${0.35 + k * 0.6})`;
        c.lineWidth = 2; c.setLineDash([7, 7]);
        c.beginPath(); c.moveTo(top.x, top.y - r * 0.3); c.lineTo(W / 2, 585); c.stroke();
        c.setLineDash([]);
        c.strokeStyle = '#ff4b3e'; c.lineWidth = 4;
        const rr = 90 - k * 48;
        c.beginPath(); c.arc(W / 2, 585, rr, 0, 7); c.stroke();
        c.font = '900 26px "Segoe UI",sans-serif'; c.textAlign = 'center';
        c.fillStyle = '#ff6b5e';
        c.fillText('⚠ LOCK', W / 2, 585 - rr - 14);
      }
    } else {
      // Blinking beacon on tower tops.
      if (Math.sin(this.time * 4 + hz.z) > 0) {
        c.fillStyle = '#ff4b3e';
        c.shadowColor = '#ff4b3e'; c.shadowBlur = 14;
        c.beginPath(); c.arc(top.x, top.y - 8 * base.s, Math.max(3, 7 * base.s), 0, 7); c.fill();
        c.shadowBlur = 0;
      }
    }
    void st;
  }

  drawPlane(game) {
    const c = this.ctx, p = game.plane;
    const cx = W / 2, cy = 585 + Math.sin(this.time * 2.1) * 4 - p.pitch * 16;
    // Contrails: the flight path made visible.
    c.save();
    for (const side of [-1, 1]) {
      const grad = c.createLinearGradient(cx + side * 120, cy + 26, cx + side * 210, cy + 190);
      grad.addColorStop(0, 'rgba(255,255,255,0.65)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = grad; c.lineWidth = game.boosting ? 9 : 6; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx + side * (118 - p.bank * side * 26), cy + 24 + p.bank * side * 30);
      c.quadraticCurveTo(cx + side * 170, cy + 110, cx + side * (205 - p.bank * 90), cy + 205);
      c.stroke();
    }
    // Speed lines while boosting.
    if (game.boosting) {
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + this.time * 2;
        const r0 = 330 + (i % 4) * 60;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r0, 420 + Math.sin(a) * r0 * 0.62);
        c.lineTo(cx + Math.cos(a) * (r0 + 90), 420 + Math.sin(a) * (r0 + 90) * 0.62);
        c.stroke();
      }
    }
    c.translate(cx, cy);
    c.rotate(p.bank * 0.62);
    const squash = 1 - Math.abs(p.pitch) * 0.1;
    c.scale(1, squash);
    // Tail fin.
    c.fillStyle = '#c93b2e';
    c.beginPath(); c.moveTo(-6, -34); c.lineTo(0, -86); c.lineTo(16, -84); c.lineTo(12, -30); c.closePath(); c.fill();
    c.fillStyle = '#f6f1e7';
    c.beginPath(); c.moveTo(0, -86); c.lineTo(16, -84); c.lineTo(14, -66); c.lineTo(2, -68); c.closePath(); c.fill();
    // Horizontal stabilisers.
    c.fillStyle = '#a93226';
    c.beginPath(); c.moveTo(-72, -6); c.lineTo(-14, -20); c.lineTo(14, -20); c.lineTo(72, -6); c.lineTo(60, 8); c.lineTo(-60, 8); c.closePath(); c.fill();
    // Main wings with dihedral, bright tips.
    const wing = c.createLinearGradient(-190, 0, 190, 0);
    wing.addColorStop(0, '#e4572e'); wing.addColorStop(0.5, '#f2f0e6'); wing.addColorStop(1, '#e4572e');
    c.fillStyle = wing;
    c.beginPath();
    c.moveTo(-196, 34); c.quadraticCurveTo(-110, -2, -30, 2);
    c.lineTo(30, 2); c.quadraticCurveTo(110, -2, 196, 34);
    c.lineTo(182, 52); c.quadraticCurveTo(90, 26, 26, 30);
    c.lineTo(-26, 30); c.quadraticCurveTo(-90, 26, -182, 52);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(70,30,20,0.55)'; c.lineWidth = 3; c.stroke();
    // Wingtip lights.
    c.fillStyle = '#ff4b3e'; c.beginPath(); c.arc(-192, 40, 7, 0, 7); c.fill();
    c.fillStyle = '#37e08b'; c.beginPath(); c.arc(192, 40, 7, 0, 7); c.fill();
    // Fuselage.
    const body = c.createLinearGradient(-34, 0, 34, 0);
    body.addColorStop(0, '#b9c4cf'); body.addColorStop(0.42, '#ffffff'); body.addColorStop(1, '#93a5b5');
    c.fillStyle = body;
    c.beginPath(); c.ellipse(0, 6, 34, 58, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(40,55,70,0.6)'; c.lineWidth = 3; c.stroke();
    // Racing stripe and canopy.
    c.fillStyle = '#e4572e';
    c.beginPath(); c.ellipse(0, 34, 33, 15, 0, 0, Math.PI); c.fill();
    const canopy = c.createLinearGradient(0, -52, 0, 4);
    canopy.addColorStop(0, '#bfe6ff'); canopy.addColorStop(1, '#2c6ea8');
    c.fillStyle = canopy;
    c.beginPath(); c.ellipse(0, -24, 21, 30, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath(); c.ellipse(-7, -36, 7, 13, -0.4, 0, 7); c.fill();
    // Exhaust glow.
    const glow = c.createRadialGradient(0, 62, 2, 0, 62, game.boosting ? 46 : 26);
    glow.addColorStop(0, game.boosting ? 'rgba(140,220,255,0.95)' : 'rgba(255,180,90,0.8)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = glow; c.fillRect(-50, 20, 100, 90);
    c.restore();
  }

  drawHud(game, st) {
    const c = this.ctx;
    const panel = (x, y, w, h) => {
      c.fillStyle = 'rgba(9,16,34,0.66)';
      c.strokeStyle = 'rgba(150,200,240,0.5)'; c.lineWidth = 2;
      c.beginPath(); c.roundRect(x, y, w, h, 12); c.fill(); c.stroke();
    };
    // Top-left: stage, rings, stars.
    panel(22, 20, 300, 96);
    c.textAlign = 'left';
    c.fillStyle = '#ffd166'; c.font = '900 25px "Segoe UI",sans-serif';
    c.fillText(st.name.toUpperCase(), 40, 52);
    c.fillStyle = '#eaf4ff'; c.font = '700 21px "Segoe UI",sans-serif';
    c.fillText(`◎ Rings ${game.ringsDone}/${st.rings}`, 40, 84);
    c.fillStyle = '#7ef0d4';
    c.fillText(`★ ${game.starsDone}`, 196, 84);
    if (game.combo >= 2) { c.fillStyle = '#ffb37a'; c.fillText(`COMBO ×${game.combo}`, 40, 108); }
    // Top-right: score, time, hull.
    panel(W - 322, 20, 300, 96);
    c.textAlign = 'right';
    c.fillStyle = '#eaf4ff'; c.font = '900 30px "Segoe UI",sans-serif';
    c.fillText(game.score.toLocaleString('en-US'), W - 40, 56);
    const urgent = game.timeLeft < 12;
    c.fillStyle = urgent && Math.sin(this.time * 8) > 0 ? '#ff6b5e' : '#ffd166';
    c.font = '900 26px "Segoe UI",sans-serif';
    c.fillText('⏱ ' + Math.max(0, Math.ceil(game.timeLeft)) + 's', W - 40, 90);
    c.textAlign = 'left';
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i < game.hull ? '#ff6b5e' : 'rgba(255,255,255,0.18)';
      c.font = '24px "Segoe UI",sans-serif';
      c.fillText('♥', W - 300 + i * 30, 90);
    }
    // Bottom-left instruments: speed, altitude, heading — always lit.
    panel(22, H - 132, 330, 110);
    const gauge = (x, label, value, unit, frac, color) => {
      c.fillStyle = '#9fc6e8'; c.font = '700 15px "Segoe UI",sans-serif'; c.textAlign = 'center';
      c.fillText(label, x, H - 104);
      c.fillStyle = '#ffffff'; c.font = '900 34px "Segoe UI",sans-serif';
      c.fillText(value, x, H - 66);
      c.fillStyle = '#9fc6e8'; c.font = '700 14px "Segoe UI",sans-serif';
      c.fillText(unit, x, H - 46);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath(); c.roundRect(x - 42, H - 40, 84, 8, 4); c.fill();
      c.fillStyle = color;
      c.beginPath(); c.roundRect(x - 42, H - 40, 84 * clamp(frac, 0, 1), 8, 4); c.fill();
    };
    gauge(82, 'SPEED', Math.round(game.speed), 'KT', game.speed / 210, '#7ef0d4');
    gauge(187, 'ALTITUDE', game.altitude, 'FT', (game.altitude - 360) / 1700, '#ffd166');
    gauge(292, 'HEADING', String(game.heading).padStart(3, '0') + '°', 'HDG', game.heading / 360, '#ffb37a');
    // Bottom-right: energy bar and controls hint.
    panel(W - 352, H - 132, 330, 110);
    c.textAlign = 'left';
    c.fillStyle = '#9fc6e8'; c.font = '700 15px "Segoe UI",sans-serif';
    c.fillText('BOOST ENERGY — SHIFT', W - 330, H - 104);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.beginPath(); c.roundRect(W - 330, H - 92, 286, 18, 9); c.fill();
    const eg = c.createLinearGradient(W - 330, 0, W - 44, 0);
    eg.addColorStop(0, '#2ea8e0'); eg.addColorStop(1, '#7ef0d4');
    c.fillStyle = eg;
    c.beginPath(); c.roundRect(W - 330, H - 92, 286 * game.energy / 100, 18, 9); c.fill();
    c.fillStyle = '#cfe6f7'; c.font = '600 16px "Segoe UI",sans-serif';
    c.fillText('WASD / mouse steer · SPACE brake', W - 330, H - 52);
    c.fillText('P pause · R restart · M mute', W - 330, H - 30);
    // Artificial horizon, centre-bottom, small.
    c.save();
    c.translate(W / 2, H - 74);
    c.beginPath(); c.arc(0, 0, 44, 0, 7); c.clip();
    c.rotate(-game.plane.bank * 0.62);
    c.fillStyle = '#3d7fb8'; c.fillRect(-60, -60 + game.plane.pitch * 18, 120, 60);
    c.fillStyle = '#7a5230'; c.fillRect(-60, game.plane.pitch * 18, 120, 60);
    c.strokeStyle = '#ffffff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-60, game.plane.pitch * 18); c.lineTo(60, game.plane.pitch * 18); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(180,220,250,0.8)'; c.lineWidth = 3;
    c.beginPath(); c.arc(W / 2, H - 74, 44, 0, 7); c.stroke();
    c.strokeStyle = '#ffd166'; c.lineWidth = 4;
    c.beginPath();
    c.moveTo(W / 2 - 26, H - 74); c.lineTo(W / 2 - 8, H - 74); c.lineTo(W / 2, H - 66); c.lineTo(W / 2 + 8, H - 74); c.lineTo(W / 2 + 26, H - 74);
    c.stroke();
  }

  drawBanner(text) {
    const c = this.ctx;
    c.save();
    c.globalAlpha = clamp(this.bannerAlpha(), 0, 1);
    c.font = '900 34px "Segoe UI",sans-serif'; c.textAlign = 'center';
    const w = c.measureText(text).width + 56;
    c.fillStyle = 'rgba(9,16,34,0.72)';
    c.beginPath(); c.roundRect(W / 2 - w / 2, 132, w, 56, 14); c.fill();
    c.strokeStyle = 'rgba(255,209,102,0.7)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#ffe9b8';
    c.fillText(text, W / 2, 170);
    c.restore();
  }
  bannerAlpha() { return 1; }

  overlay(title, sub) {
    const c = this.ctx;
    c.fillStyle = 'rgba(6,10,24,0.62)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffffff'; c.font = '900 72px "Segoe UI",sans-serif';
    c.fillText(title, W / 2, 380);
    c.fillStyle = '#cfe6f7'; c.font = '600 24px "Segoe UI",sans-serif';
    c.fillText(sub, W / 2, 432);
  }

  drawTitle(game) {
    const c = this.ctx;
    c.fillStyle = 'rgba(6,10,24,0.34)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 18;
    c.fillStyle = '#ffd166'; c.font = '900 92px "Segoe UI",sans-serif';
    c.fillText('SKYLINE COURIER', W / 2, 168);
    c.shadowBlur = 0;
    c.fillStyle = '#ffffff'; c.font = '800 30px "Segoe UI",sans-serif';
    c.fillText('R I N G   R U N', W / 2, 214);
    c.fillStyle = '#eaf4ff'; c.font = '600 22px "Segoe UI",sans-serif';
    c.fillText('Thread the gold checkpoint rings over coast, canyon and storm summit.', W / 2, 262);
    // Three how-to cards.
    const cards = [
      ['✈ STEER', 'WASD / arrows', 'or move the mouse'],
      ['◎ RINGS', 'Gold rings score', 'miss = −3 seconds'],
      ['⚡ BOOST', 'SHIFT burns energy', 'rings refill it'],
      ['⚠ DODGE', 'Towers, balloons', 'turret lock = move!'],
    ];
    cards.forEach((card, i) => {
      const x = W / 2 - 470 + i * 245, y = 640;
      c.fillStyle = 'rgba(9,16,34,0.78)';
      c.strokeStyle = 'rgba(150,200,240,0.55)'; c.lineWidth = 2;
      c.beginPath(); c.roundRect(x, y, 225, 104, 14); c.fill(); c.stroke();
      c.fillStyle = '#ffd166'; c.font = '900 24px "Segoe UI",sans-serif';
      c.fillText(card[0], x + 112, y + 38);
      c.fillStyle = '#eaf4ff'; c.font = '600 18px "Segoe UI",sans-serif';
      c.fillText(card[1], x + 112, y + 66);
      c.fillText(card[2], x + 112, y + 90);
    });
    const pulse = 1 + Math.sin(this.time * 4) * 0.03;
    c.save(); c.translate(W / 2, 596); c.scale(pulse, pulse);
    c.fillStyle = '#e4572e';
    c.beginPath(); c.roundRect(-190, -34, 380, 68, 34); c.fill();
    c.strokeStyle = '#ffd166'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#ffffff'; c.font = '900 30px "Segoe UI",sans-serif';
    c.fillText('▶  CLICK OR PRESS ENTER', 0, 11);
    c.restore();
    void game;
  }

  drawStageClear(game) {
    const c = this.ctx;
    c.fillStyle = 'rgba(6,10,24,0.55)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#7ef0d4'; c.font = '900 68px "Segoe UI",sans-serif';
    c.fillText('STAGE CLEAR!', W / 2, 300);
    c.fillStyle = '#ffffff'; c.font = '700 28px "Segoe UI",sans-serif';
    c.fillText(`${game.stageDef.name} · Rings ${game.ringsDone}/${game.stageDef.rings} · Stars ${game.starsDone}`, W / 2, 360);
    c.fillText(`Time bonus +${game.lastTimeBonus || 0} · Score ${game.score.toLocaleString('en-US')}`, W / 2, 404);
    c.fillStyle = '#ffd166'; c.font = '900 30px "Segoe UI",sans-serif';
    c.fillText('ENTER — next stage: ' + STAGES[game.stage + 1].name, W / 2, 486);
  }

  drawEnd(game, won) {
    const c = this.ctx;
    c.fillStyle = won ? 'rgba(8,26,20,0.55)' : 'rgba(30,8,10,0.58)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = won ? '#ffd166' : '#ff8a7a';
    c.font = '900 84px "Segoe UI",sans-serif';
    c.fillText(won ? '🏆 DELIVERY COMPLETE!' : '✈ FLIGHT ENDED', W / 2, 280);
    if (!won && game.endReason) {
      c.fillStyle = '#ffd9d2'; c.font = '700 26px "Segoe UI",sans-serif';
      c.fillText(game.endReason, W / 2, 332);
    }
    const stats = [
      ['Final score', game.score.toLocaleString('en-US')],
      ['Rings threaded', String(game.totalRings)],
      ['Stars collected', String(game.totalStars)],
      ['Best combo', '×' + game.bestCombo],
    ];
    stats.forEach((row, i) => {
      const y = 410 + i * 52;
      c.fillStyle = 'rgba(9,16,34,0.72)';
      c.beginPath(); c.roundRect(W / 2 - 260, y - 36, 520, 46, 10); c.fill();
      c.textAlign = 'left'; c.fillStyle = '#9fc6e8'; c.font = '700 22px "Segoe UI",sans-serif';
      c.fillText(row[0], W / 2 - 230, y - 4);
      c.textAlign = 'right'; c.fillStyle = '#ffffff'; c.font = '900 26px "Segoe UI",sans-serif';
      c.fillText(row[1], W / 2 + 230, y - 4);
      c.textAlign = 'center';
    });
    c.fillStyle = '#ffd166'; c.font = '900 30px "Segoe UI",sans-serif';
    c.fillText('ENTER — fly again', W / 2, 680);
  }
}
