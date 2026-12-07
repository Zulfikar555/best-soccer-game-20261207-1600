// The match simulation: a 6-a-side top-down soccer game (5 outfield + goalkeeper each).
// Fixed-step, seeded, no DOM: the renderer paints `state`, the input layer feeds one
// `input` object per step, and `?shot=` scenes drive it with an autopilot instead.
import { BALL, FORMATION, HALF_SECONDS, PITCH, PLAYER, STEP, TEAM } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_WHISTLE = 4;
export const EVENT_SAVE = 8;
export const EVENT_PASS = 16;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_SETPIECE = 'setpiece';

const GOAL_HALF = PITCH.goalWidth / 2;
const PITCH_CX = PITCH.x + PITCH.w / 2;
const PITCH_CY = PITCH.y + PITCH.h / 2;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function len(x, y) { return Math.sqrt(x * x + y * y) || 1; }

function makePlayer(team, index, random) {
  const f = FORMATION[index];
  const attackRight = team === 'home';
  const fx = attackRight ? f[0] : 1 - f[0];
  return {
    team, index, role: index === 0 ? 'GK' : index <= 2 ? 'DF' : index <= 4 ? 'MF' : 'FW',
    number: index === 0 ? 1 : index + 1,
    x: PITCH.x + fx * PITCH.w, y: PITCH.y + f[1] * PITCH.h,
    vx: 0, vy: 0, homeX: PITCH.x + fx * PITCH.w, homeY: PITCH.y + f[1] * PITCH.h,
    tackleCd: 0, shootCd: 0, passCd: 0, stumble: 0, celebrate: 0,
    name: team === 'home'
      ? ['Raka', 'Dimas', 'Bima', 'Fajar', 'Yoga', 'Arka'][index]
      : ['Liam', 'Noah', 'Ezra', 'Milo', 'Finn', 'Kai'][index],
    seedJitter: random(),
  };
}

