// Menus and match reports drawn over the live stadium: the title, team select (club, formation,
// tactic, difficulty, match length), pause, the controls card, and the half-time and full-time
// reports with score, scorers, a stat-by-stat comparison, the momentum graph and player ratings.
// Each screen returns its clickable buttons so main.js can hit-test the mouse.
import { DIFFICULTY, MATCH, MATCH_LENGTHS, TACTICS } from './config.js';
import { CLUBS, LEAGUE_NAME, clubOverall } from './clubs.js';
import { FORMATION_NAMES } from './formations.js';
import { drawCrest, roundRect } from './hud.js';
import { momentumAt, passAccuracy, playerRating, possessionShare } from './stats.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function text(ctx, value, x, y, size, colour = '#fff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function dim(ctx, alpha = 0.55) {
  ctx.fillStyle = `rgba(3,5,14,${alpha})`;
  ctx.fillRect(0, 0, 1280, 800);
}

function card(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(10,14,32,0.93)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function button(ctx, buttons, id, label, x, y, w, h, active) {
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.25)';
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, 16, active ? '#10131f' : '#fff', 'center', 800);
  buttons.push({ id, x, y, w, h });
}

/** A small kit swatch: shirt with its pattern over shorts. */
function kitSwatch(ctx, club, x, y, s) {
  ctx.fillStyle = club.shirt;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.5, y - s * 0.5);
  ctx.lineTo(x - s * 0.2, y - s * 0.62);
  ctx.lineTo(x + s * 0.2, y - s * 0.62);
  ctx.lineTo(x + s * 0.5, y - s * 0.5);
  ctx.lineTo(x + s * 0.62, y - s * 0.2);
  ctx.lineTo(x + s * 0.38, y - s * 0.12);
  ctx.lineTo(x + s * 0.38, y + s * 0.35);
  ctx.lineTo(x - s * 0.38, y + s * 0.35);
  ctx.lineTo(x - s * 0.38, y - s * 0.12);
  ctx.lineTo(x - s * 0.62, y - s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = club.trim;
  const p = club.pattern;
  if (p === 'stripes') for (let i = -2; i <= 2; i += 2) ctx.fillRect(x + i * s * 0.12 - s * 0.06, y - s * 0.7, s * 0.12, s * 1.1);
  if (p === 'hoops') for (let i = 0; i < 3; i += 1) ctx.fillRect(x - s, y - s * 0.4 + i * s * 0.26, s * 2, s * 0.12);
  if (p === 'halves') ctx.fillRect(x, y - s, s, s * 2);
  if (p === 'band') ctx.fillRect(x - s, y - s * 0.25, s * 2, s * 0.18);
  if (p === 'sash') {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.6, y - s * 0.6);
    ctx.lineTo(x - s * 0.35, y - s * 0.7);
    ctx.lineTo(x + s * 0.6, y + s * 0.4);
    ctx.lineTo(x + s * 0.35, y + s * 0.5);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = club.shorts;
  ctx.fillRect(x - s * 0.36, y + s * 0.38, s * 0.72, s * 0.3);
}

