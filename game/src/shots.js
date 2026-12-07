// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by the same AI that
// drives every non-controlled player (the controlled striker is AI-driven too here), so
// the frame is what a real match looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 47;
const GOAL_LIMIT_SECONDS = 170;
const END_LIMIT_SECONDS = 400;

const AUTO = { mx: 0, my: 0, sprint: false, shootHeld: false, shootReleased: false, pass: false, tackle: false, switchPlayer: false, auto: true };

/** Set `world` to the named scene and return the screen to draw over it. */
export function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, AUTO);
    return { screen: SCREEN_TITLE, best: 'VOLT 2 – 1 AZUR' };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) world.step(STEP, AUTO);
    // If the window landed on a goal celebration, play through it to open play so
    // this frame shows the match in flow, not a second goal banner.
    let guard = 0;
    while (st.phase !== 'play' && guard < 600) { world.step(STEP, AUTO); guard += 1; }
    for (let i = 0; i < 120; i += 1) world.step(STEP, AUTO);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'goal') {
    for (let i = 0; i < GOAL_LIMIT_SECONDS / STEP; i += 1) {
      world.step(STEP, AUTO);
      if (st.phase === PHASE_GOAL) break;
    }
    // Freeze mid-celebration so the GOAL! banner and confetti show.
    if (st.phase === PHASE_GOAL) st.phaseT = 1.2;
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // end: play the whole match out.
  for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
    world.step(STEP, AUTO);
    if (st.phase === PHASE_FULLTIME) break;
  }
  return { screen: SCREEN_OVER, best: `VOLT ${st.score.home} – ${st.score.away} AZUR` };
}