export function createWorld(random) {
  const state = {
    players: [], ball: { x: PITCH_CX, y: PITCH_CY, vx: 0, vy: 0, owner: null, lastTouch: 'home', spin: 0 },
    score: { home: 0, away: 0 },
    clock: 0, half: 1,
    phase: PHASE_KICKOFF, phaseT: 0,
    controlled: 5, // home FW at kickoff
    charge: 0, charging: false, aimX: 0, aimY: 0,
    flow: 0, passChain: 0, ballTime: 0, gkGrace: 0,
    scorer: null, goalMsg: '', setPiece: null, lastShooter: null,
    shots: { home: 0, away: 0 }, onTarget: { home: 0, away: 0 },
    saves: { home: 0, away: 0 }, passes: { home: 0, away: 0 },
    events: [], log: [],
    best: 0,
  };

  function resetPositions(kickoffTeam) {
    for (const p of state.players) {
      p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; p.tackleCd = 0; p.shootCd = 0; p.stumble = 0; p.celebrate = 0;
    }
    // Kickoff team lines up around the centre spot.
    const kicker = state.players.find((p) => p.team === kickoffTeam && p.index === 5);
    const partner = state.players.find((p) => p.team === kickoffTeam && p.index === 4);
    kicker.x = PITCH_CX - (kickoffTeam === 'home' ? 26 : -26); kicker.y = PITCH_CY;
    partner.x = PITCH_CX + (kickoffTeam === 'home' ? 22 : -22); partner.y = PITCH_CY + 30;
    state.ball.x = PITCH_CX; state.ball.y = PITCH_CY; state.ball.vx = 0; state.ball.vy = 0;
    state.ball.owner = kicker; state.ball.lastTouch = kickoffTeam; state.ballTime = 0; state.lastShooter = null;
    state.controlled = kickoffTeam === 'home' ? 5 : state.controlled;
    state.charge = 0; state.charging = false;
  }

  function reset() {
    state.players = [];
    for (let i = 0; i < 6; i += 1) state.players.push(makePlayer('home', i, random));
    for (let i = 0; i < 6; i += 1) state.players.push(makePlayer('away', i, random));
    state.score = { home: 0, away: 0 };
    state.clock = 0; state.half = 1; state.ballTime = 0;
    state.phase = PHASE_KICKOFF; state.phaseT = 0;
    state.flow = 0; state.passChain = 0;
    state.scorer = null; state.goalMsg = ''; state.setPiece = null; state.lastShooter = null;
    state.shots = { home: 0, away: 0 }; state.onTarget = { home: 0, away: 0 };
    state.saves = { home: 0, away: 0 }; state.passes = { home: 0, away: 0 };
    state.events = []; state.log = [];
    resetPositions('home');
  }

  function goalX(team) { return team === 'home' ? PITCH.x : PITCH.x + PITCH.w; }
  function attackDir(team) { return team === 'home' ? 1 : -1; }
  function oppGoal(team) { return team === 'home' ? { x: PITCH.x + PITCH.w, y: PITCH_CY } : { x: PITCH.x, y: PITCH_CY }; }

  function controlledPlayer() {
    return state.players.find((p) => p.team === 'home' && p.index === state.controlled);
  }

  function nearestHomeToBall() {
    let bestP = null, bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== 'home' || p.index === 0) continue;
      const d = dist(p.x, p.y, state.ball.x, state.ball.y);
      if (d < bestD) { bestD = d; bestP = p; }
    }
    return bestP;
  }

  function goalScored(team) {
    state.score[team] += 1;
    const scorer = state.lastShooter ?? (team === 'home' ? 'Arka' : 'Kai');
    state.scorer = { team, name: scorer, minute: clockMinute() };
    state.goalMsg = `${TEAM[team].name} GOAL! ${scorer} scores — ${state.score.home} : ${state.score.away}`;
    state.log.push(state.goalMsg);
    state.phase = PHASE_GOAL; state.phaseT = 0;
    state.flow = Math.min(100, state.flow + 25);
    for (const p of state.players) if (p.team === team) p.celebrate = 2.2;
    state.events.push({ type: 'goal', team });
    return EVENT_GOAL;
  }

  function clockMinute() {
    const total = (state.half - 1) * 45 + (state.clock / HALF_SECONDS) * 45;
    return Math.min(90, Math.floor(total) + 1);
  }

  function startSetPiece(kind, team, x, y) {
    state.setPiece = { kind, team, x, y };
    state.phase = PHASE_SETPIECE; state.phaseT = 0;
    const taker = state.players
      .filter((p) => p.team === team && p.index !== 0)
      .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
    taker.x = x - attackDir(team) * 18; taker.y = y;
    state.ball.x = x; state.ball.y = y; state.ball.vx = 0; state.ball.vy = 0;
    state.ball.owner = taker; state.ball.lastTouch = team; state.ballTime = 0; state.lastShooter = null;
    if (team === 'home') state.controlled = taker.index;
    state.log.push(`${kind} — ${TEAM[team].name}`);
  }

  function checkOutOfBounds() {
    const b = state.ball;
    const inMouth = Math.abs(b.y - PITCH_CY) < GOAL_HALF;
    // Goal: the ball's centre crosses the line inside the mouth. This check must come
    // first — a ball in the mouth is a goal, never a corner or goal kick.
    if (b.x < PITCH.x - 2 && inMouth) return goalScored('away');
    if (b.x > PITCH.x + PITCH.w + 2 && inMouth) return goalScored('home');
    // Goal line, outside the mouth: corner or goal kick.
    if (b.x < PITCH.x - 4 || b.x > PITCH.x + PITCH.w + 4) {
      const crossedLeft = b.x < PITCH.x;
      const attackingTeam = crossedLeft ? 'away' : 'home';
      const last = b.lastTouch;
      const gx = crossedLeft ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
      const gy = b.y < PITCH_CY ? PITCH.y + 30 : PITCH.y + PITCH.h - 30;
      if (last === attackingTeam) startSetPiece('Goal kick', last === 'home' ? 'away' : 'home', gx, PITCH_CY);
      else startSetPiece('Corner', attackingTeam, gx, gy);
      return 0;
    }
    // Sidelines: throw-in.
    if (b.y < PITCH.y - 4 || b.y > PITCH.y + PITCH.h + 4) {
      const team = b.lastTouch === 'home' ? 'away' : 'home';
      startSetPiece('Throw-in', team, clamp(b.x, PITCH.x + 20, PITCH.x + PITCH.w - 20), b.y < PITCH.y ? PITCH.y + 12 : PITCH.y + PITCH.h - 12);
      return 0;
    }
    return 0;
  }

  /** AI intent for one player: returns {x, y} desired direction (unit-ish) and optional action. */
  function aiIntent(p) {
    const b = state.ball;
    const goal = oppGoal(p.team);
    const myGoal = { x: goalX(p.team), y: PITCH_CY };
    const dir = attackDir(p.team);
    const ballDist = dist(p.x, p.y, b.x, b.y);
    const isCarrier = b.owner === p;
    const carrier = b.owner;

    if (p.role === 'GK') {
      // Rush: an opposing carrier right on the goal gets smothered — charge at them and
      // narrow the angle instead of waiting on the line.
      const carrier = b.owner;
      if (carrier && carrier.team !== p.team && dist(carrier.x, carrier.y, myGoal.x, myGoal.y) < 250) {
        const d = dist(p.x, p.y, carrier.x, carrier.y);
        if (d < 10) return { x: 0, y: 0 };
        return { x: (carrier.x - p.x) / d, y: (carrier.y - p.y) / d, sprint: true, dive: true };
      }
      // Stay on the line between ball and goal centre, step out when the ball is close.
      // Dive: when a loose ball races at the goal, sprint to its projected line.
      const incoming = !b.owner && Math.sign(b.vx) === -dir && len(b.vx, b.vy) > 300
        && Math.abs(b.x - myGoal.x) < 340;
      if (incoming) {
        const tHit = (myGoal.x - b.x) / (b.vx || 1);
        const iy = clamp(b.y + b.vy * tHit, PITCH_CY - GOAL_HALF - 10, PITCH_CY + GOAL_HALF + 10);
        const d = dist(p.x, p.y, myGoal.x + dir * 10, iy);
        if (d < 8) return { x: 0, y: 0 };
        return { x: (myGoal.x + dir * 10 - p.x) / d, y: (iy - p.y) / d, sprint: true, dive: true };
      }
      const t = clamp((dist(b.x, b.y, myGoal.x, myGoal.y) - 120) / 500, 0, 1);
      const gx = myGoal.x + dir * (14 + t * 120);
      const gy = clamp(PITCH_CY + (b.y - PITCH_CY) * 0.45, PITCH_CY - GOAL_HALF, PITCH_CY + GOAL_HALF);
      const d = dist(p.x, p.y, gx, gy);
      if (d < 6) return { x: 0, y: 0 };
      return { x: (gx - p.x) / d, y: (gy - p.y) / d, sprint: false };
    }

    if (isCarrier) {
      // The keeper never dribbles out: distribute at once.
      if (p.role === 'GK') return { x: 0, y: 0, action: 'pass' };
      // Dribble at the goal; shoot in range, pass when closed down.
      const dGoal = dist(p.x, p.y, goal.x, goal.y);
      const press = state.players.some((o) => o.team !== p.team && dist(o.x, o.y, p.x, p.y) < 70);
      // Shoot only with a lane: no OUTFIELD opponent standing between ball and goal
      // (the keeper is the target, not an obstacle — beating them is the point).
      const laneBlocked = state.players.some((o) => {
        if (o.team === p.team || o.role === 'GK') return false;
        const t = clamp(((o.x - p.x) * (goal.x - p.x) + (o.y - p.y) * (goal.y - p.y)) / (dGoal * dGoal || 1), 0, 1);
        const px = p.x + (goal.x - p.x) * t, py = p.y + (goal.y - p.y) * t;
        return dist(o.x, o.y, px, py) < 55 && t > 0.15;
      });
      if (dGoal < 240 && p.shootCd <= 0 && state.ballTime > 0.2 && !laneBlocked) return { x: 0, y: 0, action: 'shoot', power: clamp(1 - dGoal / 320, 0.45, 1) };
      if (press && p.passCd <= 0 && random() < 0.5) return { x: 0, y: 0, action: 'pass' };
      const dx = goal.x - p.x, dy = (goal.y - p.y) * 0.6 + (p.seedJitter - 0.5) * 60;
      const l = len(dx, dy);
      return { x: dx / l, y: dy / l, sprint: dGoal > 320 };
    }

    if (carrier && carrier.team === p.team) {
      // Teammate of the carrier: make a run ahead of the ball, stay onside-ish and spread out.
      const tx = clamp(b.x + dir * (120 + p.index * 30), PITCH.x + 30, PITCH.x + PITCH.w - 30);
      const ty = clamp(p.homeY + (b.y - PITCH_CY) * 0.35, PITCH.y + 30, PITCH.y + PITCH.h - 30);
      const d = dist(p.x, p.y, tx, ty);
      if (d < 10) return { x: 0, y: 0 };
      return { x: (tx - p.x) / d, y: (ty - p.y) / d };
    }

    if (!carrier) {
      // Loose ball: closest two chase, others hold shape.
      const rank = state.players.filter((q) => q.team === p.team && q.role !== 'GK')
        .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y)).indexOf(p);
      if (rank < 2) {
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < 8) return { x: 0, y: 0 };
        return { x: (b.x - p.x) / d, y: (b.y - p.y) / d, sprint: true };
      }
      return driftHome(p);
    }

    // Opponent has the ball: nearest two press, next cuts the passing lane, rest hold shape.
    const foes = state.players.filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
    const rank = foes.indexOf(p);
    if (rank <= 1) {
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      if (d < PLAYER.tackleRadius && p.tackleCd <= 0) return { x: 0, y: 0, action: 'tackle' };
      if (d < 8) return { x: 0, y: 0 };
      return { x: (carrier.x - p.x) / d, y: (carrier.y - p.y) / d, sprint: true };
    }
    if (rank === 2) {
      // Stand between carrier and their goal.
      const mx = (carrier.x + goal.x) / 2, my = (carrier.y + goal.y) / 2;
      const d = dist(p.x, p.y, mx, my);
      if (d < 10) return { x: 0, y: 0 };
      return { x: (mx - p.x) / d, y: (my - p.y) / d };
    }
    return driftHome(p);
  }

  function driftHome(p) {
    const hx = p.homeX + (state.ball.x - PITCH_CX) * 0.18;
    const hy = p.homeY + (state.ball.y - PITCH_CY) * 0.18;
    const d = dist(p.x, p.y, hx, hy);
    if (d < 12) return { x: 0, y: 0 };
    return { x: (hx - p.x) / d, y: (hy - p.y) / d };
  }

  function doPass(p) {
    // Pick the most open teammate ahead of the ball.
    const dir = attackDir(p.team);
    let bestP = null, bestScore = -Infinity;
    for (const t of state.players) {
      if (t.team !== p.team || t === p || t.role === 'GK') continue;
      const forward = (t.x - p.x) * dir;
      const openness = Math.min(...state.players.filter((o) => o.team !== p.team)
        .map((o) => dist(o.x, o.y, t.x, t.y)));
      const score = forward * 0.9 + openness * 1.4 + (t.index === 5 ? 30 : 0);
      if (score > bestScore) { bestScore = score; bestP = t; }
    }
    if (!bestP) return;
    const lead = 0.28;
    const tx = bestP.x + bestP.vx * lead, ty = bestP.y + bestP.vy * lead;
    const dx = tx - state.ball.x, dy = ty - state.ball.y;
    const d = len(dx, dy);
    const speed = clamp(d * 2.4, 380, PLAYER.passSpeed);
    state.ball.vx = (dx / d) * speed; state.ball.vy = (dy / d) * speed;
    state.ball.owner = null; state.ball.lastTouch = p.team;
    state.ball.passTarget = bestP;
    p.passCd = 0.8;
    state.passes[p.team] += 1;
    state.passChain += 1;
    state.flow = Math.min(100, state.flow + 9);
    state.events.push({ type: 'pass', team: p.team });
    if (p.team === 'home') state.controlled = bestP.index;
  }

  function doShoot(p, power, aimX, aimY) {
    const goal = oppGoal(p.team);
    const gx = aimX !== undefined ? aimX : goal.x;
    const gy = aimY !== undefined ? aimY : goal.y + (random() - 0.5) * (GOAL_HALF * 1.5);
    const dx = gx - state.ball.x, dy = gy - state.ball.y;
    const d = len(dx, dy);
    const volt = state.flow >= 100;
    const speed = PLAYER.kickPower + power * (PLAYER.maxShotPower - PLAYER.kickPower) + (volt ? 160 : 0);
    state.ball.vx = (dx / d) * speed; state.ball.vy = (dy / d) * speed;
    state.ball.spin = (random() - 0.5) * 60;
    state.ball.owner = null; state.ball.lastTouch = p.team;
    state.ball.passTarget = null;
    state.lastShooter = p.name;
    p.shootCd = 1.2;
    state.shots[p.team] += 1;
    if (volt) { state.flow = 0; state.passChain = 0; state.events.push({ type: 'volt', team: p.team }); }
    state.events.push({ type: 'shot', team: p.team, volt });
  }

  function doTackle(p) {
    p.tackleCd = PLAYER.tackleCooldown;
    const carrier = state.ball.owner;
    if (!carrier || carrier.team === p.team) return;
    if (dist(p.x, p.y, carrier.x, carrier.y) > PLAYER.tackleRadius + 8) return;
    // A goalkeeper who has just collected the ball cannot be robbed on the spot.
    if (carrier.role === 'GK' && state.gkGrace > 0) return;
    // A tackle is not a guaranteed win: mistime it and you stumble past the carrier.
    if (random() > 0.65) { p.stumble = 0.45; state.events.push({ type: 'tackle', team: p.team }); return; }
    // The ball spills sideways off a tackle, never rocketing goal-ward: a last-ditch
    // challenge on the line must not score against the tackler's own team. The spill
    // goes away from the nearest goal line, whichever end that is.
    state.ball.owner = null;
    const awayFromLine = state.ball.x >= PITCH_CX ? -1 : 1;
    state.ball.vx = awayFromLine * (40 + random() * 70) + (random() - 0.5) * 90;
    state.ball.vy = (random() < 0.5 ? -1 : 1) * (140 + random() * 160);
    carrier.stumble = 0.5;
    state.passChain = 0;
    state.events.push({ type: 'tackle', team: p.team });
  }

  function stepPlayer(p, intent, dt) {
    if (p.stumble > 0) p.stumble -= dt;
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.shootCd > 0) p.shootCd -= dt;
    if (p.passCd > 0) p.passCd -= dt;
    if (p.celebrate > 0) p.celebrate -= dt;
    const speed = (intent.dive ? 560 : intent.sprint ? PLAYER.sprint : PLAYER.speed) * (p.stumble > 0 ? 0.35 : 1) * (state.ball.owner === p ? 0.88 : 1);
    const tx = intent.x * speed, ty = intent.y * speed;
    p.vx += clamp(tx - p.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.vy += clamp(ty - p.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.x = clamp(p.x + p.vx * dt, PITCH.x - 30, PITCH.x + PITCH.w + 30);
    p.y = clamp(p.y + p.vy * dt, PITCH.y - 30, PITCH.y + PITCH.h + 30);
    // Keep outfield players out of the goal mouths.
    if (p.role !== 'GK') {
      if (p.x < PITCH.x + 4 && Math.abs(p.y - PITCH_CY) < GOAL_HALF + 10) p.x = PITCH.x + 4;
      if (p.x > PITCH.x + PITCH.w - 4 && Math.abs(p.y - PITCH_CY) < GOAL_HALF + 10) p.x = PITCH.x + PITCH.w - 4;
    }
  }

  function stepBall(dt) {
    const b = state.ball;
    if (b.owner) {
      const o = b.owner;
      const l = len(o.vx, o.vy);
      const ahead = 20;
      const nx = l > 20 ? o.vx / l : attackDir(o.team);
      const ny = l > 20 ? o.vy / l : 0;
      // The ball stays at the carrier's feet: it can never be dribbled over the line.
      b.x = clamp(o.x + nx * ahead, PITCH.x, PITCH.x + PITCH.w);
      b.y = clamp(o.y + ny * ahead, PITCH.y, PITCH.y + PITCH.h);
      b.vx = o.vx; b.vy = o.vy;
      return;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const fr = Math.pow(BALL.friction, dt * 60);
    b.vx *= fr; b.vy *= fr;
    if (Math.abs(b.spin) > 1) {
      const s = b.spin * dt;
      const sp = len(b.vx, b.vy);
      if (sp > 50) {
        const nx = -b.vy / sp, ny = b.vx / sp;
        b.vx += nx * s; b.vy += ny * s;
      }
      b.spin *= Math.pow(0.9, dt * 60);
    }
    // Goal posts: two small circles at each mouth corner.
    for (const gx of [PITCH.x, PITCH.x + PITCH.w]) {
      for (const gy of [PITCH_CY - GOAL_HALF, PITCH_CY + GOAL_HALF]) {
        const d = dist(b.x, b.y, gx, gy);
        if (d < BALL.radius + 5 && d > 0.01) {
          const nx = (b.x - gx) / d, ny = (b.y - gy) / d;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; b.vx *= 0.7; b.vy *= 0.7; }
          b.x = gx + nx * (BALL.radius + 5); b.y = gy + ny * (BALL.radius + 5);
          state.events.push({ type: 'post' });
        }
      }
    }
    // Pick up a loose ball.
    const speed = len(b.vx, b.vy);
    for (const p of state.players) {
      if (p.stumble > 0) continue;
      const d = dist(p.x, p.y, b.x, b.y);
      const reach = (p.role === 'GK' ? PLAYER.controlRadius + 18 : PLAYER.controlRadius) + (b.passTarget === p ? 14 : 0);
      if (d < reach && (speed < 720 || b.passTarget === p)) {
        // A goalkeeper smothering a loose ball the opponents struck at goal: a save,
        // whether caught clean or parried.
        if (p.role === 'GK' && speed > 250 && speed <= 560 && b.lastTouch !== p.team) {
          state.saves[p.team] += 1;
          state.events.push({ type: 'save', team: p.team });
          b.owner = p; b.vx = 0; b.vy = 0; b.passTarget = null; b.lastTouch = p.team;
          state.ballTime = 0;
          state.gkGrace = 0.6;
          return;
        }
        // A goalkeeper parries a fast shot instead of catching it cleanly.
        if (p.role === 'GK' && speed > 560) {
          b.vx = -b.vx * 0.45 + (random() - 0.5) * 260;
          b.vy = (random() < 0.5 ? -1 : 1) * (180 + random() * 160);
          b.lastTouch = p.team;
          state.saves[p.team] += 1;
          state.events.push({ type: 'save', team: p.team });
          return;
        }
        b.owner = p; b.vx = 0; b.vy = 0; b.passTarget = null; b.lastTouch = p.team;
        state.ballTime = 0;
        if (p.role === 'GK') state.gkGrace = 0.6;
        if (p.team === 'home') state.controlled = p.index;
        return;
      }
      if (d < reach && speed >= 720) {
        // A fast ball deflects off an outfield player.
        b.vx *= -0.25; b.vy *= -0.25; b.lastTouch = p.team;
      }
    }
  }

  function step(dt, input) {
    let events = 0;
    state.events = [];
    if (state.phase === PHASE_FULLTIME) return 0;

    if (state.phase === PHASE_KICKOFF) {
      state.phaseT += dt;
      if (state.phaseT > 1.1) { state.phase = PHASE_PLAY; state.phaseT = 0; state.events.push({ type: 'whistle' }); }
      return 0;
    }
    if (state.phase === PHASE_GOAL) {
      state.phaseT += dt;
      stepBall(dt * 0.2);
      if (state.phaseT > 2.6) {
        resetPositions(state.score.home + state.score.away > 0
          ? (state.scorer.team === 'home' ? 'away' : 'home') : 'home');
        state.phase = PHASE_KICKOFF; state.phaseT = 0;
      }
      return 0;
    }
    if (state.phase === PHASE_HALFTIME) {
      state.phaseT += dt;
      if (state.phaseT > 3.0) {
        state.half = 2; state.clock = 0;
        resetPositions('away');
        state.phase = PHASE_KICKOFF; state.phaseT = 0;
      }
      return 0;
    }
    if (state.phase === PHASE_SETPIECE) {
      state.phaseT += dt;
      if (state.phaseT > 0.9) { state.phase = PHASE_PLAY; state.phaseT = 0; }
      return 0;
    }

    // PHASE_PLAY
    state.clock += dt;
    state.ballTime += dt;
    if (state.gkGrace > 0) state.gkGrace -= dt;
    if (state.clock >= HALF_SECONDS) {
      if (state.half === 1) {
        state.phase = PHASE_HALFTIME; state.phaseT = 0;
        state.events.push({ type: 'whistle' });
        return EVENT_WHISTLE;
      }
      state.phase = PHASE_FULLTIME; state.phaseT = 0;
      state.events.push({ type: 'whistle' });
      return EVENT_OVER | EVENT_WHISTLE;
    }

    const cp = controlledPlayer();
    const auto = input.auto === true;
    for (const p of state.players) {
      let intent;
      if (p.team === 'home' && p === cp && !auto) {
        intent = { x: input.mx || 0, y: input.my || 0, sprint: !!input.sprint };
        if (state.ball.owner === p) {
          if (input.shootHeld) { state.charging = true; state.charge = Math.min(1, state.charge + dt / PLAYER.chargeTime); }
          if (input.shootReleased && state.charging) {
            const gx = input.aimX !== undefined ? input.aimX : oppGoal('home').x;
            const gy = input.aimY !== undefined ? input.aimY : oppGoal('home').y;
            doShoot(p, Math.max(0.25, state.charge), gx, gy);
            state.charging = false; state.charge = 0;
          }
          if (input.pass) doPass(p);
          if (input.tackle) doTackle(p);
        } else {
          state.charging = false; state.charge = 0;
          if (input.tackle) doTackle(p);
        }
        if (input.switchPlayer) {
          const n = nearestHomeToBall();
          if (n) state.controlled = n.index;
        }
      } else {
        intent = aiIntent(p);
        if (intent.action === 'shoot' && state.ball.owner === p) doShoot(p, intent.power || 0.7);
        else if (intent.action === 'pass' && state.ball.owner === p) doPass(p);
        else if (intent.action === 'tackle') doTackle(p);
      }
      stepPlayer(p, intent, dt);
    }

    // Auto-switch control to the home player nearest the ball when the other team has it.
    if (!auto && state.ball.owner && state.ball.owner.team === 'away') {
      const n = nearestHomeToBall();
      if (n && n !== cp) state.controlled = n.index;
    }
    if (state.ball.owner && state.ball.owner.team === 'home' && !auto) {
      state.controlled = state.ball.owner.index;
    }

    stepBall(dt);
    events |= checkOutOfBounds();
    if (state.events.some((e) => e.type === 'goal')) events |= EVENT_GOAL;
    if (state.events.some((e) => e.type === 'save')) events |= EVENT_SAVE;
    if (state.events.some((e) => e.type === 'pass')) events |= EVENT_PASS;
    return events;
  }

  reset();

  return {
    state,
    reset,
    step,
    clockMinute,
    controlledPlayer,
    goalX,
    attackDir,
  };
}
