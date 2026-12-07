// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Pitch geometry (top-down, goals on the left and right). */
export const PITCH = {
  x: 70, y: 60, w: 1140, h: 600,
  goalDepth: 26, goalWidth: 170,
  centreR: 92, penaltyW: 150, penaltyH: 300, sixYardW: 70, sixYardH: 190,
  spotDist: 96,
};

/** A match half, in real seconds of play (shown as 45 game-minutes). */
export const HALF_SECONDS = 90;

export const PLAYER = {
  radius: 15,
  speed: 250,
  sprint: 335,
  accel: 2600,
  kickPower: 620,
  maxShotPower: 980,
  chargeTime: 0.9,
  tackleRadius: 44,
  tackleCooldown: 0.6,
  passSpeed: 560,
  controlRadius: 26,
};

export const BALL = {
  radius: 9,
  friction: 0.98, // per-second velocity retention factor applied as pow(friction, dt*60)
  maxSpeed: 1150,
  dribbleSpeed: 300,
};

export const TEAM = {
  home: { name: 'VOLT', full: 'Volt Strikers', colour: '#ffb020', dark: '#c47f00', num: '7' },
  away: { name: 'AZUR', full: 'Azure Comets', colour: '#22c8f5', dark: '#0a7ea6', num: '9' },
};

/** Formations: [x, y] in pitch fractions (0..1 across, 0..1 down), home attacks right. */
export const FORMATION = [
  [0.10, 0.50], // GK
  [0.28, 0.22], // DF
  [0.28, 0.78], // DF
  [0.50, 0.38], // MF
  [0.50, 0.62], // MF
  [0.68, 0.50], // FW (captain, controlled at kickoff)
];

export const PALETTE = {
  pitchA: '#1f7a37',
  pitchB: '#1a6b30',
  pitchEdge: '#0d3d1e',
  line: '#f4f7f2',
  crowdA: '#e8b64c',
  crowdB: '#d95f4b',
  crowdC: '#5fb4d9',
  crowdD: '#9b7ed9',
  ball: '#ffffff',
  ballShadow: 'rgba(0,0,0,0.35)',
  panel: 'rgba(8, 20, 12, 0.88)',
  text: '#f4f7f2',
  muted: '#b9c8bd',
  accent: '#ffb020',
  goalFlash: '#ffd94d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'volt-strikers.best';
