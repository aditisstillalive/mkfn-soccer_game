// What a footballer can do to the ball: a ground pass weighted to arrive at a team-mate's feet,
// a through ball into space, a lofted pass, a driven or chipped shot with rise and curl, a
// clearance, and standing or sliding tackles. Skill, pressure and tired legs all widen the error.
import { BALL, KICK, PITCH, PLAYER, clamp } from './config.js';
import { gainBall, strikeBall } from './ballPhysics.js';
import { startSlide } from './players.js';

/** 0 (free) .. 1 (an opponent at your shoulder): how hurried a player on the ball is. */
export function pressureOn(match, player) {
  let nearest = Infinity;
  for (const other of match.players) {
    if (other.team === player.team) continue;
    nearest = Math.min(nearest, Math.hypot(other.x - player.x, other.y - player.y));
  }
  return clamp(1 - (nearest - 1) / 5, 0, 1);
}

/** Ground speed that carries a ball `dist` metres and arrives at `arrive` m/s (bisection on the rolling model). */
export function groundPassSpeed(dist, arrive) {
  const c = BALL.rollDecel;
  const k = BALL.rollDrag;
  const travel = (v0) => (v0 <= arrive ? 0 : ((v0 - arrive) - (c / k) * Math.log((c + k * v0) / (c + k * arrive))) / k);
  let low = arrive;
  let high = 60;
  for (let i = 0; i < 30; i += 1) {
    const mid = (low + high) / 2;
    if (travel(mid) < dist) low = mid;
    else high = mid;
  }
  return high;
}

function kickError(match, player, skill, extra) {
  const sigma = (1 - skill) * 0.11 + pressureOn(match, player) * 0.05 + (1 - player.stamina) * 0.06 + extra;
  return match.rng.gauss() * sigma;
}

