// Flight model, course logic, collisions and stage flow.
import { STAGES, buildCourse, clamp } from './levels.js';

export class FlightGame {
  constructor(sound) {
    this.sound = sound;
    this.screen = 'title'; // title | flying | paused | stageclear | victory | defeat
    this.stage = 0;
    this.score = 0;
    this.totalRings = 0;
    this.totalStars = 0;
    this.bestCombo = 0;
    this.keys = new Set();
    this.mouse = null;
    this.resetStage(0, true);
  }

  resetStage(stage, fresh = false) {
    this.stage = stage;
    const st = STAGES[stage];
    this.course = buildCourse(stage);
    this.plane = { x: 0, y: 0, z: 0, vx: 0, vy: 0, bank: 0, pitch: 0 };
    this.speed = 118;           // knots on the HUD, world units per second scaled
    this.energy = 70;
    this.hull = 3;
    this.timeLeft = st.time;
    this.elapsed = 0;
    this.combo = 0;
    this.ringsDone = 0;
    this.starsDone = 0;
    this.banner = '';
    this.bannerT = 0;
    this.shake = 0;
    this.flash = 0;
    this.lockWarn = 0;
    this.tracers = [];
    this.particles = [];
    if (fresh) { this.score = 0; this.totalRings = 0; this.totalStars = 0; this.bestCombo = 0; }
  }

  startRun() {
    this.resetStage(0, true);
    this.screen = 'flying';
    this.showBanner(STAGES[0].name + ' — fly the gold rings!');
  }

  showBanner(text) { this.banner = text; this.bannerT = 2.6; }

  get stageDef() { return STAGES[this.stage]; }
  get nextRing() { return this.course.rings.find(r => !r.passed && !r.missed) || null; }
  get altitude() { return Math.round(1200 + this.plane.y * 6); }
  get heading() { return Math.round((90 + this.plane.vx * 0.12 + 360) % 360); }

  update(dt) {
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.5);
    this.updateParticles(dt);
    if (this.screen !== 'flying') { this.sound.setEngine(0, false); return; }

