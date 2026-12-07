// The broadcast overlay in screen space: the scoreboard (crests, score, clock with stoppage time,
// half), a live stats strip (possession, shots on target, xG, ball speed and height), the radar
// with all 22 players and both goals, the controlled player's card with stamina and tactic, the
// shot/pass power meter, the match ticker, restart captions and the goal banner.
import { MATCH, PITCH, TACTICS } from './config.js';
import { matchMinute, PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_PLAY, PHASE_RESTART } from './match.js';
import { possessionShare } from './stats.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const PANEL = 'rgba(8,12,26,0.95)';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r = 8) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = '#fff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

/** A club crest: shield, roundel, diamond or pennant in club colours with the initial. */
export function drawCrest(ctx, club, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  const s = size / 2;
  switch (club.crest) {
    case 'roundel':
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      break;
    case 'diamond':
      ctx.moveTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, 0);
      break;
    case 'pennant':
      ctx.moveTo(-s, -s);
      ctx.lineTo(s, -s);
      ctx.lineTo(s, s * 0.3);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, s * 0.3);
      break;
    default:
      ctx.moveTo(-s, -s);
      ctx.lineTo(s, -s);
      ctx.lineTo(s, 0);
      ctx.quadraticCurveTo(s, s * 0.8, 0, s);
      ctx.quadraticCurveTo(-s, s * 0.8, -s, 0);
  }
  ctx.closePath();
  ctx.fillStyle = club.shirt;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.09);
  ctx.strokeStyle = club.trim;
  ctx.stroke();
  text(ctx, club.short[0], 0, size * 0.04, Math.round(size * 0.55), club.trim, 'center', 900);
  ctx.restore();
}

/** "63:12" or "45:00 +2" in stoppage time. */
export function clockLabel(match) {
  const seconds = Math.floor(match.clock);
  const halfLimit = match.half * MATCH.halfMinutes * 60;
  if (seconds >= halfLimit && match.phase !== PHASE_HALFTIME) {
    const over = Math.ceil((seconds - halfLimit + 1) / 60);
    return { main: `${match.half * MATCH.halfMinutes}:00`, extra: `+${over}` };
  }
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return { main: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, extra: '' };
}

function drawScoreboard(ctx, match, time) {
  const [home, away] = match.teams;
  const x = 22;
  const y = 18;
  panel(ctx, x, y, 438, 56, 10);
  // Team colour tabs.
  ctx.fillStyle = home.club.shirt;
  ctx.fillRect(x + 6, y + 8, 5, 40);
  ctx.fillStyle = away.club.shirt;
  ctx.fillRect(x + 247, y + 8, 5, 40);
  drawCrest(ctx, home.club, x + 32, y + 28, 30);
  text(ctx, home.club.short, x + 54, y + 29, 22, '#fff', 'left', 800);
  const flash = match.phase === PHASE_GOAL && Math.floor(time * 4) % 2 === 0;
  roundRect(ctx, x + 112, y + 9, 100, 38, 6);
  ctx.fillStyle = flash ? '#ffd23f' : '#f4f4f4';
  ctx.fill();
  text(ctx, `${match.score[0]}`, x + 140, y + 29, 28, '#0b0f1e', 'center', 900);
  text(ctx, '–', x + 162, y + 28, 22, '#0b0f1e', 'center', 900);
  text(ctx, `${match.score[1]}`, x + 184, y + 29, 28, '#0b0f1e', 'center', 900);
  text(ctx, away.club.short, x + 262, y + 29, 22, '#fff', 'left', 800);
  drawCrest(ctx, away.club, x + 326, y + 28, 30);
  // Clock.
  const clock = clockLabel(match);
  roundRect(ctx, x + 350, y + 9, 80, 38, 6);
  ctx.fillStyle = '#121a33';
  ctx.fill();
  text(ctx, clock.main, x + 390, y + 24, 19, '#fff', 'center', 800);
  const half = match.phase === PHASE_FULLTIME ? 'FT' : match.phase === PHASE_HALFTIME ? 'HT' : match.half === 1 ? '1ST HALF' : '2ND HALF';
  text(ctx, clock.extra ? `${half} ${clock.extra}` : half, x + 390, y + 40, 10, clock.extra ? '#ffd23f' : '#9fb0d8', 'center', 800);
  // Goal-scorer line under the board.
  const goals = match.stats.goals.slice(-3);
  if (goals.length > 0) {
    panel(ctx, x, y + 60, 438, 22, 6);
    const line = goals.map((g) => `${g.ownGoal ? 'OG ' : ''}${g.scorerName} ${Math.floor(g.minute) + 1}'`).join('   ·   ');
    text(ctx, `⚽  ${line}`, x + 12, y + 71, 12, '#dfe6ff', 'left', 600);
  }
}

