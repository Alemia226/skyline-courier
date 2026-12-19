// Boot, input wiring and the animation loop for Skyline Courier.
import { FlightGame } from './engine.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();
const game = new FlightGame(sound);
const renderer = new Renderer(ctx);

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'brake',
};

function confirm() {
  sound.ensure();
  if (game.screen === 'title' || game.screen === 'victory' || game.screen === 'defeat') game.startRun();
  else if (game.screen === 'stageclear') game.nextStage();
}

window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { game.keys.add(KEYMAP[e.code]); e.preventDefault(); }
  if (e.code === 'Enter') confirm();
  if (e.code === 'KeyM') { sound.ensure(); sound.muted = !sound.muted; game.showBanner(sound.muted ? 'Sound off' : 'Sound on'); }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (game.screen === 'flying') game.screen = 'paused';
    else if (game.screen === 'paused') game.screen = 'flying';
  }
  if (e.code === 'KeyR' && (game.screen === 'flying' || game.screen === 'paused')) {
    game.resetStage(game.stage);
    game.screen = 'flying';
  }
});
window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) game.keys.delete(KEYMAP[e.code]); });

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  game.mouse = {
    x: ((e.clientX - rect.left) / rect.width - 0.5) * 1280,
    y: ((e.clientY - rect.top) / rect.height - 0.5) * 800,
  };
});
canvas.addEventListener('pointerleave', () => { game.mouse = null; });
canvas.addEventListener('pointerdown', () => { sound.ensure(); if (game.screen !== 'flying') confirm(); });

// Demo autopilot for the title backdrop: the plane cruises the corridor.
function titleCruise(dt) {
  const ring = game.nextRing;
  game.plane.z += 92 * dt;
  if (ring) {
    game.plane.x += (ring.x - game.plane.x) * Math.min(1, dt * 1.4);
    game.plane.y += (ring.y - game.plane.y) * Math.min(1, dt * 1.4);
    game.plane.bank = Math.max(-1, Math.min(1, (ring.x - game.plane.x) / 160));
    if (game.plane.z > ring.z) { ring.passed = true; game.ringsDone++; }
  }
  if (game.plane.z > game.course.length - 200) game.resetStage(0, true);
  game.speed = 118 + Math.sin(performance.now() / 900) * 8;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.screen === 'title') titleCruise(dt);
  else game.update(dt);
  renderer.draw(game, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handle for automated play-testing and screenshot staging.
window.SKYLINE = { game, sound, confirm };