    const p = this.plane, st = this.stageDef;
    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) return this.finishStage(false, 'Out of time');

    // Steering: arrows / WASD, or mouse position relative to centre.
    let ax = 0, ay = 0;
    if (this.keys.has('left')) ax -= 1;
    if (this.keys.has('right')) ax += 1;
    if (this.keys.has('up')) ay += 1;
    if (this.keys.has('down')) ay -= 1;
    if (this.mouse) {
      ax += clamp(this.mouse.x / 320, -1, 1);
      ay += clamp(-this.mouse.y / 240, -1, 1);
    }
    const wind = Math.sin(this.elapsed * 0.7) * st.wind * 26;
    p.vx += (ax * 300 + wind - p.vx * 2.6) * dt;
    p.vy += (ay * 240 - p.vy * 2.8) * dt;
    p.x = clamp(p.x + p.vx * dt, -320, 320);
    p.y = clamp(p.y + p.vy * dt, -140, 170);
    p.bank += (clamp(p.vx / 190, -1, 1) - p.bank) * Math.min(1, dt * 6);
    p.pitch += (clamp(p.vy / 170, -1, 1) - p.pitch) * Math.min(1, dt * 6);

    const boosting = (this.keys.has('boost')) && this.energy > 1;
    const braking = this.keys.has('brake');
    const target = boosting ? 205 : braking ? 76 : 124;
    this.speed += (target - this.speed) * Math.min(1, dt * 1.8);
    if (boosting) this.energy = Math.max(0, this.energy - dt * 26);
    else this.energy = Math.min(100, this.energy + dt * 5);
    this.boosting = boosting;
    p.z += this.speed * dt;
    this.sound.setEngine(this.speed / 210, true);

    this.checkRings();
    this.checkStars();
    this.checkHazards(dt);
    if (this.screen === 'flying' && p.z >= this.course.length) {
      const need = Math.ceil(st.rings * 0.6);
      this.finishStage(this.ringsDone >= need, this.ringsDone >= need ? '' : 'Too many rings missed');
    }
  }

  checkRings() {
    const p = this.plane;
    for (const ring of this.course.rings) {
      if (ring.passed || ring.missed || p.z < ring.z) continue;
      const d = Math.hypot(p.x - ring.x, p.y - ring.y);
      if (d <= ring.r) {
        ring.passed = true;
        this.ringsDone++; this.totalRings++;
        this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
        const gained = 250 + this.combo * 50 + (this.boosting ? 100 : 0);
        this.score += gained;
        this.energy = Math.min(100, this.energy + 22);
        this.burst(ring.x, ring.y, ring.z, '#ffd166', 22);
        this.floatText('+' + gained, ring.x, ring.y + 70, ring.z, '#ffd166');
        this.sound.ring();
      } else {
        ring.missed = true;
        this.combo = 0;
        this.timeLeft = Math.max(1, this.timeLeft - 3);
        this.floatText('MISS −3s', ring.x, ring.y + 70, ring.z, '#ff7a6b');
        this.sound.miss();
      }
    }
  }

  checkStars() {
    const p = this.plane;
    for (const star of this.course.stars) {
      if (star.taken || Math.abs(p.z - star.z) > 14) continue;
      if (Math.hypot(p.x - star.x, p.y - star.y) < 52) {
        star.taken = true;
        this.starsDone++; this.totalStars++;
        this.score += 400;
        this.energy = Math.min(100, this.energy + 30);
        this.burst(star.x, star.y, star.z, '#7ef0d4', 16);
        this.floatText('+400 STAR', star.x, star.y + 60, star.z, '#7ef0d4');
        this.sound.star();
      }
    }
  }

  checkHazards(dt) {
    const p = this.plane;
    this.lockWarn = 0;
    for (const hz of this.course.hazards) {
      const dz = hz.z - p.z;
      if (hz.kind === 'turret' && !hz.fired && dz > 60 && dz < 620) {
        hz.lock += dt;
        this.lockWarn = Math.max(this.lockWarn, hz.lock);
        if (Math.floor(hz.lock * 4) !== Math.floor((hz.lock - dt) * 4)) this.sound.warn();
        if (hz.lock > 1.15) {
          hz.fired = true;
          this.tracers.push({ x: hz.x, y: hz.y + 40, z: hz.z, tx: p.x, ty: p.y, tz: p.z + 130, t: 0 });
          this.sound.shot();
          if (Math.abs(p.vx) < 55 && Math.abs(p.vy) < 45) this.damage('Flak hit — keep moving!');
          else this.floatText('EVADED!', p.x, p.y + 80, p.z + 60, '#aef2c8');
        }
      }
      if (hz.hit || Math.abs(dz) > 16) continue;
      let hit = false;
      if (hz.kind === 'tower') hit = Math.abs(p.x - hz.x) < 34 && p.y < hz.y + hz.h;
      if (hz.kind === 'balloon') hit = Math.hypot(p.x - hz.x, p.y - hz.y) < 56;
      if (hz.kind === 'turret') hit = Math.abs(p.x - hz.x) < 36 && p.y < hz.y + hz.h;
      if (hit) { hz.hit = true; this.damage(hz.kind === 'balloon' ? 'Balloon collision!' : 'Clipped a tower!'); }
    }
    for (const tr of this.tracers) tr.t += dt * 2.4;
    this.tracers = this.tracers.filter(tr => tr.t < 1);
  }

  damage(reason) {
    if (this.screen !== 'flying') return;
    this.hull--;
    this.combo = 0;
    this.shake = 1;
    this.flash = 1;
    this.sound.hit();
    this.burst(this.plane.x, this.plane.y, this.plane.z + 30, '#ff9a5c', 26);
    if (this.hull <= 0) this.finishStage(false, reason + ' Hull gone.');
    else this.showBanner(reason + ' Hull ' + this.hull + '/3');
  }

  finishStage(won, reason) {
    this.sound.setEngine(0, false);
    if (!won) { this.screen = 'defeat'; this.endReason = reason; return; }
    const timeBonus = Math.round(this.timeLeft) * 20;
    this.score += timeBonus;
    this.lastTimeBonus = timeBonus;
    if (this.stage >= STAGES.length - 1) { this.screen = 'victory'; this.sound.fanfare(); }
    else this.screen = 'stageclear';
  }

  nextStage() {
    this.resetStage(this.stage + 1);
    this.screen = 'flying';
    this.showBanner(this.stageDef.name + ' — ' + this.stageDef.sub);
  }

  burst(x, y, z, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 90;
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 0, life: 0.7, color, size: 3 + Math.random() * 4 });
    }
  }

  floatText(text, x, y, z, color) {
    this.particles.push({ text, x, y, z, vx: 0, vy: 42, vz: 0, life: 1.15, color, size: 30 });
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    }
    this.particles = this.particles.filter(pt => pt.life > 0);
  }
}