function drawStatsStrip(ctx, match) {
  const s = match.stats;
  const x = 868;
  const y = 18;
  panel(ctx, x, y, 390, 56, 10);
  const pHome = possessionShare(s, 0);
  text(ctx, 'POSSESSION', x + 14, y + 15, 10, '#9fb0d8', 'left', 800);
  // Split bar in club colours.
  const barX = x + 14;
  const barW = 150;
  ctx.fillStyle = match.teams[0].club.shirt;
  ctx.fillRect(barX, y + 26, (barW * pHome) / 100, 9);
  ctx.fillStyle = match.teams[1].club.shirt;
  ctx.fillRect(barX + (barW * pHome) / 100, y + 26, barW - (barW * pHome) / 100, 9);
  text(ctx, `${pHome}%`, barX, y + 45, 12, '#fff', 'left', 800);
  text(ctx, `${100 - pHome}%`, barX + barW, y + 45, 12, '#fff', 'right', 800);
  text(ctx, 'SHOTS (ON)', x + 186, y + 15, 10, '#9fb0d8', 'left', 800);
  text(ctx, `${s.shots[0]} (${s.onTarget[0]}) – ${s.shots[1]} (${s.onTarget[1]})`, x + 186, y + 36, 15, '#fff', 'left', 800);
  text(ctx, 'xG', x + 300, y + 15, 10, '#9fb0d8', 'left', 800);
  text(ctx, `${s.xg[0].toFixed(2)} – ${s.xg[1].toFixed(2)}`, x + 300, y + 36, 15, '#fff', 'left', 800);
  // Ball telemetry.
  const ball = match.ball;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  panel(ctx, x + 130, y + 60, 260, 22, 6);
  text(ctx, `BALL  ${speed.toFixed(1)} m/s   ↑ ${ball.z.toFixed(1)} m   PASSES ${s.passesDone[0]}–${s.passesDone[1]}`, x + 142, y + 71, 11, '#dfe6ff', 'left', 700);
}

