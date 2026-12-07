// Footballers and the ball, drawn in depth order. Each player is a small figure in their club's
// kit (plain, stripes, hoops, sash, halves or band; keepers in their own colours) with running
// legs, swinging arms, a number, floodlight shadows, slides, dives and goal celebrations. The
// ball has a ground shadow, a height stalk while airborne and a speed trail so it reads at pace.
import { project } from './camera.js';

const BODY_SCALE = 1.45;
const KEEPER_KITS = [
  { shirt: '#39d98a', trim: '#0d3b26', shorts: '#0d3b26', socks: '#39d98a', pattern: 'plain' },
  { shirt: '#ff7ab8', trim: '#3a0d24', shorts: '#3a0d24', socks: '#ff7ab8', pattern: 'plain' },
];
const SKIN = ['#f1c9a5', '#d9a47a', '#b37a52', '#8a5a3b', '#5e3d29', '#e8b994'];
const HAIR = ['#1c130d', '#3b2414', '#6b4423', '#c8a15a', '#101010', '#7a2f1b'];

function kitOf(player) {
  return player.keeper ? KEEPER_KITS[player.team.index] : player.team.club;
}

function shirt(ctx, kit, x, y, w, h) {
  ctx.fillStyle = kit.shirt;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = kit.trim;
  switch (kit.pattern) {
    case 'stripes':
      for (let i = 1; i < 4; i += 2) ctx.fillRect(x + (w * i) / 4 - w / 10, y, w / 5, h);
      break;
    case 'hoops':
      ctx.fillRect(x, y + h * 0.28, w, h * 0.2);
      ctx.fillRect(x, y + h * 0.68, w, h * 0.2);
      break;
    case 'sash':
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.1);
      ctx.lineTo(x + w * 0.3, y);
      ctx.lineTo(x + w, y + h * 0.85);
      ctx.lineTo(x + w * 0.7, y + h);
      ctx.fill();
      break;
    case 'halves':
      ctx.fillRect(x + w / 2, y, w / 2, h);
      break;
    case 'band':
      ctx.fillRect(x, y + h * 0.3, w, h * 0.26);
      break;
    default:
      ctx.fillRect(x, y, w, h * 0.12);
  }
}

/** One footballer at their spot; `marker` highlights the human's man. */
export function drawPlayer(ctx, player, time, marker) {
  const base = project(player.x, player.y, 0);
  const s = base.s * BODY_SCALE;
  const kit = kitOf(player);
  const x = base.x;
  const y = base.y;
  // Floodlight shadows: one firm, two faint.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.12, y + s * 0.05, s * 0.42, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.beginPath();
  ctx.ellipse(x - s * 0.5, y + s * 0.03, s * 0.55, s * 0.1, -0.2, 0, Math.PI * 2);
  ctx.ellipse(x + s * 0.6, y + s * 0.03, s * 0.55, s * 0.1, 0.2, 0, Math.PI * 2);
  ctx.fill();
  if (marker) {
    ctx.strokeStyle = marker;
    ctx.lineWidth = Math.max(1.5, s * 0.08);
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.62, s * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, y);
  const mirror = Math.cos(player.facing) < 0 ? -1 : 1;
  if (player.slide > 0) ctx.rotate(mirror * 1.25);
  else if (player.dive > 0) ctx.rotate(Math.sign(player.diveY || 1) * -1.1 * Math.min(1, player.dive * 2.2));
  ctx.scale(mirror, 1);
  const speed = Math.hypot(player.vx, player.vy);
  const stride = Math.min(1, speed / 6);
  const swing = Math.sin(player.runPhase) * stride;
  const hop = player.celebrate > 0 ? Math.abs(Math.sin(time * 9 + player.id)) * s * 0.35 : 0;
  ctx.translate(0, -hop);
  const hip = -s * 0.95;
  const legW = s * 0.15;
  // Legs and socks.
  for (const sign of [-1, 1]) {
    const foot = sign * swing * s * 0.32;
    ctx.strokeStyle = kit.socks;
    ctx.lineWidth = legW;
    ctx.beginPath();
    ctx.moveTo(sign * s * 0.09, hip + s * 0.2);
    ctx.lineTo(foot, -s * 0.06);
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.fillRect(foot - legW * 0.6, -s * 0.09, legW * 1.6, s * 0.09);
  }
  // Shorts, shirt, arms.
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(-s * 0.21, hip, s * 0.42, s * 0.26);
  const torsoTop = hip - s * 0.62;
  shirt(ctx, kit, -s * 0.23, torsoTop, s * 0.46, s * 0.64);
  const armsUp = player.celebrate > 0 || (player.dive > 0 && player.keeper);
  ctx.strokeStyle = kit.shirt;
  ctx.lineWidth = s * 0.12;
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sign * s * 0.22, torsoTop + s * 0.08);
    if (armsUp) ctx.lineTo(sign * s * 0.34, torsoTop - s * 0.42);
    else ctx.lineTo(sign * s * 0.3 - sign * swing * s * 0.18, torsoTop + s * 0.5);
    ctx.stroke();
  }
  // Head and hair.
  const headR = s * 0.15;
  ctx.fillStyle = SKIN[(player.id * 7) % SKIN.length];
  ctx.beginPath();
  ctx.arc(0, torsoTop - headR * 0.9, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = HAIR[player.id % HAIR.length];
  ctx.beginPath();
  ctx.arc(0, torsoTop - headR * 1.05, headR, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  // Shirt number once the camera is close enough to read it.
  if (s > 18) {
    ctx.scale(mirror, 1);
    ctx.fillStyle = kit.pattern === 'plain' || kit.pattern === 'halves' ? kit.trim : '#ffffff';
    ctx.font = `800 ${(s * 0.3).toFixed(1)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.number), 0, torsoTop + s * 0.3);
  }
  ctx.restore();
}

/** Ball shadow, height stalk and speed trail (drawn under everything at its depth). */
export function drawBall(ctx, ball) {
  const ground = project(ball.x, ball.y, 0);
  const at = project(ball.x, ball.y, ball.z);
  const r = Math.max(2.4, at.s * 0.24);
  // Shadow shrinks and fades as the ball climbs.
  const lift = Math.min(1, ball.z / 6);
  ctx.fillStyle = `rgba(0,0,0,${0.45 - lift * 0.25})`;
  ctx.beginPath();
  ctx.ellipse(ground.x + ball.z * 1.2, ground.y, r * (1.1 - lift * 0.4), r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  if (ball.z > 0.6) {
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ground.x, ground.y);
    ctx.lineTo(at.x, at.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Trail: the last few positions, fading.
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  if (!ball.owner && speed > 9 && ball.trail.length >= 6) {
    const n = ball.trail.length / 3;
    for (let i = 1; i < n; i += 1) {
      const a = project(ball.trail[(i - 1) * 3], ball.trail[(i - 1) * 3 + 1], ball.trail[(i - 1) * 3 + 2]);
      const b = project(ball.trail[i * 3], ball.trail[i * 3 + 1], ball.trail[i * 3 + 2]);
      ctx.strokeStyle = `rgba(255,244,200,${(i / n) * 0.55})`;
      ctx.lineWidth = r * 1.5 * (i / n);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(at.x, at.y - r, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = Math.max(0.6, r * 0.18);
  ctx.stroke();
  // Spinning panels.
  const spin = (ball.x + ball.y) * 1.7;
  ctx.fillStyle = '#1a1a1a';
  for (let i = 0; i < 3; i += 1) {
    const a = spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(at.x + Math.cos(a) * r * 0.5, at.y - r + Math.sin(a) * r * 0.5, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
}
