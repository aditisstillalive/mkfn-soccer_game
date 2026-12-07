// Team shape and off-ball duties. Each side holds its formation as a block that slides and
// stretches with the ball: wide and long when it has possession, narrow and compact without it,
// higher or deeper by tactic. Then duties are handed out: who presses the carrier, who covers,
// who chases a loose ball, who is receiving a pass, and which forwards are making runs.
import { PITCH, TACTICS, clamp } from './config.js';
import { FORMATIONS } from './formations.js';
import { predictBall } from './ballPhysics.js';
import { steerTo, topSpeed } from './players.js';

/** Metres from this team's own goal line to world x. */
export function depthOf(team, x) {
  return team.dir > 0 ? x : PITCH.length - x;
}

export function worldX(team, depth) {
  return team.dir > 0 ? depth : PITCH.length - depth;
}

/** Does `team` have the ball, or the pass in flight? */
export function inPossession(match, team) {
  const ball = match.ball;
  if (ball.owner) return ball.owner.team === team;
  if (ball.passTarget) return ball.passTarget.team === team;
  return match.possessionTeam === team;
}

/** Where every player of `team` would stand right now if they only held the shape. */
export function updateAnchors(match, team) {
  const ball = match.ball;
  const tactic = TACTICS[team.tactic];
  const attacking = inPossession(match, team);
  const ballDepth = depthOf(team, ball.x);
  const defLine = attacking ? clamp(ballDepth - 32 + tactic.lineShift * 0.6, 12, 60) : clamp(ballDepth - 20 + tactic.lineShift, 9, 48);
  const stretch = attacking ? 92 : 62;
  const spread = attacking ? 62 : 42;
  const shift = attacking ? 0.22 : 0.42;
  const slots = FORMATIONS[team.formation];
  for (const player of team.players) {
    if (player.keeper) continue;
    const slot = slots[player.slot];
    let depth = defLine + (slot.depth - 0.17) * stretch;
    // Forwards in possession time runs behind the line; they peel back when the move stalls.
    if (attacking && slot.role === 'FW') depth += 5 + 5 * Math.sin(match.time * 0.55 + player.id);
    if (attacking && slot.role === 'MF') depth += 2.5 * Math.sin(match.time * 0.4 + player.id * 1.7);
    depth = clamp(depth, 3, PITCH.length - 6);
    const across = team.dir > 0 ? slot.width : 1 - slot.width;
    const y = PITCH.width / 2 + (across - 0.5) * spread + (ball.y - PITCH.width / 2) * shift;
    player.anchorX = worldX(team, depth);
    player.anchorY = clamp(y, 2, PITCH.width - 2);
  }
}

/** Earliest point a player can reach a free ball: {t, x, y}, sampled over the next 3 s. */
export function interceptPoint(player, ball) {
  const speed = topSpeed(player, true, false);
  for (let t = 0.05; t <= 3; t += 0.1) {
    const at = predictBall(ball, t);
    if (at.z > 1.3) continue;
    const reach = Math.hypot(at.x - player.x, at.y - player.y) / speed + 0.15;
    if (reach <= t) return { t, x: at.x, y: at.y };
  }
  const end = predictBall(ball, 3);
  return { t: 3 + Math.hypot(end.x - player.x, end.y - player.y) / speed, x: end.x, y: end.y };
}

/**
 * Hand out duties to `team`: 'press', 'cover', 'chase', 'receive', 'run' or 'hold'. A human-steered
 * player gets no duty (the human decides), but counts as the first presser when nearest.
 */
export function assignDuties(match, team) {
  const ball = match.ball;
  const tactic = TACTICS[team.tactic];
  const outfield = team.players.filter((p) => !p.keeper);
  for (const player of team.players) {
    player.duty = 'hold';
    player.pressing = false;
  }
  if (ball.owner) {
    if (ball.owner.team === team) {
      for (const player of outfield) if (player.role === 'FW' && player !== ball.owner) player.duty = 'run';
      return;
    }
    // Press: nearest to the carrier first, a second presser on a high press or deep in our half.
    const ranked = [...outfield].sort((a, b) => dist(a, ball) - dist(b, ball));
    // Press triggers: an extra man deep in our half (danger) or in their defensive third (high).
    const depth = depthOf(team, ball.x);
    const danger = depth < 35;
    const high = depth > 68 && team.tactic > 0;
    const pressers = tactic.pressers + (danger ? 1 : 0) + (high ? 1 : 0);
    let given = 0;
    for (const player of ranked) {
      if (given >= pressers) break;
      if (given > 0 && dist(player, ball) > tactic.pressRange) break;
      if (player !== team.controlled) {
        player.duty = given === 0 ? 'press' : 'cover';
        player.pressing = true;
      }
      given += 1;
    }
    return;
  }
  // A pass in flight to one of ours: the receiver comes to meet it.
  if (ball.passTarget && ball.passTarget.team === team && ball.passTarget !== team.controlled) {
    ball.passTarget.duty = 'receive';
    ball.passTarget.intercept = interceptPoint(ball.passTarget, ball);
    return;
  }
  // A loose ball (or the other side's pass): the quickest to it goes.
  let best = null;
  let bestT = Infinity;
  for (const player of outfield) {
    const at = interceptPoint(player, ball);
    if (at.t < bestT) {
      bestT = at.t;
      best = player;
      player.intercept = at;
    }
  }
  if (best && best !== team.controlled) {
    best.duty = 'chase';
    best.intercept = interceptPoint(best, ball);
  }
}

function dist(player, ball) {
  return Math.hypot(player.x - ball.x, player.y - ball.y);
}

/** Turn a duty into an intent for an AI-run outfield player without the ball. */
export function offBallIntent(match, player) {
  const ball = match.ball;
  player.intent.action = null;
  switch (player.duty) {
    case 'chase':
    case 'receive': {
      const at = player.intercept ?? { x: ball.x, y: ball.y };
      steerTo(player, at.x, at.y, true, 0.8);
      return;
    }
    case 'press': {
      // Close down goal-side of the carrier, then tackle once in range.
      const goalX = worldX(player.team, 0);
      const gx = ball.x + Math.sign(goalX - ball.x) * 0.7;
      const d = steerTo(player, gx, ball.y, true, 0.6);
      if (d < 1.6 && player.tackleCooldown <= 0 && match.rng.chance(match.aiTackleRate * match.dt)) player.intent.action = { type: 'tackle' };
      return;
    }
    case 'cover': {
      // Block the passing lane between the carrier and their nearest team-mate.
      const tx = (ball.x + player.anchorX) / 2;
      const ty = (ball.y + player.anchorY) / 2;
      steerTo(player, tx, ty, true, 2);
      return;
    }
    case 'run': {
      steerTo(player, player.anchorX, player.anchorY, Math.abs(player.anchorX - player.x) > 6, 2.5);
      return;
    }
    default:
      steerTo(player, player.anchorX, player.anchorY, Math.hypot(player.anchorX - player.x, player.anchorY - player.y) > 12, 3);
  }
}