/** The radar: a flat plan of the whole pitch with every player and the ball. */
function drawRadar(ctx, match, controlled) {
  const w = 252;
  const h = (w * PITCH.width) / PITCH.length;
  const x = 640 - w / 2;
  const y = 800 - h - 16;
  panel(ctx, x - 8, y - 8, w + 16, h + 16, 8);
  ctx.fillStyle = '#23633a';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();
  const k = w / PITCH.length;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, PITCH.circleRadius * k, 0, Math.PI * 2);
  ctx.stroke();
  const boxH = PITCH.penaltyWidth * k;
  ctx.strokeRect(x, y + h / 2 - boxH / 2, PITCH.penaltyDepth * k, boxH);
  ctx.strokeRect(x + w - PITCH.penaltyDepth * k, y + h / 2 - boxH / 2, PITCH.penaltyDepth * k, boxH);
  // Goals.
  ctx.fillStyle = '#ffffff';
  const gH = PITCH.goalWidth * k;
  ctx.fillRect(x - 4, y + h / 2 - gH / 2, 4, gH);
  ctx.fillRect(x + w, y + h / 2 - gH / 2, 4, gH);
  // Flip y so the far touchline is at the top, as on screen.
  for (const player of match.players) {
    const px = x + player.x * k;
    const py = y + h - player.y * k;
    ctx.fillStyle = player.keeper ? (player.team.index === 0 ? '#39d98a' : '#ff7ab8') : player.team.club.shirt;
    ctx.beginPath();
    ctx.arc(px, py, player === controlled ? 4.5 : 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = player === controlled ? '#ffffff' : 'rgba(0,0,0,0.6)';
    ctx.lineWidth = player === controlled ? 1.8 : 1;
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x + match.ball.x * k, y + h - match.ball.y * k, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.stroke();
}

function drawPlayerCard(ctx, match, player, charge) {
  if (!player) return;
  const team = player.team;
  const x = 22;
  const y = 700;
  panel(ctx, x, y, 300, 84, 10);
  ctx.fillStyle = team.club.shirt;
  ctx.fillRect(x + 10, y + 10, 44, 64);
  text(ctx, String(player.number), x + 32, y + 42, 26, team.club.trim, 'center', 900);
  text(ctx, player.name.toUpperCase(), x + 66, y + 20, 15, '#fff', 'left', 800);
  text(ctx, `${player.role}  ·  ${TACTICS[team.tactic].label}  ·  ${team.formation}`, x + 66, y + 38, 11, '#9fb0d8', 'left', 700);
  // Stamina.
  const st = player.stamina;
  text(ctx, 'STAMINA', x + 66, y + 56, 10, '#9fb0d8', 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x + 122, y + 51, 160, 10);
  ctx.fillStyle = st > 0.55 ? '#5be37d' : st > 0.3 ? '#ffd23f' : '#ff5a5a';
  ctx.fillRect(x + 122, y + 51, 160 * st, 10);
  // Team average stamina, as a tick.
  const avg = team.players.reduce((sum, p) => sum + p.stamina, 0) / team.players.length;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x + 122 + 160 * avg - 1, y + 48, 2, 16);
  text(ctx, player.sprinting ? 'SPRINTING' : player.pressing ? 'PRESSING' : `TEAM ${Math.round(avg * 100)}%  ·  SUBS ${team.subsUsed}/3`, x + 66, y + 72, 10, player.sprinting ? '#ffd23f' : '#9fb0d8', 'left', 800);
  if (charge) {
    // Power meter for a held pass or shot.
    const mx = x + 190;
    text(ctx, charge.kind.toUpperCase(), mx, y + 72, 10, '#fff', 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(mx + 44, y + 67, 56, 9);
    const g = ctx.createLinearGradient(mx + 44, 0, mx + 100, 0);
    g.addColorStop(0, '#5be37d');
    g.addColorStop(0.7, '#ffd23f');
    g.addColorStop(1, '#ff5a5a');
    ctx.fillStyle = g;
    ctx.fillRect(mx + 44, y + 67, 56 * charge.power, 9);
  }
}

function drawTicker(ctx, ticker) {
  const lines = ticker.lines.slice(-4);
  if (lines.length === 0) return;
  const x = 958;
  const h = 20 * lines.length + 14;
  const y = 784 - h;
  panel(ctx, x, y, 300, h, 8);
  lines.forEach((line, i) => {
    const colour = line.tone === 'goal' ? '#ffd23f' : line.tone === 'card' ? '#ffe066' : line.tone === 'hot' ? '#ff8a5a' : line.tone === 'sub' ? '#7fe0ff' : '#e6ecff';
    text(ctx, line.stamp, x + 12, y + 17 + i * 20, 12, '#9fb0d8', 'left', 800);
    text(ctx, line.text, x + 46, y + 17 + i * 20, 12, colour, 'left', line.tone === 'goal' ? 800 : 600);
  });
}

/** While a shot is in flight: who hit it, how hard, how high, and its expected-goal value. */
function shotInFlight(match) {
  const ball = match.ball;
  const shot = ball.shot;
  if (!shot || ball.owner || ball.inNet || match.phase !== PHASE_PLAY || match.time - shot.time > 2.5) return null;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  return { shot, speed, height: ball.z };
}

function drawShotTelemetry(ctx, match) {
  const info = shotInFlight(match);
  if (!info) return;
  const club = info.shot.team.club;
  const x = 640 - 230;
  const y = 88;
  panel(ctx, x, y, 460, 50, 10);
  ctx.fillStyle = club.shirt;
  ctx.fillRect(x + 8, y + 8, 6, 34);
  text(ctx, 'SHOT', x + 26, y + 17, 11, '#ffd23f', 'left', 900);
  text(ctx, (info.shot.shooter ? info.shot.shooter.surname : '').toUpperCase(), x + 26, y + 35, 15, '#fff', 'left', 900);
  const cells = [['SPEED', `${info.speed.toFixed(1)} m/s`], ['HEIGHT', `${info.height.toFixed(1)} m`], ['xG', info.shot.xg.toFixed(2)]];
  cells.forEach(([label, value], i) => {
    const cx = x + 190 + i * 92;
    text(ctx, label, cx, y + 16, 10, '#9fb0d8', 'left', 800);
    text(ctx, value, cx, y + 34, 17, '#fff', 'left', 900);
  });
}

const RESTART_LABEL = { throw: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK', freekick: 'FREE KICK', penalty: 'PENALTY', kickoff: 'KICK-OFF' };

function drawCaption(ctx, match) {
  let label = null;
  if (match.phase === PHASE_RESTART || (match.phase === 'kickoff' && match.phaseTimer < 1.2)) {
    const r = match.restart;
    label = `${RESTART_LABEL[r.type] ?? ''}  ·  ${r.team.club.short}`;
  }
  if (!label) return;
  ctx.font = `800 16px ${FONT}`;
  const w = ctx.measureText(label).width + 40;
  panel(ctx, 640 - w / 2, 92, w, 30, 15);
  text(ctx, label, 640, 107, 16, '#fff', 'center', 800);
}

/** The big banner after a goal: club colours sweep in with GOAL! and the scorer. */
function drawGoalBanner(ctx, match, ticker) {
  if (match.phase !== PHASE_GOAL || !ticker.headline) return;
  const t = match.phaseTimer;
  const club = ticker.headline.club;
  const slide = Math.min(1, t * 3);
  const w = 760 * slide;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (MATCH.goalPause - t) * 2);
  ctx.fillStyle = club.shirt;
  ctx.beginPath();
  ctx.moveTo(640 - w / 2 - 30, 250);
  ctx.lineTo(640 + w / 2, 250);
  ctx.lineTo(640 + w / 2 + 30, 360);
  ctx.lineTo(640 - w / 2, 360);
  ctx.fill();
  ctx.fillStyle = club.trim;
  ctx.fillRect(640 - w / 2, 352, w, 8);
  if (slide >= 1) {
    text(ctx, `${ticker.headline.sub}   ·   ${club.name.toUpperCase()}   ${match.score[0]}–${match.score[1]}`, 640, 340, 18, club.trim, 'center', 800);
    const pulse = 1 + Math.sin(t * 10) * 0.03;
    ctx.translate(640, 292);
    ctx.scale(pulse, pulse);
    text(ctx, ticker.headline.text, 0, 0, 76, club.trim, 'center', 900);
  }
  ctx.restore();
}

/** Draw the whole overlay. view: { controlled, charge, ticker, time, hint }. */
export function drawHud(ctx, match, view) {
  drawScoreboard(ctx, match, view.time);
  drawStatsStrip(ctx, match);
  drawRadar(ctx, match, view.controlled);
  // While a goal is celebrated the card belongs to the scorer.
  const goal = match.phase === PHASE_GOAL && match.lastGoal && !match.lastGoal.ownGoal ? match.lastGoal.scorer : null;
  drawPlayerCard(ctx, match, goal ?? view.controlled ?? match.ball.owner ?? null, goal ? null : view.charge);
  drawTicker(ctx, view.ticker);
  drawCaption(ctx, match);
  drawShotTelemetry(ctx, match);
  drawGoalBanner(ctx, match, view.ticker);
  if (view.hint) {
    text(ctx, view.hint, 640, 786 - (252 * PITCH.width) / PITCH.length - 30, 11, 'rgba(230,236,255,0.75)', 'center', 600);
  }
}

export { matchMinute };
