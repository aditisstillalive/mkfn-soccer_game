// The laws of the game: the match phases, kick-offs (with both sides in their own halves),
// throw-ins, corners, goal kicks, free kicks and penalties, fouls and cautions, goals and the
// ball leaving the field, and the 9.15 m every opponent must give at a dead ball.
import { BALL, MATCH, PITCH, clamp } from './config.js';
import { FORMATIONS } from './formations.js';
import { gainBall, goalCrossed, placeBall } from './ballPhysics.js';
import { depthOf, worldX } from './teamShape.js';
import { bestPass } from './carrierAI.js';
import { substitutionsAtStoppage } from './substitutions.js';
import { matchMinute } from './match.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_RESTART = 'restart';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

export function setupKickoff(match, teamIndex) {
  if (match.clock > 0) substitutionsAtStoppage(match);
  match.phase = PHASE_KICKOFF;
  match.phaseTimer = 0;
  match.kickoffTeam = teamIndex;
  const ball = match.ball;
  placeBall(ball, PITCH.length / 2, PITCH.width / 2);
  ball.lastTouch = null;
  ball.shot = null;
  for (const team of match.teams) {
    const slots = FORMATIONS[team.formation];
    for (const player of team.players) {
      const slot = slots[player.slot];
      const depth = Math.min(PITCH.length / 2 - 1.5, 3 + slot.depth * 62);
      const across = team.dir > 0 ? slot.width : 1 - slot.width;
      player.x = worldX(team, depth);
      player.y = 4 + across * (PITCH.width - 8);
      player.vx = player.vy = 0;
      player.facing = team.dir > 0 ? 0 : Math.PI;
      player.slide = player.stun = player.dive = 0;
      if (team.index !== teamIndex && Math.hypot(player.x - PITCH.length / 2, player.y - PITCH.width / 2) < PITCH.circleRadius + 1) {
        player.x = worldX(team, PITCH.length / 2 - PITCH.circleRadius - 1.5);
      }
    }
  }
  // The kick-off taker stands on the spot with the ball; a strike partner beside them.
  const team = match.teams[teamIndex];
  const forwards = team.players.filter((p) => p.role === 'FW');
  const taker = forwards[0] ?? team.players[10];
  taker.x = PITCH.length / 2 - team.dir * 0.4;
  taker.y = PITCH.width / 2;
  gainBall(ball, taker);
  match.possessionTeam = team;
  match.restart = { type: 'kickoff', team, taker };
}

/** Stop play and set the ball for a restart: throw, corner, goalkick, freekick or penalty. */
export function setupRestart(match, type, team, x, y) {
  substitutionsAtStoppage(match);
  match.phase = PHASE_RESTART;
  match.phaseTimer = 0;
  const ball = match.ball;
  placeBall(ball, x, y);
  ball.shot = null;
  let taker;
  if (type === 'goalkick') taker = team.players[0];
  else if (type === 'penalty' || (type === 'freekick' && depthOf(team, x) > 70)) taker = [...team.players].filter((p) => !p.keeper).sort((a, b) => b.shooting - a.shooting)[0];
  else taker = [...team.players].filter((p) => !p.keeper).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  // Stand the taker behind the ball, facing into play.
  const intoX = type === 'throw' ? 0 : team.dir;
  const intoY = type === 'throw' ? (y < 1 ? 1 : -1) : 0;
  taker.x = x - intoX * 0.7;
  taker.y = y - intoY * 0.7;
  taker.vx = taker.vy = 0;
  taker.facing = Math.atan2(intoY, intoX);
  taker.slide = taker.stun = 0;
  gainBall(ball, taker);
  match.possessionTeam = team;
  match.restart = { type, team, taker };
  if (type === 'penalty') {
    const keeper = match.teams[1 - team.index].players[0];
    keeper.x = worldX(keeper.team, 0.4);
    keeper.y = PITCH.width / 2;
    keeper.dive = 0;
  }
}

export function awardFoul(match, offender, victim) {
  const team = victim.team;
  match.stats.onFoul(offender.team.index);
  const inBox = depthOf(offender.team, victim.x) < PITCH.penaltyDepth && Math.abs(victim.y - PITCH.width / 2) < PITCH.penaltyWidth / 2;
  match.emit('foul', { player: offender, victim, penalty: inBox });
  match.emit('whistle', { label: inBox ? 'Penalty awarded' : 'Free kick', short: true });
  if (match.rng.chance(offender.slide > 0 ? 0.45 : 0.18)) {
    offender.cards = (offender.cards ?? 0) + 1;
    match.stats.onCard(offender.team.index);
    match.emit('card', { player: offender });
  }
  if (inBox) setupRestart(match, 'penalty', team, worldX(team, PITCH.length - PITCH.penaltySpot), PITCH.width / 2);
  else setupRestart(match, 'freekick', team, clamp(victim.x, 1, PITCH.length - 1), clamp(victim.y, 1, PITCH.width - 1));
}

