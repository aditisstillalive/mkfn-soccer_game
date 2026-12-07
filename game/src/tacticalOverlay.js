// The tactical overlay (V toggles it): what the AI and the laws are doing, drawn on the grass.
// Pressers' arrows to the ball, the defending side's back line, the predicted flight of a pass
// or shot with its landing spot, a telemetry tag on a shot in flight, and stamina under every
// player. It reads the match, never changes it.
import { PITCH } from './config.js';
import { project } from './camera.js';
import { BALL_WOODWORK, stepBall } from './ballPhysics.js';
import { depthOf, inPossession, worldX } from './teamShape.js';

const PRESS_COLOUR = 'rgba(255,90,70,0.9)';

function arrow(ctx, from, to, colour, width) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const ux = dx / len;
  const uy = dy / len;
  const tip = { x: to.x - ux * 6, y: to.y - uy * 6 };
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(tip.x + ux * 5, tip.y + uy * 5);
  ctx.lineTo(tip.x - uy * 4, tip.y + ux * 4);
  ctx.lineTo(tip.x + uy * 4, tip.y - ux * 4);
  ctx.fill();
}

function tag(ctx, label, x, y, colour) {
  ctx.font = '800 9px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 8;
  ctx.fillStyle = 'rgba(8,10,22,0.8)';
  ctx.fillRect(x - w / 2, y - 7, w, 13);
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
}

/** Pressers close down the carrier; a red arrow each, "PRESS" on the first. */
function drawPressing(ctx, match) {
  const ball = match.ball;
  if (!ball.owner) return;
  const target = project(ball.x, ball.y);
  let first = true;
  for (const player of match.players) {
    if (player.duty !== 'press' && player.duty !== 'cover') continue;
    const from = project(player.x, player.y);
    arrow(ctx, from, target, player.duty === 'press' ? PRESS_COLOUR : 'rgba(255,170,60,0.8)', 2);
    if (first) {
      tag(ctx, player.duty === 'press' ? 'PRESS' : 'COVER', (from.x + target.x) / 2, (from.y + target.y) / 2 - 8, '#ff8a70');
      first = false;
    }
  }
}

/** The defending side's back line: the second-deepest outfield player sets it. */
function drawBackLine(ctx, match) {
  const team = match.teams.find((t) => !inPossession(match, t));
  if (!team) return;
  const depths = team.players.filter((p) => !p.keeper).map((p) => depthOf(team, p.x)).sort((a, b) => a - b);
  const line = depths[1] ?? depths[0];
  const x = worldX(team, line);
  const a = project(x, 0);
  const b = project(x, PITCH.width);
  ctx.strokeStyle = team.club.shirt;
  ctx.globalAlpha = 0.75;
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // Kept below the scoreboard and stats panels.
  tag(ctx, `${team.club.short} LINE ${Math.round(line)} m`, b.x, Math.max(b.y - 10, 114), '#ffffff');
}

/** Fly a copy of the free ball forward: its path and where it first comes down. */
export function predictFlight(ball, seconds = 2.2) {
  const ghost = { ...ball, owner: null, trail: [], inNet: 0 };
  const points = [];
  let landing = null;
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    const wasUp = ghost.z > 0.05;
    const hit = stepBall(ghost, dt);
    points.push([ghost.x, ghost.y, ghost.z]);
    if (hit & BALL_WOODWORK || ghost.x < 0 || ghost.x > PITCH.length) break;
    if (wasUp && ghost.z <= 0.05 && !landing) landing = { x: ghost.x, y: ghost.y };
    if (Math.hypot(ghost.vx, ghost.vy) < 1.5) break;
  }
  return { points, landing };
}

function drawFlight(ctx, match) {
  const ball = match.ball;
  if (ball.owner || ball.inNet) return;
  const isShot = !!ball.shot;
  if (!ball.passTarget && !isShot) return;
  const { points, landing } = predictFlight(ball);
  ctx.strokeStyle = isShot ? 'rgba(255,230,120,0.85)' : 'rgba(255,255,255,0.7)';
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  points.forEach((pt, i) => {
    const p = project(pt[0], pt[1], pt[2]);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  if (landing) {
    const p = project(landing.x, landing.y);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.s * 0.8, p.s * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  if (ball.passTarget && !isShot) {
    // Under the ball's shadow, clear of the name tags over players' heads.
    const ground = project(ball.x, ball.y);
    tag(ctx, `${ball.z > 1 ? 'LOFTED' : 'PASS'} → ${ball.passTarget.surname.toUpperCase()} ${speed.toFixed(0)} m/s`, ground.x, ground.y + 12, '#e6ecff');
  }
}

/** A stamina bar under every outfield player. */
function drawStaminaBars(ctx, match) {
  for (const player of match.players) {
    if (player.keeper) continue;
    const p = project(player.x, player.y);
    const w = p.s * 1.1;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(p.x - w / 2, p.y + p.s * 0.3, w, 2.5);
    ctx.fillStyle = player.stamina > 0.55 ? '#5be37d' : player.stamina > 0.3 ? '#ffd23f' : '#ff5a5a';
    ctx.fillRect(p.x - w / 2, p.y + p.s * 0.3, w * player.stamina, 2.5);
  }
}

/** Under the players: back line and stamina. Over them: pressing arrows and the ball's flight. */
export function drawOverlayUnder(ctx, match) {
  drawBackLine(ctx, match);
  drawStaminaBars(ctx, match);
}

export function drawOverlayOver(ctx, match) {
  drawPressing(ctx, match);
  drawFlight(ctx, match);
}
