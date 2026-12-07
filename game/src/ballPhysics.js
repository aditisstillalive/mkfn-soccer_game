// Ball flight in three dimensions: gravity, air drag, bounce, rolling friction and sidespin that
// bends a struck ball, plus the goal frame (posts and crossbar ring it back) and the net that
// catches a goal. A ball with an owner is being dribbled and rides at that player's feet.
import { BALL, PITCH, PLAYER, clamp } from './config.js';

export const BALL_BOUNCE = 1;
export const BALL_WOODWORK = 2;
export const BALL_NET = 4;

const POST_HALF = PITCH.goalWidth / 2;
const POST_HIT = 0.3;
const TRAIL_LENGTH = 14;

export function createBall() {
  return { x: PITCH.length / 2, y: PITCH.width / 2, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, owner: null, lastTouch: null, passTarget: null, inNet: 0, trail: [], airTime: 0, maxHeight: 0 };
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy, ball.vz);
}

export function placeBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = ball.vy = ball.vz = ball.spin = 0;
  ball.owner = null;
  ball.passTarget = null;
  ball.inNet = 0;
  ball.trail.length = 0;
}

/** Strike the ball from `player`'s feet with a velocity and sidespin; the ball leaves its owner. */
export function strikeBall(ball, player, vx, vy, vz, spin) {
  ball.owner = null;
  ball.vx = vx;
  ball.vy = vy;
  ball.vz = vz;
  ball.spin = spin;
  ball.lastTouch = player;
  ball.passFrom = null;
  ball.shot = null;
  ball.airTime = 0;
  ball.maxHeight = 0;
}

/** Hand the ball to `player` to dribble. */
export function gainBall(ball, player) {
  ball.owner = player;
  ball.lastTouch = player;
  ball.passTarget = null;
  ball.spin = 0;
}

function followOwner(ball, owner) {
  const touch = PLAYER.dribbleOffset + 0.18 * Math.sin(owner.runPhase * 0.5);
  ball.x = owner.x + Math.cos(owner.facing) * touch;
  ball.y = owner.y + Math.sin(owner.facing) * touch;
  // A keeper's ball is in his hands: never carried over his own line.
  if (owner.keeper) ball.x = clamp(ball.x, 0.4, PITCH.length - 0.4);
  ball.z = 0;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
  ball.vz = 0;
}

/** Posts and crossbar at the goal line the ball crosses this step; returns BALL_WOODWORK on a hit. */
function hitWoodwork(ball, prevX) {
  for (const lineX of [0, PITCH.length]) {
    if ((prevX - lineX) * (ball.x - lineX) > 0 || ball.inNet) continue;
    const dy = ball.y - PITCH.width / 2;
    const nearPost = Math.abs(Math.abs(dy) - POST_HALF) < POST_HIT && ball.z < PITCH.goalHeight + 0.1;
    const nearBar = Math.abs(dy) < POST_HALF && Math.abs(ball.z - PITCH.goalHeight) < POST_HIT;
    if (!nearPost && !nearBar) continue;
    ball.x = prevX;
    ball.vx = -ball.vx * 0.55;
    if (nearBar) ball.vz = -Math.abs(ball.vz) * 0.5 - 1;
    else ball.vy += Math.sign(Math.abs(dy) - POST_HALF || 1) * Math.sign(dy || 1) * 2.5;
    ball.spin *= -0.3;
    return BALL_WOODWORK;
  }
  return 0;
}

/** Keep a scored ball inside the goal: back netting, side netting and roof slow it to a stop. */
function holdInNet(ball) {
  const back = ball.x < PITCH.length / 2 ? -PITCH.goalDepth : PITCH.length + PITCH.goalDepth;
  let hit = 0;
  if ((ball.x < 0 && ball.x < back) || (ball.x > PITCH.length && ball.x > back)) {
    ball.x = back;
    ball.vx *= -0.15;
    ball.vy *= 0.4;
    hit = BALL_NET;
  }
  const centre = PITCH.width / 2;
  if (Math.abs(ball.y - centre) > POST_HALF - BALL.radius) {
    ball.y = centre + Math.sign(ball.y - centre) * (POST_HALF - BALL.radius);
    ball.vy *= -0.2;
  }
  if (ball.z > PITCH.goalHeight - BALL.radius) {
    ball.z = PITCH.goalHeight - BALL.radius;
    ball.vz = -Math.abs(ball.vz) * 0.2;
  }
  ball.inNet += 1;
  return hit;
}

/** Advance the ball by dt seconds; returns BALL_* flags for what it hit. */
export function stepBall(ball, dt) {
  let events = 0;
  if (ball.owner) {
    followOwner(ball, ball.owner);
  } else {
    const prevX = ball.x;
    const airborne = ball.z > 0.001 || ball.vz > 0;
    if (airborne) {
      ball.vz -= BALL.gravity * dt;
      const drag = 1 - BALL.airDrag * dt;
      ball.vx *= drag;
      ball.vy *= drag;
      ball.airTime += dt;
    } else {
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 0) {
        const slowed = Math.max(0, speed - (BALL.rollDecel + speed * BALL.rollDrag) * dt);
        ball.vx *= slowed / speed;
        ball.vy *= slowed / speed;
      }
    }
    // Sidespin bends the flight across its own direction of travel.
    if (ball.spin !== 0) {
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 1) {
        const bend = ball.spin * BALL.spinForce * dt * (airborne ? 1 : 0.35);
        ball.vx += (-ball.vy / speed) * bend;
        ball.vy += (ball.vx / speed) * bend;
      }
      ball.spin *= Math.pow(BALL.spinDecay, dt * 4);
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    if (ball.z < 0) {
      ball.z = 0;
      if (ball.vz < -1.2) {
        ball.vz = -ball.vz * BALL.bounce;
        ball.vx *= 0.86;
        ball.vy *= 0.86;
        events |= BALL_BOUNCE;
      } else ball.vz = 0;
    }
    ball.maxHeight = Math.max(ball.maxHeight, ball.z);
    events |= hitWoodwork(ball, prevX);
    if (ball.inNet) events |= holdInNet(ball);
  }
  ball.trail.push(ball.x, ball.y, ball.z);
  if (ball.trail.length > TRAIL_LENGTH * 3) ball.trail.splice(0, 3);
  return events;
}

/** Is the ball wholly over a goal line between the posts and under the bar? Returns -1 (left goal), 1 (right) or 0. */
export function goalCrossed(ball) {
  const inMouth = Math.abs(ball.y - PITCH.width / 2) < POST_HALF && ball.z < PITCH.goalHeight;
  if (!inMouth) return 0;
  if (ball.x < -BALL.radius) return -1;
  if (ball.x > PITCH.length + BALL.radius) return 1;
  return 0;
}

/**
 * Where a free ball rolling or flying now will be after t seconds, ignoring bounces (for
 * interceptions); z is its height then, 0 once it has come down.
 */
export function predictBall(ball, t) {
  if (ball.owner) return { x: ball.x + ball.vx * t, y: ball.y + ball.vy * t, z: 0 };
  const z = Math.max(0, ball.z + ball.vz * t - 0.5 * BALL.gravity * t * t);
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 0.01) return { x: ball.x, y: ball.y, z };
  const decel = ball.z > 0.3 ? BALL.airDrag * speed : BALL.rollDecel + speed * BALL.rollDrag * 0.5;
  const stopTime = speed / decel;
  const tt = Math.min(t, stopTime);
  const travelled = speed * tt - 0.5 * decel * tt * tt;
  return { x: ball.x + (ball.vx / speed) * travelled, y: ball.y + (ball.vy / speed) * travelled, z };
}