export function drawTitle(ctx, menu, time) {
  const buttons = [];
  dim(ctx, 0.35);
  const g = ctx.createLinearGradient(0, 220, 0, 420);
  g.addColorStop(0, 'rgba(3,5,14,0)');
  g.addColorStop(0.5, 'rgba(3,5,14,0.75)');
  g.addColorStop(1, 'rgba(3,5,14,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 220, 1280, 200);
  text(ctx, 'NIGHT MATCH AT THE', 640, 262, 18, '#9fb0d8', 'center', 800);
  text(ctx, LEAGUE_NAME, 640, 318, 82, '#ffffff', 'center', 900);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(640 - 180, 366, 360, 4);
  text(ctx, '11-a-side · passing, pressing, stamina · 8 original clubs', 640, 392, 16, '#dfe6ff', 'center', 600);
  const items = [['play', 'KICK OFF'], ['help', 'CONTROLS']];
  items.forEach(([id, label], i) => button(ctx, buttons, id, label, 640 - 110, 440 + i * 58, 220, 44, menu.index === i));
  const blink = Math.floor(time * 2) % 2 === 0;
  if (blink) text(ctx, 'ENTER / CLICK to choose', 640, 576, 13, '#9fb0d8', 'center', 700);
  return buttons;
}

export const SELECT_ROWS = ['home', 'away', 'formation', 'tactic', 'difficulty', 'length', 'start'];

/** The match setup: two club cards and the option rows. */
export function drawSelect(ctx, setup, row) {
  const buttons = [];
  dim(ctx, 0.62);
  text(ctx, 'MATCH SETUP', 640, 70, 34, '#fff', 'center', 900);
  text(ctx, '↑↓ choose a row · ←→ change · ENTER kick off · click the arrows', 640, 104, 13, '#9fb0d8', 'center', 600);
  const sides = [['home', setup.home, 'YOU'], ['away', setup.away, 'CPU']];
  sides.forEach(([id, clubIndex, who], i) => {
    const club = CLUBS[clubIndex];
    const x = i === 0 ? 150 : 700;
    const y = 132;
    card(ctx, x, y, 430, 250);
    if (row === i) {
      roundRect(ctx, x, y, 430, 250, 14);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    text(ctx, who, x + 24, y + 26, 13, '#ffd23f', 'left', 900);
    drawCrest(ctx, club, x + 70, y + 110, 76);
    kitSwatch(ctx, club, x + 384, y + 48, 48);
    text(ctx, club.name.toUpperCase(), x + 130, y + 92, 21, '#fff', 'left', 900);
    text(ctx, `${club.town} · ${club.formation}`, x + 130, y + 114, 14, '#9fb0d8', 'left', 700);
    text(ctx, `OVR ${clubOverall(club)}`, x + 130, y + 140, 18, '#ffd23f', 'left', 900);
    for (let k = 0; k < 10; k += 1) {
      ctx.fillStyle = k < Math.round(club.rating * 10) ? club.shirt : 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + 24 + k * 38, y + 196, 32, 8);
    }
    button(ctx, buttons, `${id}-prev`, '◀', x + 24, y + 214, 60, 28, false);
    button(ctx, buttons, `${id}-next`, '▶', x + 346, y + 214, 60, 28, false);
  });
  text(ctx, 'VS', 640, 258, 30, '#ffd23f', 'center', 900);
  const rows = [
    ['formation', 'YOUR FORMATION', setup.formation === -1 ? 'CLUB DEFAULT' : FORMATION_NAMES[setup.formation]],
    ['tactic', 'YOUR PRESSING', TACTICS[setup.tactic].label],
    ['difficulty', 'DIFFICULTY', DIFFICULTY[setup.difficulty].label],
    ['length', 'MATCH LENGTH', MATCH_LENGTHS[setup.length].label],
  ];
  rows.forEach(([id, label, value], i) => {
    const y = 408 + i * 56;
    const active = row === i + 2;
    card(ctx, 330, y, 620, 46);
    if (active) {
      roundRect(ctx, 330, y, 620, 46, 14);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    text(ctx, label, 356, y + 23, 14, '#9fb0d8', 'left', 800);
    text(ctx, value, 760, y + 23, 17, '#fff', 'center', 900);
    button(ctx, buttons, `${id}-prev`, '◀', 640, y + 8, 44, 30, false);
    button(ctx, buttons, `${id}-next`, '▶', 836, y + 8, 44, 30, false);
  });
  button(ctx, buttons, 'start', 'KICK OFF  ▶', 540, 640, 200, 48, row === 6);
  text(ctx, 'High press wins the ball higher up but drains stamina faster — tired legs lose pace.', 640, 712, 13, '#9fb0d8', 'center', 600);
  return buttons;
}

export function drawHelp(ctx) {
  const buttons = [];
  dim(ctx, 0.7);
  card(ctx, 290, 110, 700, 560);
  text(ctx, 'CONTROLS', 640, 152, 30, '#fff', 'center', 900);
  const lines = [
    ['MOVE', 'WASD / arrow keys'],
    ['SPRINT', 'Shift (drains stamina)'],
    ['PASS', 'J or Space — hold for a longer ball; aims along your move keys'],
    ['THROUGH BALL', 'L — into the space ahead of a runner'],
    ['LOFTED PASS', 'U — over a crowded lane'],
    ['SHOOT', 'K — hold to power up; more power rises higher'],
    ['TACKLE', 'K when defending · L to slide'],
    ['SWITCH PLAYER', 'Q or J when defending'],
    ['MOUSE', 'Left click: pass to / switch to the man nearest the cursor'],
    ['', 'Right click (hold): shoot at the cursor · slide when defending'],
    ['TACTIC', 'T cycles LOW BLOCK / BALANCED / HIGH PRESS'],
    ['SUBSTITUTE', 'B — your most tired man comes off at the next stoppage (3 max)'],
    ['OVERLAY', 'V — press arrows, back line, pass flight, stamina bars'],
    ['CAMERA', 'C broadcast / wide   ·   P pause   ·   M mute'],
  ];
  lines.forEach(([key, value], i) => {
    text(ctx, key, 330, 196 + i * 30, 14, '#ffd23f', 'left', 900);
    text(ctx, value, 490, 196 + i * 30, 14, '#e6ecff', 'left', 600);
  });
  button(ctx, buttons, 'back', 'BACK', 560, 616, 160, 40, true);
  return buttons;
}

export function drawPause(ctx, menu) {
  const buttons = [];
  dim(ctx, 0.55);
  card(ctx, 470, 250, 340, 260);
  text(ctx, 'PAUSED', 640, 296, 32, '#fff', 'center', 900);
  [['resume', 'RESUME'], ['help', 'CONTROLS'], ['quit', 'QUIT TO MENU']].forEach(([id, label], i) => button(ctx, buttons, id, label, 530, 334 + i * 54, 220, 42, menu.index === i));
  return buttons;
}

/**
 * Distance covered, scaled to a full match: the clock runs faster than real time, so metres run
 * are stretched by a fraction of that rate to read like a 90-minute shift.
 */
function matchDistanceKm(match, player) {
  const rate = (MATCH.halfMinutes * 60) / match.halfSeconds;
  return (player.distance * rate * 0.38) / 1000;
}

function statRow(ctx, label, a, b, x, y, w, colours, format = (v) => String(v)) {
  const total = a + b || 1;
  text(ctx, format(a), x, y, 15, '#fff', 'left', 800);
  text(ctx, format(b), x + w, y, 15, '#fff', 'right', 800);
  text(ctx, label, x + w / 2, y, 12, '#9fb0d8', 'center', 800);
  const barY = y + 12;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x, barY, w, 5);
  ctx.fillStyle = colours[0];
  ctx.fillRect(x + w / 2 - (w / 2) * (a / total), barY, (w / 2) * (a / total), 5);
  ctx.fillStyle = colours[1];
  ctx.fillRect(x + w / 2, barY, (w / 2) * (b / total), 5);
}

/** Half-time or full-time report. `final` adds ratings and the rematch/menu buttons. */
export function drawReport(ctx, match, final, menu) {
  const buttons = [];
  const s = match.stats;
  const [home, away] = match.teams;
  dim(ctx, 0.5);
  const x = 150;
  const y = 92;
  const w = 980;
  const h = final ? 640 : 560;
  card(ctx, x, y, w, h);
  text(ctx, final ? 'FULL TIME' : 'HALF TIME', 640, y + 30, 16, '#ffd23f', 'center', 900);
  drawCrest(ctx, home.club, x + 300, y + 80, 56);
  drawCrest(ctx, away.club, x + w - 300, y + 80, 56);
  text(ctx, home.club.name.toUpperCase(), x + 260, y + 80, 20, '#fff', 'right', 900);
  text(ctx, away.club.name.toUpperCase(), x + w - 260, y + 80, 20, '#fff', 'left', 900);
  text(ctx, `${match.score[0]} – ${match.score[1]}`, 640, y + 82, 52, '#fff', 'center', 900);
  // Scorers under each side.
  [0, 1].forEach((team) => {
    const goals = s.goals.filter((g) => g.team === team);
    const line = goals.map((g) => `${g.scorer ? g.scorer.surname : '?'}${g.ownGoal ? ' (og)' : ''} ${Math.floor(g.minute) + 1}'`).join(', ') || '—';
    text(ctx, line, team === 0 ? x + 260 : x + w - 260, y + 112, 13, '#c9d3f0', team === 0 ? 'right' : 'left', 600);
  });
  // Stat comparison.
  const colours = [home.club.shirt, away.club.shirt];
  const rows = [
    ['POSSESSION %', possessionShare(s, 0), possessionShare(s, 1)],
    ['SHOTS', s.shots[0], s.shots[1]],
    ['ON TARGET', s.onTarget[0], s.onTarget[1]],
    ['EXPECTED GOALS', s.xg[0], s.xg[1], (v) => v.toFixed(2)],
    ['PASSES COMPLETED', s.passesDone[0], s.passesDone[1]],
    ['PASS ACCURACY %', passAccuracy(s, 0), passAccuracy(s, 1)],
    ['TACKLES WON', s.tackles[0], s.tackles[1]],
    ['CORNERS', s.corners[0], s.corners[1]],
    ['FOULS', s.fouls[0], s.fouls[1]],
    ['YELLOW CARDS', s.cards[0], s.cards[1]],
    ['SAVES', s.saves[0], s.saves[1]],
  ];
  rows.forEach(([label, a, b, format], i) => statRow(ctx, label, a, b, x + 40, y + 150 + i * 35, 420, colours, format));
  // Momentum: one bar per minute, up for home, down for away.
  const gx = x + 520;
  const gy = y + 160;
  const gw = 420;
  const gh = 150;
  text(ctx, 'MOMENTUM', gx, gy - 8, 12, '#9fb0d8', 'left', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(gx, gy, gw, gh);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(gx, gy + gh / 2, gw, 1);
  const minutes = final ? 90 : 45;
  for (let m = 0; m < minutes; m += 1) {
    const v = momentumAt(s, m);
    const bw = gw / minutes;
    ctx.fillStyle = v >= 0 ? colours[0] : colours[1];
    const bh = Math.abs(v) * (gh / 2 - 4);
    ctx.fillRect(gx + m * bw + 0.5, v >= 0 ? gy + gh / 2 - bh : gy + gh / 2, Math.max(1, bw - 1), bh);
  }
  for (const goal of s.goals) {
    const gxm = gx + (Math.min(goal.minute, minutes - 0.5) / minutes) * gw;
    ctx.fillStyle = colours[goal.team];
    ctx.beginPath();
    ctx.arc(gxm, goal.team === 0 ? gy + 8 : gy + gh - 8, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  text(ctx, "0'", gx, gy + gh + 12, 11, '#9fb0d8', 'left', 700);
  text(ctx, `${minutes}'`, gx + gw, gy + gh + 12, 11, '#9fb0d8', 'right', 700);
  if (final) text(ctx, "45'", gx + gw / 2, gy + gh + 12, 11, '#9fb0d8', 'center', 700);
  // Ratings: the top performers, player of the match first.
  const ranked = [...match.players].sort((a, b) => playerRating(b) - playerRating(a)).slice(0, final ? 5 : 3);
  text(ctx, final ? 'PLAYER RATINGS' : 'STANDOUTS', gx, gy + gh + 44, 12, '#9fb0d8', 'left', 900);
  ranked.forEach((player, i) => {
    const ry = gy + gh + 70 + i * 30;
    ctx.fillStyle = player.team.club.shirt;
    ctx.fillRect(gx, ry - 10, 6, 20);
    text(ctx, `${player.number}  ${player.name}`, gx + 16, ry, 14, i === 0 && final ? '#ffd23f' : '#fff', 'left', 800);
    text(ctx, `${player.team.club.short} · ${player.role} · ${matchDistanceKm(match, player).toFixed(1)} km`, gx + 250, ry, 12, '#9fb0d8', 'left', 600);
    text(ctx, playerRating(player).toFixed(1), gx + gw, ry, 16, i === 0 && final ? '#ffd23f' : '#fff', 'right', 900);
  });
  if (final) {
    text(ctx, `★ PLAYER OF THE MATCH: ${ranked[0].name.toUpperCase()}`, 640, y + h - 82, 15, '#ffd23f', 'center', 900);
    [['rematch', 'REMATCH'], ['menu', 'MAIN MENU']].forEach(([id, label], i) => button(ctx, buttons, id, label, 640 - 230 + i * 240, y + h - 58, 220, 42, menu.index === i));
  } else {
    text(ctx, 'ENTER or click for the second half', 640, y + h - 30, 14, '#dfe6ff', 'center', 700);
    buttons.push({ id: 'continue', x, y, w, h });
  }
  return buttons;
}