/** The AI's choice at a dead ball: shoot a penalty or a close free kick, cross a corner, else pass. */
export function restartAction(match, taker, type) {
  const team = taker.team;
  if (type === 'penalty') {
    const side = match.rng.chance(0.5) ? 1 : -1;
    return { type: 'shoot', aimY: PITCH.width / 2 + side * match.rng.range(1.6, 3.1), power: match.rng.range(0.55, 0.85), curl: 0 };
  }
  const goalDist = Math.hypot(worldX(team, PITCH.length) - taker.x, PITCH.width / 2 - taker.y);
  if (type === 'freekick' && goalDist < 28) {
    const side = taker.y < PITCH.width / 2 ? 1 : -1;
    return { type: 'shoot', aimY: PITCH.width / 2 + side * 2.6, power: 0.7, curl: -side * team.dir * 1.2 };
  }
  if (type === 'corner') {
    const tx = worldX(team, PITCH.length - match.rng.range(6, 12));
    return { type: 'cross', tx, ty: PITCH.width / 2 + match.rng.range(-6, 6) };
  }
  const pass = bestPass(match, taker);
  if (pass) return { type: 'pass', receiver: pass.receiver, through: false, lofted: pass.lofted || type === 'goalkick' };
  return { type: 'clear' };
}

/** Ball over a line: goal, throw-in, corner or goal kick. Returns true if play stopped. */
export function checkBoundaries(match) {
  const ball = match.ball;
  const side = goalCrossed(ball);
  if (side !== 0 && !ball.inNet) {
    const scorers = match.teams.find((team) => team.dir === side);
    const scorer = ball.lastTouch;
    const ownGoal = !!scorer && scorer.team !== scorers;
    match.score[scorers.index] += 1;
    match.stats.onGoal(scorers.index, matchMinute(match), scorer, ownGoal);
    if (scorer && !ownGoal) scorer.record.goals += 1;
    ball.inNet = 1;
    match.phase = PHASE_GOAL;
    match.phaseTimer = 0;
    match.lastGoal = { team: scorers.index, scorer, ownGoal, minute: matchMinute(match), side, x: ball.x, y: ball.y, z: ball.z };
    match.emit('goal', { team: scorers.index, club: scorers.club, scorer, ownGoal, side });
    for (const player of scorers.players) player.celebrate = MATCH.goalPause;
    return true;
  }
  if (ball.inNet) return false;
  const last = ball.lastTouch;
  if (ball.y < -BALL.radius || ball.y > PITCH.width + BALL.radius) {
    const team = last ? match.teams[1 - last.team.index] : match.teams[0];
    setupRestart(match, 'throw', team, clamp(ball.x, 0.5, PITCH.length - 0.5), ball.y < 0 ? 0 : PITCH.width);
    match.emit('whistle', { label: `Throw-in ${team.club.short}`, short: true, quiet: true });
    return true;
  }
  if (ball.x < -BALL.radius || ball.x > PITCH.length + BALL.radius) {
    const sideX = ball.x < 0 ? 0 : PITCH.length;
    const defending = match.teams.find((team) => worldX(team, 0) === sideX);
    const attacking = match.teams[1 - defending.index];
    if (ball.shot) match.emit('miss', { player: ball.shot.shooter });
    if (last && last.team === defending) {
      match.stats.onCorner(attacking.index);
      setupRestart(match, 'corner', attacking, sideX === 0 ? 0.4 : PITCH.length - 0.4, ball.y < PITCH.width / 2 ? 0.4 : PITCH.width - 0.4);
      match.emit('corner', { club: attacking.club });
    } else {
      setupRestart(match, 'goalkick', defending, worldX(defending, PITCH.goalAreaDepth), PITCH.width / 2 + (ball.y < PITCH.width / 2 ? -5 : 5));
      match.emit('whistle', { label: `Goal kick ${defending.club.short}`, short: true, quiet: true });
    }
    return true;
  }
  return false;
}

/** Everyone but the taker keeps their distance at a dead ball (9.15 m; outside the box at a penalty). */
export function holdDistance(match) {
  const restart = match.restart;
  const ball = match.ball;
  for (const player of match.players) {
    if (player === restart.taker) continue;
    if (restart.type === 'penalty') {
      if (player.keeper && player.team !== restart.team) continue;
      const depth = depthOf(restart.team, player.x);
      if (depth > PITCH.length - PITCH.penaltyDepth - 1) player.x = worldX(restart.team, PITCH.length - PITCH.penaltyDepth - 1.5);
      continue;
    }
    if (player.team === restart.team) continue;
    const dx = player.x - ball.x;
    const dy = player.y - ball.y;
    const d = Math.hypot(dx, dy);
    const min = restart.type === 'throw' ? 2 : PITCH.circleRadius;
    if (d < min && d > 0.01) {
      player.x = ball.x + (dx / d) * min;
      player.y = ball.y + (dy / d) * min;
    }
  }
}