function rotate(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * Pass to the point (tx, ty): on the ground, or lofted over a line. `receiver` (optional) is who
 * it is for, so team-mates know whose ball it is. Returns the kick for the HUD's pass trace.
 */
export function passToPoint(match, player, tx, ty, lofted, receiver = null) {
  const ball = match.ball;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const err = kickError(match, player, player.passing, dist / 900);
  const dir = rotate(dx / dist, dy / dist, err);
  const lengthError = 1 + match.rng.gauss() * (1 - player.passing) * 0.12;
  let vx;
  let vy;
  let vz;
  if (lofted) {
    const flight = 0.85 + dist / 30;
    const horizontal = (dist / flight) * 1.06 * lengthError;
    vx = dir.x * horizontal;
    vy = dir.y * horizontal;
    vz = (BALL.gravity * flight) / 2;
  } else {
    const speed = clamp(groundPassSpeed(dist, KICK.arriveSpeed) * lengthError, KICK.passMinSpeed, KICK.passMaxSpeed);
    vx = dir.x * speed;
    vy = dir.y * speed;
    vz = dist > 28 ? 1.4 : 0.2;
  }
  strikeBall(ball, player, vx, vy, vz, 0);
  ball.passTarget = receiver;
  ball.passFrom = receiver ? player.team : null;
  player.kickCooldown = PLAYER.kickCooldown;
  // Only a ball aimed at a team-mate is a pass; clearances and crosses into space are not.
  if (receiver) {
    player.record.passes += 1;
    match.stats.onPass(player.team.index);
  }
  match.emit('pass', { player, receiver, lofted, tx, ty });
  return { tx, ty, lofted };
}

/** Pass to a team-mate: to their feet, or (through) into the space ahead of their run. */
export function passTo(match, player, receiver, through, lofted) {
  let tx = receiver.x;
  let ty = receiver.y;
  const dist = Math.hypot(tx - player.x, ty - player.y);
  const lead = through ? 0.9 + dist / 28 : 0.35 + dist / 60;
  tx += receiver.vx * lead;
  ty += receiver.vy * lead;
  if (through) tx += receiver.team.dir * 4.5;
  tx = clamp(tx, 1, PITCH.length - 1);
  ty = clamp(ty, 1, PITCH.width - 1);
  return passToPoint(match, player, tx, ty, lofted, receiver);
}

/**
 * Shoot at the goal the player's team attacks. aimY is the target across the goal mouth (null:
 * the far corner), power 0..1 from the charge; more power means a faster shot that rises higher.
 */
export function shoot(match, player, aimY, power, curl = 0) {
  const ball = match.ball;
  const goalX = player.team.dir > 0 ? PITCH.length : 0;
  const centre = PITCH.width / 2;
  const half = PITCH.goalWidth / 2 - 0.45;
  const target = aimY ?? (ball.y < centre ? centre + half : centre - half);
  const ty = clamp(target, centre - half - 0.4, centre + half + 0.4);
  const dx = goalX + player.team.dir * 0.5 - ball.x;
  const dy = ty - ball.y;
  const dist = Math.hypot(dx, dy);
  const speed = (KICK.shotMinSpeed + (KICK.shotMaxSpeed - KICK.shotMinSpeed) * power) * (0.85 + player.shooting * 0.15);
  const err = kickError(match, player, player.shooting, dist / 420 + power * 0.025);
  const dir = rotate(dx / dist, dy / dist, err);
  const height = 0.25 + power * power * 2.1 + Math.abs(match.rng.gauss()) * (1 - player.shooting) * 1.4;
  const flight = dist / speed;
  const vz = (height + 0.5 * BALL.gravity * flight * flight) / flight;
  strikeBall(ball, player, dir.x * speed, dir.y * speed, Math.min(vz, 14), curl);
  ball.passTarget = null;
  ball.shot = { team: player.team, shooter: player, time: match.time, xg: expectedGoal(ball.x, ball.y, player.team.dir) };
  player.kickCooldown = PLAYER.kickCooldown;
  player.record.shots += 1;
  match.stats.onShot(player.team.index, ball.shot.xg);
  match.emit('shot', { player, power, speed, xg: ball.shot.xg });
}

/** Chance a shot from (x, y) scores, from its distance and the angle the goal mouth subtends. */
export function expectedGoal(x, y, dir) {
  const goalX = dir > 0 ? PITCH.length : 0;
  const dist = Math.hypot(goalX - x, PITCH.width / 2 - y);
  const a1 = Math.atan2(PITCH.width / 2 - PITCH.goalWidth / 2 - y, Math.abs(goalX - x));
  const a2 = Math.atan2(PITCH.width / 2 + PITCH.goalWidth / 2 - y, Math.abs(goalX - x));
  const angle = Math.abs(a2 - a1);
  return clamp(1 / (1 + Math.exp(-(-1.2 + angle * 3.2 - dist * 0.09))), 0.01, 0.85);
}

/** Hoof it long and high toward the halfway line, away from danger. */
export function clear(match, player) {
  const tx = clamp(player.x + player.team.dir * 40, 5, PITCH.length - 5);
  const ty = clamp(player.y + match.rng.range(-18, 18), 6, PITCH.width - 6);
  passToPoint(match, player, tx, ty, true, null);
}

/**
 * Standing tackle on the ball carrier within reach: win it clean, knock it loose, or be beaten
 * (briefly off balance). A rare mistimed one is a foul. Returns 'won' | 'loose' | 'beaten' | 'foul'.
 */
export function standingTackle(match, defender) {
  const ball = match.ball;
  const carrier = ball.owner;
  defender.tackleCooldown = PLAYER.tackleCooldown;
  if (!carrier || carrier.team === defender.team) return 'miss';
  const facing = Math.cos(carrier.facing) * (defender.x - carrier.x) + Math.sin(carrier.facing) * (defender.y - carrier.y);
  const fromFront = facing > 0 ? 0.12 : -0.1;
  const p = 0.3 + defender.tackling * 0.42 - carrier.pace * 0.18 + fromFront + (1 - carrier.stamina) * 0.15 - (1 - defender.stamina) * 0.15;
  const roll = match.rng.next();
  if (roll < 0.05 + (facing < 0 ? 0.06 : 0)) return foul(match, defender, carrier);
  if (roll < p) {
    gainBall(ball, defender);
    defender.record.tackles += 1;
    match.stats.onTackle(defender.team.index);
    match.emit('tackle', { player: defender, victim: carrier });
    return 'won';
  }
  if (roll < p + 0.2) {
    strikeBall(ball, defender, (ball.x - defender.x) * 3 + match.rng.range(-2, 2), (ball.y - defender.y) * 3 + match.rng.range(-2, 2), 0.5, 0);
    match.emit('tackle', { player: defender, victim: carrier, loose: true });
    return 'loose';
  }
  defender.stun = 0.4;
  return 'beaten';
}

/** Throw into a sliding tackle toward the ball (or where it is heading). */
export function slideTackle(match, defender) {
  const ball = match.ball;
  const lead = 0.25;
  startSlide(defender, ball.x + ball.vx * lead - defender.x, ball.y + ball.vy * lead - defender.y);
  match.emit('slide', { player: defender });
}

/** While sliding: meet the ball first and it is ours; meet the man first, from behind, and it is a foul. */
export function resolveSlide(match, defender) {
  const ball = match.ball;
  const toBall = Math.hypot(ball.x - defender.x, ball.y - defender.y);
  if (toBall < 1.05 && ball.z < 0.8) {
    const carrier = ball.owner;
    if (carrier && carrier.team !== defender.team) carrier.stun = 0.6;
    strikeBall(ball, defender, defender.slideDirX * 9 + match.rng.range(-2, 2), defender.slideDirY * 9 + match.rng.range(-2, 2), 0.6, 0);
    defender.slide = Math.min(defender.slide, 0.15);
    defender.record.tackles += 1;
    match.stats.onTackle(defender.team.index);
    match.emit('tackle', { player: defender, victim: carrier, slide: true });
    return true;
  }
  const carrier = ball.owner;
  if (carrier && carrier.team !== defender.team && Math.hypot(carrier.x - defender.x, carrier.y - defender.y) < 0.9) {
    const behind = Math.cos(carrier.facing) * defender.slideDirX + Math.sin(carrier.facing) * defender.slideDirY > 0.3;
    if (behind || match.rng.chance(0.35)) {
      defender.slide = 0;
      foul(match, defender, carrier);
      return true;
    }
  }
  return false;
}

function foul(match, offender, victim) {
  victim.stun = 0.8;
  match.awardFoul(offender, victim);
  return 'foul';
}
