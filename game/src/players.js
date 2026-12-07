// Footballers as bodies: each one steers by an intent (a move direction, sprint or not, and an
// action for actions.js), accelerates and turns at human rates, slides into tackles, and spends
// stamina. Tired legs lose top speed, so sprinting and pressing have a cost that shows on the clock.
import { PITCH, PLAYER, STAMINA, clamp } from './config.js';

export function createPlayer(team, slot, info, role) {
  return {
    id: team.index * 11 + slot,
    team,
    slot,
    role,
    keeper: role === 'GK',
    name: info.name,
    surname: info.surname,
    number: info.number,
    pace: info.pace,
    passing: info.passing,
    shooting: info.shooting,
    tackling: info.tackling,
    keeping: info.keeping,
    engine: info.engine,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 0,
    stamina: 1,
    intent: { mx: 0, my: 0, sprint: false, action: null },
    kickCooldown: 0,
    tackleCooldown: 0,
    slide: 0,
    slideDirX: 0,
    slideDirY: 0,
    stun: 0,
    dive: 0,
    diveX: 0,
    diveY: 0,
    celebrate: 0,
    runPhase: 0,
    distance: 0,
    sprinting: false,
    pressing: false,
    // Per-player match record for ratings on the full-time sheet.
    record: { passes: 0, passesDone: 0, shots: 0, goals: 0, tackles: 0, saves: 0, touches: 0 },
  };
}

/** Point the intent at (tx, ty): full speed when far, easing off inside `arrive` metres. */
export function steerTo(player, tx, ty, sprint = false, arrive = 2.5) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  const intent = player.intent;
  if (dist < 0.25) {
    intent.mx = 0;
    intent.my = 0;
    intent.sprint = false;
    return dist;
  }
  const scale = Math.min(1, dist / arrive) / dist;
  intent.mx = dx * scale;
  intent.my = dy * scale;
  intent.sprint = sprint && dist > 3;
  return dist;
}

/** How fast this player can run right now, m/s. */
export function topSpeed(player, sprint, withBall) {
  const legs = STAMINA.slowFloor + (1 - STAMINA.slowFloor) * Math.min(1, player.stamina * 1.35);
  const base = sprint ? PLAYER.sprintSpeed : PLAYER.jogSpeed;
  return base * (0.86 + player.pace * 0.18) * legs * (withBall ? 0.9 : 1);
}

/** Start a sliding tackle toward (dx, dy); it carries the player a few metres and leaves them grounded. */
export function startSlide(player, dx, dy) {
  const len = Math.hypot(dx, dy) || 1;
  player.slide = PLAYER.slideTime;
  player.slideDirX = dx / len;
  player.slideDirY = dy / len;
  player.tackleCooldown = PLAYER.tackleCooldown + 0.4;
  player.stamina = Math.max(0, player.stamina - 0.03);
}

function turnToward(player, angle, rate) {
  let diff = angle - player.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  player.facing += clamp(diff, -rate, rate);
}

/** Move one player by dt under its intent; `drain` scales stamina spent pressing (team tactic). */
export function stepPlayer(player, dt, hasBall, drain) {
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
  player.celebrate = Math.max(0, player.celebrate - dt);
  const intent = player.intent;
  let targetVx = 0;
  let targetVy = 0;
  if (player.slide > 0) {
    player.slide -= dt;
    const speed = PLAYER.sprintSpeed * (0.4 + player.slide / PLAYER.slideTime);
    targetVx = player.slideDirX * speed;
    targetVy = player.slideDirY * speed;
    player.vx = targetVx;
    player.vy = targetVy;
    if (player.slide <= 0) player.stun = 0.45;
  } else if (player.stun > 0 || player.dive > 0) {
    player.stun = Math.max(0, player.stun - dt);
    player.vx *= 1 - Math.min(1, dt * 6);
    player.vy *= 1 - Math.min(1, dt * 6);
  } else {
    const mag = Math.min(1, Math.hypot(intent.mx, intent.my));
    const speed = topSpeed(player, intent.sprint, hasBall) * mag;
    if (mag > 0.01) {
      targetVx = (intent.mx / Math.hypot(intent.mx, intent.my)) * speed;
      targetVy = (intent.my / Math.hypot(intent.mx, intent.my)) * speed;
    }
    const ax = targetVx - player.vx;
    const ay = targetVy - player.vy;
    const change = Math.hypot(ax, ay);
    const maxChange = PLAYER.accel * dt * (hasBall ? 0.8 : 1);
    if (change > maxChange) {
      player.vx += (ax / change) * maxChange;
      player.vy += (ay / change) * maxChange;
    } else {
      player.vx = targetVx;
      player.vy = targetVy;
    }
  }
  if (player.dive > 0) {
    player.dive -= dt;
    player.vx = player.diveX;
    player.vy = player.diveY;
    player.diveX *= 1 - Math.min(1, dt * 3);
    player.diveY *= 1 - Math.min(1, dt * 3);
  }
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 0.4 && player.slide <= 0) turnToward(player, Math.atan2(player.vy, player.vx), PLAYER.turnRate * dt * (hasBall ? 0.75 : 1));
  player.x = clamp(player.x + player.vx * dt, -4, PITCH.length + 4);
  player.y = clamp(player.y + player.vy * dt, -3, PITCH.width + 3);

  // Stamina: sprinting and pressing spend it, walking earns it back; a good engine spends less.
  player.sprinting = intent.sprint && speed > PLAYER.jogSpeed * 0.9;
  const thrift = 1.25 - player.engine * 0.5;
  let cost = 0;
  if (player.sprinting) cost += STAMINA.sprintDrain;
  else if (speed > 3) cost += STAMINA.runDrain;
  if (player.pressing) cost += STAMINA.pressDrain * drain;
  if (cost > 0) player.stamina = Math.max(0, player.stamina - cost * thrift * dt);
  else player.stamina = Math.min(1, player.stamina + STAMINA.recover * dt * (speed < 1.5 ? 1.4 : 0.6));
  player.runPhase += speed * dt * 2.4;
  player.distance += speed * dt;
}

/** Push overlapping bodies apart so players never stand inside each other. */
export function separatePlayers(players) {
  const min = PLAYER.radius * 2;
  for (let i = 0; i < players.length; i += 1) {
    const a = players[i];
    for (let j = i + 1; j < players.length; j += 1) {
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / 2;
      a.x -= (dx / d) * push;
      a.y -= (dy / d) * push;
      b.x += (dx / d) * push;
      b.y += (dy / d) * push;
    }
  }
}
