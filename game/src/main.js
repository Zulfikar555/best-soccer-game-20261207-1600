// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full-time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER, EVENT_PASS, EVENT_SAVE, EVENT_WHISTLE, PHASE_FULLTIME } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createSound } from './sound.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try { return window.localStorage.getItem(BEST_KEY) ?? ''; } catch { return ''; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, value); } catch { /* Storage can be off. */ }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (action) => {
    if (action === ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
    } else if (action === ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    } else if (action === ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) startGame();
      else if (screen === SCREEN_OVER) startGame();
    }
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let prevEvents = [];

  function announce(message) { status.textContent = message; }

  function startGame() {
    sound.unlock(); sound.crowdStart();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Kick off! Volt Strikers vs Azure Comets.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = `VOLT ${world.state.score.home} – ${world.state.score.away} AZUR`;
    if (!best || result !== best) { best = result; saveBest(best); }
    announce(`Full time. ${result}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (screen === SCREEN_PLAY) {
      const frameInput = input.read();
      accumulator += elapsed;
      let guard = 0;
      while (accumulator >= STEP && guard < 8) {
        const events = world.step(STEP, frameInput);
        accumulator -= STEP;
        guard += 1;
        const evs = world.state.events;
        for (const e of evs) {
          if (e.type === 'goal') { sound.goal(); sound.crowdSwell(); announce(world.state.goalMsg); }
          if (e.type === 'shot') sound.kick(0.7);
          if (e.type === 'pass') sound.pass();
          if (e.type === 'tackle') sound.tackle();
          if (e.type === 'save') { sound.save(); announce('What a save!'); }
          if (e.type === 'post') sound.post();
          if (e.type === 'whistle') sound.whistle(world.state.phase === PHASE_FULLTIME ? 3 : 1);
        }
        if (events & EVENT_OVER) endGame();
        prevEvents = evs;
      }
      // Aim follows the mouse while charging.
      const st = world.state;
      if (frameInput.shootHeld || st.charging) { st.aimX = frameInput.aimX; st.aimY = frameInput.aimY; }
    } else if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      input.read(); // Drain edges so Enter does not double-fire.
    }
    renderer.draw(world.state, screen, best);
  }

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
