// The computer's player on the ball. A few times a second it weighs every option, scoring each:
// a shot by its expected-goal value, each pass by forward progress, the open lane and the
// receiver's space (through balls for forwards in behind, lofted balls over a blocked lane), and
// dribbling by the room ahead. It commits to the best and carries the ball between decisions.
import { PITCH, clamp } from './config.js';
import { clear, expectedGoal, passTo, pressureOn, shoot } from './actions.js';
import { depthOf, worldX } from './teamShape.js';
import { steerTo } from './players.js';

const PASS_AVERAGE_SPEED = 14;
const DEFENDER_SPEED = 7;

/**
 * Seconds of safety on the lane from -> to: for each opponent, the time they need to reach the
 * lane minus the time the ball needs to get level with them; the smallest margin (negative: cut out).
 */
export function laneClearance(match, from, to, team) {
  let margin = Infinity;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len2 = dx * dx + dy * dy || 1;
  const len = Math.sqrt(len2);
  for (const other of match.players) {
    if (other.team === team) continue;
    const t = clamp(((other.x - from.x) * dx + (other.y - from.y) * dy) / len2, 0, 1);
    const d = Math.hypot(from.x + dx * t - other.x, from.y + dy * t - other.y);
    const ballTime = (t * len) / PASS_AVERAGE_SPEED;
    margin = Math.min(margin, (d - 0.9) / DEFENDER_SPEED + 0.2 - ballTime);
  }
  return margin;
}

function spaceAround(match, x, y, team) {
  let nearest = Infinity;
  for (const other of match.players) {
    if (other.team === team) continue;
    nearest = Math.min(nearest, Math.hypot(other.x - x, other.y - y));
  }
  return nearest;
}

/** Score every pass from `player`; the best one as {receiver, through, lofted, score}. */
export function bestPass(match, player) {
  const myDepth = depthOf(player.team, player.x);
  let best = null;
  for (const mate of player.team.players) {
    if (mate === player) continue;
    const d = Math.hypot(mate.x - player.x, mate.y - player.y);
    if (d < 5 || d > 48) continue;
    if (mate.keeper && myDepth > 30) continue;
    const gain = depthOf(player.team, mate.x) - myDepth;
    const lane = laneClearance(match, player, mate, player.team);
    const space = spaceAround(match, mate.x, mate.y, player.team);
    const lofted = lane < 0.15 && d > 18 && space > 3;
    if (lane < 0.15 && !lofted) continue;
    let score = gain * 0.05 + Math.min(space, 9) * 0.11 + Math.min(lane, 0.8) * 0.9 - d * 0.012 - (lofted ? 0.25 : 0);
    const mateDepth = depthOf(player.team, mate.x);
    if (mateDepth > 80) score += 0.35;
    let through = false;
    if (mate.role === 'FW' && space > 4 && mateDepth > 55 && mateDepth < 95) {
      const ahead = spaceAround(match, worldX(player.team, mateDepth + 6), mate.y, player.team);
      if (ahead > 5) {
        through = true;
        score += 0.4;
      }
    }
    if (mate.keeper) score -= 0.6;
    // No endless recycling: going backwards costs, and so does giving it straight back.
    if (gain < 0) score += gain * 0.03;
    if (mate === player.receivedFrom) score -= 0.35;
    if (!best || score > best.score) best = { receiver: mate, through, lofted, score };
  }
  return best;
}

/** Where to carry the ball: toward goal, bending away from the nearest opponent ahead. */
function dribbleTarget(match, player) {
  const team = player.team;
  const goalX = worldX(team, PITCH.length);
  let tx = goalX;
  let ty = PITCH.width / 2 + (player.y - PITCH.width / 2) * (depthOf(team, player.x) > 75 ? 0.3 : 0.85);
  for (const other of match.players) {
    if (other.team === team) continue;
    const dx = other.x - player.x;
    const dy = other.y - player.y;
    const d = Math.hypot(dx, dy);
    const ahead = dx * team.dir > -0.5;
    if (d < 6 && ahead) {
      const away = (6 - d) * 2.4;
      ty -= (dy / (d || 1)) * away * 2;
      tx -= team.dir * away * 0.3;
    }
  }
  return { x: tx, y: clamp(ty, 3, PITCH.width - 3) };
}

/** Intent for an AI player who has the ball. */
export function carrierIntent(match, player) {
  const team = player.team;
  const intent = player.intent;
  intent.action = null;
  const target = dribbleTarget(match, player);
  const pressure = pressureOn(match, player);
  steerTo(player, target.x, target.y, pressure < 0.5, 1);
  if (player.kickCooldown > 0) return;
  player.thinkTimer = (player.thinkTimer ?? 0) - match.dt;
  if (player.thinkTimer > 0 && pressure < 0.75) return;
  player.thinkTimer = match.aiReaction * (0.7 + match.rng.next() * 0.6);

  const depth = depthOf(team, player.x);
  const xg = expectedGoal(player.x, player.y, team.dir);
  const goalDist = Math.hypot(worldX(team, PITCH.length) - player.x, PITCH.width / 2 - player.y);
  if (depth < 18 && pressure > 0.55) {
    intent.action = { type: 'clear' };
    return;
  }
  const shotScore = goalDist < 30 ? xg * 5 + (goalDist < 14 ? 0.6 : 0) - pressure * 0.15 : -1;
  const pass = bestPass(match, player);
  const passScore = pass ? pass.score : -1;
  const openAhead = spaceAround(match, worldX(team, depth + 7), player.y, team) > 6;
  const dribbleScore = 0.55 - pressure * 0.7 + (depth > 70 ? 0.15 : 0) + (openAhead ? 0.35 : 0) + match.rng.range(-0.15, 0.15);
  const speculative = goalDist < 27 && pressure < 0.45 && match.rng.chance(0.18);
  if ((shotScore > 0.36 || speculative) && shotScore >= passScore - 0.35) {
    const centre = PITCH.width / 2;
    const corner = (player.y < centre ? 1 : -1) * (PITCH.goalWidth / 2 - 0.6) * (match.rng.chance(0.75) ? 1 : -1);
    intent.action = { type: 'shoot', aimY: centre + corner, power: clamp(0.45 + goalDist / 40 + match.rng.range(-0.1, 0.2), 0.3, 1), curl: match.rng.range(-0.6, 0.6) };
  } else if (pass && passScore > dribbleScore) {
    intent.action = { type: 'pass', receiver: pass.receiver, through: pass.through, lofted: pass.lofted };
  }
}

/** Carry out an AI (or human) on-ball action chosen this step. */
export function performCarrierAction(match, player, action) {
  switch (action.type) {
    case 'shoot':
      shoot(match, player, action.aimY, action.power, action.curl ?? 0);
      break;
    case 'pass':
      passTo(match, player, action.receiver, action.through, action.lofted);
      break;
    case 'clear':
      clear(match, player);
      break;
    default:
      break;
  }
}
