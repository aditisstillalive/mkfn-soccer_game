// The goalkeeper: narrows the angle on the line between ball and goal, reads a shot's flight to
// where it will cross the line, dives for it, then catches or parries depending on pace and
// skill, rushes a loose ball in the box, and distributes short to a free defender or long.
import { BALL, PITCH, clamp } from './config.js';
import { gainBall, strikeBall } from './ballPhysics.js';
import { bestPass, performCarrierAction } from './carrierAI.js';
import { depthOf, worldX } from './teamShape.js';
import { steerTo } from './players.js';

const HOLD_SECONDS = 1.1;

/** Where a shot now in the air will cross our goal line: {t, y, z} or null if it is not coming. */
export function shotArrival(ball, keeper) {
  const lineX = worldX(keeper.team, 0);
  const towards = (lineX - ball.x) * ball.vx > 0;
  if (!towards || Math.abs(ball.vx) < 4 || ball.owner) return null;
  const t = (lineX - ball.x) / ball.vx;
  if (t > 1.6) return null;
  const y = ball.y + ball.vy * t;
  const z = Math.max(0, ball.z + ball.vz * t - 0.5 * BALL.gravity * t * t);
  if (Math.abs(y - PITCH.width / 2) > PITCH.goalWidth / 2 + 1.5) return null;
  return { t, y, z };
}

export function keeperIntent(match, keeper) {
  const ball = match.ball;
  const team = keeper.team;
  const intent = keeper.intent;
  intent.action = null;
  const lineX = worldX(team, 0);
  if (ball.owner === keeper) {
    keeper.holdTimer = (keeper.holdTimer ?? 0) + match.dt;
    steerTo(keeper, worldX(team, 6), PITCH.width / 2, false, 3);
    if (keeper.holdTimer > HOLD_SECONDS) {
      keeper.holdTimer = 0;
      const pass = bestPass(match, keeper);
      intent.action = pass && pass.score > 0.2 && !pass.lofted ? { type: 'pass', receiver: pass.receiver, through: false, lofted: false } : { type: 'clear' };
    }
    return;
  }
  keeper.holdTimer = 0;
  const arrival = shotArrival(ball, keeper);
  if (arrival) {
    const ty = clamp(arrival.y, PITCH.width / 2 - PITCH.goalWidth / 2 - 0.3, PITCH.width / 2 + PITCH.goalWidth / 2 + 0.3);
    const gap = ty - keeper.y;
    if (keeper.dive <= 0 && Math.abs(gap) > 1.1 && arrival.t < 0.75 + keeper.keeping * 0.2) {
      const reach = clamp(gap / Math.max(arrival.t, 0.25), -7.5, 7.5) * (0.7 + keeper.keeping * 0.4);
      keeper.dive = 0.75;
      keeper.diveX = 0;
      keeper.diveY = reach;
      keeper.diveHigh = arrival.z > 1.2;
      match.emit('dive', { player: keeper });
    }
    steerTo(keeper, lineX + team.dir * 0.6, ty, true, 0.5);
    return;
  }
  const ballDepth = depthOf(team, ball.x);
  // Rush a loose ball in the box when we will get there first.
  if (!ball.owner && ballDepth < PITCH.penaltyDepth && Math.abs(ball.y - PITCH.width / 2) < PITCH.penaltyWidth / 2 && ball.passFrom !== team) {
    const nearestRival = Math.min(...match.players.filter((p) => p.team !== team).map((p) => Math.hypot(p.x - ball.x, p.y - ball.y)));
    if (Math.hypot(keeper.x - ball.x, keeper.y - ball.y) < nearestRival + 1) {
      steerTo(keeper, ball.x, ball.y, true, 0.5);
      return;
    }
  }
  // Narrow the angle: stand on the ball-to-goal line, further out the closer the ball is.
  const gx = lineX;
  const gy = PITCH.width / 2;
  const dx = ball.x - gx;
  const dy = ball.y - gy;
  const d = Math.hypot(dx, dy) || 1;
  const out = clamp(ballDepth < 30 ? 1.5 + (30 - ballDepth) * 0.06 : 1 + ballDepth * 0.02, 0.8, 3.5);
  const tx = gx + (dx / d) * out;
  const ty = clamp(gy + (dy / d) * out, gy - PITCH.goalWidth / 2 - 0.5, gy + PITCH.goalWidth / 2 + 0.5);
  steerTo(keeper, tx, ty, ballDepth < 25, 1.2);
}

/** A keeper meeting a free ball: catch it, parry it wide, or (for a slow ball) simply gather. */
export function keeperSave(match, keeper) {
  const ball = match.ball;
  if (ball.owner || ball.lastTouch === keeper) return false;
  if (depthOf(keeper.team, keeper.x) > PITCH.penaltyDepth + 1) return false;
  const reach = keeper.dive > 0 ? 1.55 : 1.05;
  const high = keeper.dive > 0 ? 2.5 : 2.7;
  const d = Math.hypot(ball.x - keeper.x, ball.y - keeper.y);
  if (d > reach || ball.z > high) return false;
  // On the line it is already in: a touch there would only carry it over.
  if (depthOf(keeper.team, ball.x) < 0.5) return false;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  const fromShot = ball.shot && ball.shot.team !== keeper.team && match.time - ball.shot.time < 2;
  const shooter = fromShot ? ball.shot.shooter : null;
  const holdChance = clamp(1.25 - speed / 30 + keeper.keeping * 0.25 - (keeper.dive > 0 ? 0.25 : 0), 0.1, 1);
  const stopChance = clamp(0.5 + keeper.keeping * 0.45 - speed / 90 - (keeper.dive > 0 ? 0.05 : 0), 0.3, 0.97);
  if (fromShot) {
    // One read per shot: a keeper beaten by it stays beaten.
    if (keeper.readShot === ball.shot.time) return false;
    keeper.readShot = ball.shot.time;
    if (!match.rng.chance(stopChance)) return false;
  }
  if (match.rng.chance(holdChance)) {
    gainBall(ball, keeper);
    keeper.holdTimer = 0;
  } else if (fromShot && (speed > 22 || keeper.dive > 0) && match.rng.chance(0.6)) {
    // Tipped round the post: aimed at a point on the goal line 3-8 m outside the post, so the
    // straight path crosses the line only out there; a corner, never a goal.
    const lineX = keeper.team.dir > 0 ? 0 : PITCH.length;
    const side = Math.sign(ball.y - PITCH.width / 2) || (match.rng.chance(0.5) ? 1 : -1);
    const targetY = PITCH.width / 2 + side * (PITCH.goalWidth / 2 + 3 + match.rng.next() * 5);
    const dx = lineX - ball.x;
    const dy = targetY - ball.y;
    const dist = Math.hypot(dx, dy) || 1;
    const pace = Math.max(11, dist * 1.5);
    strikeBall(ball, keeper, (dx / dist) * pace, (dy / dist) * pace, 1.5, 0);
  } else {
    // Parry: palm it back out and wide.
    const side = Math.sign(ball.y - keeper.y) || 1;
    strikeBall(ball, keeper, -ball.vx * 0.3 + keeper.team.dir * 3, side * (4 + match.rng.next() * 5), 2.5, 0);
  }
  if (fromShot) {
    keeper.record.saves += 1;
    match.stats.onSave(keeper.team.index);
    match.emit('save', { player: keeper, shooter });
    ball.shot = null;
  }
  return true;
}

export { performCarrierAction as keeperAction };
