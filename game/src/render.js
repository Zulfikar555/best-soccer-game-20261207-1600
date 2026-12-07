// Canvas painting: a high-contrast arcade pitch that still reads at thumbnail size —
// dark green stripes, thick white lines, big numbered players, a glowing ball trail and
// one big scoreboard bar. Screens: title, play, paused, full-time.
import { BALL, FIELD, FONT, HALF_SECONDS, PALETTE, PITCH, TEAM } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_SETPIECE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const GOAL_HALF = PITCH.goalWidth / 2;
const CX = PITCH.x + PITCH.w / 2;
const CY = PITCH.y + PITCH.h / 2;

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const trail = [];
  // One fixed crowd, generated once so it never flickers.
  const crowd = [];
  for (let i = 0; i < 420; i += 1) {
    const side = i % 4;
    let x, y;
    if (side === 0) { x = 8 + hash(i) * (FIELD.width - 16); y = 6 + hash(i + 500) * 34; }
    else if (side === 1) { x = 8 + hash(i) * (FIELD.width - 16); y = FIELD.height - 40 + hash(i + 500) * 34; }
    else if (side === 2) { x = 6 + hash(i + 500) * 34; y = 50 + hash(i) * (FIELD.height - 100); }
    else { x = FIELD.width - 40 + hash(i + 500) * 34; y = 50 + hash(i) * (FIELD.height - 100); }
    crowd.push({ x, y, c: [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD][i % 4], r: 3 + hash(i + 900) * 2.5 });
  }

  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || FIELD.width, h = canvas.clientHeight || FIELD.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const s = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    ctx.setTransform(s, 0, 0, s, (canvas.width - FIELD.width * s) / 2, (canvas.height - FIELD.height * s) / 2);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPitch() {
    ctx.fillStyle = PALETTE.pitchEdge;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Crowd stands.
    for (const c of crowd) { ctx.fillStyle = c.c; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill(); }
    // Stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 ? PALETTE.pitchA : PALETTE.pitchB;
      ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
    }
    // Lines.
    ctx.strokeStyle = PALETTE.line; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath(); ctx.moveTo(CX, PITCH.y); ctx.lineTo(CX, PITCH.y + PITCH.h); ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, CY, PITCH.centreR, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath(); ctx.arc(CX, CY, 6, 0, Math.PI * 2); ctx.fill();
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = -s;
      ctx.strokeRect(Math.min(x0, x0 + dir * PITCH.penaltyW), CY - PITCH.penaltyH / 2, PITCH.penaltyW, PITCH.penaltyH);
      ctx.strokeRect(Math.min(x0, x0 + dir * PITCH.sixYardW), CY - PITCH.sixYardH / 2, PITCH.sixYardW, PITCH.sixYardH);
      ctx.beginPath(); ctx.arc(x0 + dir * PITCH.spotDist, CY, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x0 + dir * PITCH.penaltyW, CY, 46, s < 0 ? -0.9 : Math.PI - 0.9, s < 0 ? 0.9 : Math.PI + 0.9); ctx.stroke();
    }
    // Goals (nets behind the lines).
    for (const s of [-1, 1]) {
      const gx = s < 0 ? PITCH.x - PITCH.goalDepth : PITCH.x + PITCH.w;
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(gx, CY - GOAL_HALF, PITCH.goalDepth, PITCH.goalWidth);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
      ctx.strokeRect(gx, CY - GOAL_HALF, PITCH.goalDepth, PITCH.goalWidth);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        ctx.beginPath(); ctx.moveTo(gx, CY - GOAL_HALF + (PITCH.goalWidth / 4) * i); ctx.lineTo(gx + PITCH.goalDepth, CY - GOAL_HALF + (PITCH.goalWidth / 4) * i); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(gx + (PITCH.goalDepth / 4) * i, CY - GOAL_HALF); ctx.lineTo(gx + (PITCH.goalDepth / 4) * i, CY + GOAL_HALF); ctx.stroke();
      }
    }
  }

  function drawPlayer(p, controlled) {
    const team = TEAM[p.team];
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 5, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (controlled) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 32); ctx.lineTo(p.x - 7, p.y - 42); ctx.lineTo(p.x + 7, p.y - 42); ctx.closePath(); ctx.fill();
    }
    const grad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, 17);
    grad.addColorStop(0, team.colour); grad.addColorStop(1, team.dark);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = p.role === 'GK' ? '#fff8d6' : '#101010';
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 1);
    if (p.celebrate > 0) {
      ctx.font = `bold 13px ${FONT}`; ctx.fillStyle = '#ffffff';
      ctx.fillText('★', p.x, p.y - 26);
    }
  }

  function drawBall(b, charging, charge, aimX, aimY) {
    const speed = Math.hypot(b.vx, b.vy);
    trail.push({ x: b.x, y: b.y });
    if (trail.length > 14) trail.shift();
    if (speed > 240) {
      for (let i = 0; i < trail.length; i += 1) {
        const t = trail[i];
        ctx.fillStyle = `rgba(255,255,255,${(i / trail.length) * 0.35})`;
        ctx.beginPath(); ctx.arc(t.x, t.y, BALL.radius * (0.4 + 0.6 * (i / trail.length)), 0, Math.PI * 2); ctx.fill();
      }
    }
    if (charging && b.owner) {
      // Telegraph arc: predicted shot path, green -> amber -> red with charge.
      const col = charge < 0.5 ? '#7dff8a' : charge < 0.8 ? '#ffd94d' : '#ff5a4d';
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      const mx = (b.x + aimX) / 2, my = (b.y + aimY) / 2 - 40 * charge;
      ctx.quadraticCurveTo(mx, my, aimX, aimY);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(aimX, aimY, 8 + charge * 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#101010'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(charge * 100)}%`, aimX, aimY - 22);
    }
    ctx.fillStyle = PALETTE.ballShadow;
    ctx.beginPath(); ctx.ellipse(b.x + 3, b.y + 4, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(b.x - 2, b.y - 2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b.x + 3, b.y + 3, 2, 0, Math.PI * 2); ctx.fill();
  }

  function clockText(state) {
    const mins = (state.half - 1) * 45 + Math.floor((state.clock / HALF_SECONDS) * 45);
    return `${String(Math.min(90, mins)).padStart(2, '0')}'`;
  }

  function drawScoreboard(state) {
    const w = 460, x = (FIELD.width - w) / 2, y = 8, h = 46;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 10); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillStyle = TEAM.home.colour; ctx.fillText('VOLT', x + 52, y + h / 2 + 1);
    ctx.fillStyle = '#ffffff'; ctx.fillText(`${state.score.home}  –  ${state.score.away}`, x + w / 2, y + h / 2 + 1);
    ctx.fillStyle = TEAM.away.colour; ctx.fillText('AZUR', x + w - 52, y + h / 2 + 1);
    ctx.font = `bold 17px ${FONT}`; ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`${clockText(state)}  ·  ${state.half === 1 ? '1ST HALF' : '2ND HALF'}`, x + w / 2, y + h + 16);
    // Flow meter.
    const fw = 200, fx = x + w / 2 - fw / 2, fy = y + h + 34;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundRect(fx, fy, fw, 12, 6); ctx.fill();
    const volt = state.flow >= 100;
    ctx.fillStyle = volt ? '#ff5a4d' : PALETTE.accent;
    if (state.flow > 0) { roundRect(fx, fy, (fw * state.flow) / 100, 12, 6); ctx.fill(); }
    ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = volt ? '#ff8a7a' : PALETTE.muted;
    ctx.fillText(volt ? '⚡ VOLT SHOT READY' : `FLOW ${Math.round(state.flow)}%  ·  PASS CHAIN ×${state.passChain}`, x + w / 2, fy + 26);
    // Controls hint, bottom-left.
    ctx.font = `13px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.textAlign = 'left';
    ctx.fillText('WASD / arrows move · SHIFT sprint · hold SPACE shoot (aim with mouse) · X / click pass · Q switch · P pause · M mute', 14, FIELD.height - 12);
  }

  function banner(big, small, colour) {
    ctx.fillStyle = 'rgba(5, 15, 8, 0.55)';
    ctx.fillRect(0, FIELD.height / 2 - 78, FIELD.width, 156);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold 72px ${FONT}`;
    ctx.fillStyle = colour || '#ffffff';
    ctx.shadowColor = colour || '#ffffff'; ctx.shadowBlur = 28;
    ctx.fillText(big, FIELD.width / 2, FIELD.height / 2 - 16);
    ctx.shadowBlur = 0;
    if (small) {
      ctx.font = `bold 22px ${FONT}`; ctx.fillStyle = '#ffffff';
      ctx.fillText(small, FIELD.width / 2, FIELD.height / 2 + 42);
    }
  }

  function drawTitle(state, best, now) {
    drawPitch();
    ctx.fillStyle = 'rgba(5, 15, 8, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText('★  6-A-SIDE ARCADE SOCCER  ★', FIELD.width / 2, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 96px ${FONT}`;
    ctx.shadowColor = PALETTE.accent; ctx.shadowBlur = 34;
    ctx.fillText('VOLT STRIKERS', FIELD.width / 2, 226);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.muted; ctx.font = `24px ${FONT}`;
    ctx.fillText('Volt Strikers vs Azure Comets — two 90-second halves, first to the final whistle wins.', FIELD.width / 2, 292);
    ctx.fillStyle = '#ffffff'; ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('Hold SPACE to charge a shot — the arc shows where it goes. Chain passes to fill FLOW', FIELD.width / 2, 352);
    ctx.fillText('and unleash a VOLT SHOT. Tackle with C. The keeper dives. The crowd remembers.', FIELD.width / 2, 382);
    ctx.font = `18px ${FONT}`; ctx.fillStyle = PALETTE.muted;
    ctx.fillText('WASD / arrows move · SHIFT sprint · SPACE shoot · X or click pass · Q switch player · P pause · M mute', FIELD.width / 2, 448);
    const pulse = 0.6 + 0.4 * Math.sin(now / 350);
    ctx.fillStyle = `rgba(255,176,32,${pulse})`;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('PRESS ENTER TO KICK OFF', FIELD.width / 2, 522);
    if (best > 0) {
      ctx.fillStyle = '#ffffff'; ctx.font = `18px ${FONT}`;
      ctx.fillText(`Best result: ${best}`, FIELD.width / 2, 566);
    }
  }

  function drawOver(state, best, now) {
    drawPitch();
    ctx.fillStyle = 'rgba(5, 15, 8, 0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const home = state.score.home, away = state.score.away;
    const result = home > away ? 'VOLT WIN!' : home < away ? 'AZUR WIN' : 'DRAW';
    const colour = home > away ? PALETTE.accent : home < away ? TEAM.away.colour : '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold 30px ${FONT}`; ctx.fillStyle = PALETTE.muted;
    ctx.fillText('FULL TIME', FIELD.width / 2, 130);
    ctx.font = `bold 84px ${FONT}`; ctx.fillStyle = colour;
    ctx.shadowColor = colour; ctx.shadowBlur = 26;
    ctx.fillText(result, FIELD.width / 2, 212);
    ctx.shadowBlur = 0;
    ctx.font = `bold 54px ${FONT}`; ctx.fillStyle = '#ffffff';
    ctx.fillText(`VOLT  ${home}  –  ${away}  AZUR`, FIELD.width / 2, 292);
    const goals = state.log.filter((l) => l.includes('GOAL!'));
    ctx.font = `20px ${FONT}`; ctx.fillStyle = '#ffffff';
    goals.forEach((g, i) => ctx.fillText(g, FIELD.width / 2, 352 + i * 30));
    ctx.font = `18px ${FONT}`; ctx.fillStyle = PALETTE.muted;
    const y0 = 352 + Math.max(goals.length, 1) * 30 + 14;
    ctx.fillText(`Shots  VOLT ${state.shots.home} – ${state.shots.away} AZUR   ·   Saves  ${state.saves.home} – ${state.saves.away}   ·   Passes  ${state.passes.home} – ${state.passes.away}`, FIELD.width / 2, y0);
    const pulse = 0.6 + 0.4 * Math.sin(now / 350);
    ctx.fillStyle = `rgba(255,176,32,${pulse})`;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText('PRESS ENTER FOR A REMATCH', FIELD.width / 2, y0 + 52);
    if (best) { ctx.fillStyle = '#ffffff'; ctx.font = `18px ${FONT}`; ctx.fillText(`Best result: ${best}`, FIELD.width / 2, y0 + 88); }
  }

  function draw(state, screen, best, nowMs) {
    const now = nowMs === undefined ? Date.now() : nowMs;
    fit();
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    if (screen === SCREEN_TITLE) { drawTitle(state, best, now); return; }
    if (screen === SCREEN_OVER) { drawOver(state, best, now); return; }
    drawPitch();
    for (const p of state.players) {
      const isControlled = screen === SCREEN_PLAY && p.team === 'home' && p.index === state.controlled;
      drawPlayer(p, isControlled);
    }
    drawBall(state.ball, state.charging, state.charge, state.aimX ?? 0, state.aimY ?? 0);
    drawScoreboard(state);
    if (state.phase === PHASE_KICKOFF) banner('KICK OFF', state.half === 1 ? 'Volt Strikers to start' : 'Second half — Azure Comets to start');
    if (state.phase === PHASE_GOAL) {
      banner('GOAL!', state.goalMsg, PALETTE.goalFlash);
      // Confetti burst.
      for (let i = 0; i < 90; i += 1) {
        const a = hash(i * 3 + Math.floor(state.phaseT * 12)) * Math.PI * 2;
        const r = 60 + hash(i * 7) * 220 * Math.min(1, state.phaseT);
        ctx.fillStyle = [PALETTE.accent, '#ff5a4d', '#22c8f5', '#ffffff'][i % 4];
        ctx.fillRect(FIELD.width / 2 + Math.cos(a) * r, FIELD.height / 2 + Math.sin(a) * r * 0.6, 6, 4);
      }
    }
    if (state.phase === PHASE_HALFTIME) banner('HALF TIME', `VOLT ${state.score.home} – ${state.score.away} AZUR`);
    if (state.phase === PHASE_SETPIECE && state.setPiece) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold 26px ${FONT}`; ctx.fillStyle = '#ffffff';
      ctx.fillText(`${state.setPiece.kind} — ${TEAM[state.setPiece.team].name}`, FIELD.width / 2, 120);
    }
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(5, 15, 8, 0.7)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold 56px ${FONT}`; ctx.fillStyle = '#ffffff';
      ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2 - 10);
      ctx.font = `20px ${FONT}`; ctx.fillStyle = PALETTE.muted;
      ctx.fillText('Press P to resume', FIELD.width / 2, FIELD.height / 2 + 40);
    }
  }

  return { draw };
}
