// The match: two teams of eleven, the ball, the clock and the laws. One fixed step runs the
// phase machine (kickoff, play, restart, goal, half time, full time), asks the AI for every
// player's intent (a human-steered player's comes from humanControl.js), carries out actions,
// moves bodies and ball, hands the ball to whoever controls it, and calls goals, throw-ins,
// corners, goal kicks, free kicks and penalties. Everything that happens is emitted as an event.
import { BALL, DIFFICULTY, MATCH, PITCH, PLAYER, STEP, TACTICS, clamp } from './config.js';
import { buildSquad, clubById } from './clubs.js';
import { FORMATIONS } from './formations.js';
import { createRandom } from './random.js';
import { createBall, gainBall, goalCrossed, placeBall, stepBall, BALL_BOUNCE, BALL_NET, BALL_WOODWORK } from './ballPhysics.js';
import { createPlayer, separatePlayers, stepPlayer, steerTo } from './players.js';
import { assignDuties, depthOf, offBallIntent, updateAnchors, worldX } from './teamShape.js';
import { bestPass, carrierIntent, performCarrierAction } from './carrierAI.js';
import { keeperIntent, keeperSave } from './keeper.js';
import { passTo, passToPoint, resolveSlide, shoot, slideTackle, standingTackle } from './actions.js';
import { createStats, tickStats } from './stats.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_RESTART = 'restart';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

function createTeam(index, clubId, formation, tactic, human) {
  const club = clubById(clubId);
  const team = { index, club, formation: formation ?? club.formation, tactic, human, dir: index === 0 ? 1 : -1, players: [], controlled: null };
  const squad = buildSquad(club);
  const slots = FORMATIONS[team.formation];
  for (let slot = 0; slot < 11; slot += 1) team.players.push(createPlayer(team, slot, squad[slot], slots[slot].role));
  return team;
}

/**
 * A new match. options: home, away (club ids), seed, humanHome (bool), homeTactic, awayTactic
 * (TACTICS index), homeFormation, awayFormation, difficulty (DIFFICULTY index), halfSeconds.
 */
export function createMatch(options) {
  const rng = createRandom(options.seed ?? 1);
  const difficulty = DIFFICULTY[options.difficulty ?? 1];
  const teams = [
    createTeam(0, options.home, options.homeFormation, options.homeTactic ?? 1, options.humanHome ?? false),
    createTeam(1, options.away, options.awayFormation, options.awayTactic ?? 1, false),
  ];
  const match = {
    rng,
    dt: STEP,
    time: 0,
    clock: 0,
    half: 1,
    halfSeconds: options.halfSeconds ?? MATCH.halfSeconds,
    stoppage: [rng.int(1, 3), rng.int(2, 5)],
    phase: PHASE_KICKOFF,
    phaseTimer: 0,
    teams,
    players: [...teams[0].players, ...teams[1].players],
    ball: createBall(),
    score: [0, 0],
    possessionTeam: null,
    firstKickoff: 0,
    kickoffTeam: 0,
    restart: null,
    stats: createStats(),
    events: [],
    aiReaction: difficulty.reaction,
    aiTackleRate: 3 + difficulty.aiSkill * 3,
    aiSkill: difficulty.aiSkill,
    excitement: 0.2,
    lastGoal: null,
    emit(type, data = {}) {
      match.events.push({ type, ...data });
    },
    awardFoul: (offender, victim) => awardFoul(match, offender, victim),
  };
  // The computer side plays to the difficulty; the human's side to its own squad.
  if (options.humanHome) for (const player of teams[1].players) scaleSkill(player, difficulty.aiSkill);
  setupKickoff(match, 0);
  return match;
}

function scaleSkill(player, skill) {
  const k = 0.75 + skill * 0.25;
  player.passing *= k;
  player.shooting *= k;
  player.tackling *= k;
  player.pace *= 0.9 + skill * 0.1;
}

/** Match minute shown on the clock (0..90+). */
export function matchMinute(match) {
  return match.clock / 60;
}

/** Game seconds of the half end, stoppage included. */
function halfEnd(match) {
  return (match.half * MATCH.halfMinutes + match.stoppage[match.half - 1]) * 60;
}

/** Seconds of shown time per real second. */
function clockRate(match) {
  return (MATCH.halfMinutes * 60) / match.halfSeconds;
}

function setupKickoff(match, teamIndex) {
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

function awardFoul(match, offender, victim) {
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
function restartAction(match, taker, type) {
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

/** Carry out a player's intent action (from AI or human). */
function performAction(match, player, action) {
  const ball = match.ball;
  const owns = ball.owner === player;
  // First-time strikes: a free ball at your feet can be hit without stopping it.
  const atFeet = !ball.owner && ball.z < BALL.controlHeight && Math.hypot(ball.x - player.x, ball.y - player.y) < 1.4 && player.kickCooldown <= 0;
  switch (action.type) {
    case 'pass':
    case 'shoot':
    case 'clear':
      if (owns || atFeet) performCarrierAction(match, player, action);
      break;
    case 'passPoint':
      if (owns || atFeet) passToPoint(match, player, action.tx, action.ty, action.lofted, action.receiver ?? null);
      break;
    case 'cross':
      if (owns) passToPoint(match, player, action.tx, action.ty, true, null);
      break;
    case 'humanPass':
      if (owns || atFeet) passTo(match, player, action.receiver, action.through, action.lofted);
      break;
    case 'humanShoot':
      if (owns || atFeet) shoot(match, player, action.aimY, action.power, action.curl ?? 0);
      break;
    case 'tackle':
      if (ball.owner && ball.owner.team !== player.team && player.tackleCooldown <= 0) {
        const d = Math.hypot(ball.x - player.x, ball.y - player.y);
        if (d < PLAYER.tackleRange) standingTackle(match, player);
        else if (action.slide && d < PLAYER.slideRange + 1) slideTackle(match, player);
      } else if (action.slide && player.tackleCooldown <= 0 && player.slide <= 0) slideTackle(match, player);
      break;
    default:
      break;
  }
}

/** Ball control: the first eligible player to a free ball takes it (a hard ball may bounce off). */
function settleBall(match) {
  const ball = match.ball;
  if (ball.owner || ball.inNet) return;
  for (const team of match.teams) {
    const keeper = team.players[0];
    if (keeperSave(match, keeper)) {
      if (ball.owner === keeper) afterControl(match, keeper);
      return;
    }
  }
  if (ball.z > BALL.controlHeight) return;
  let taker = null;
  let best = PLAYER.controlRange;
  for (const player of match.players) {
    if (player.kickCooldown > 0 || player.stun > 0 || player.slide > 0) continue;
    if (player.keeper && player.dive > 0) continue;
    const d = Math.hypot(ball.x - player.x, ball.y - player.y);
    const reach = player === ball.passTarget ? best + 0.35 : best;
    if (d < reach) {
      best = d;
      taker = player;
    }
  }
  if (!taker) return;
  const speed = Math.hypot(ball.vx - taker.vx, ball.vy - taker.vy);
  const intended = taker === ball.passTarget;
  const control = clamp(1.35 - speed / (intended ? 32 : 22), 0.25, 1);
  if (!match.rng.chance(control)) {
    // A heavy touch: the ball cannons off the player.
    ball.vx = -ball.vx * 0.35 + match.rng.range(-2, 2);
    ball.vy = -ball.vy * 0.35 + match.rng.range(-2, 2);
    ball.lastTouch = taker;
    taker.kickCooldown = 0.25;
    match.emit('touch', { player: taker });
    return;
  }
  gainBall(ball, taker);
  afterControl(match, taker);
}

function afterControl(match, player) {
  const ball = match.ball;
  const team = player.team;
  if (ball.passFrom === team && match.lastPasser && match.lastPasser.team === team && match.lastPasser !== player) {
    match.stats.onPassDone(team.index);
    match.lastPasser.record.passesDone += 1;
  } else if (ball.passFrom && ball.passFrom !== team) match.emit('interception', { player });
  ball.passFrom = null;
  ball.shot = null;
  player.record.touches += 1;
  if (match.possessionTeam !== team) match.emit('turnover', { team });
  match.possessionTeam = team;
}

/** Ball over a line: goal, throw-in, corner or goal kick. Returns true if play stopped. */
function checkBoundaries(match) {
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
function holdDistance(match) {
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

function decideIntents(match) {
  const ball = match.ball;
  for (const team of match.teams) {
    updateAnchors(match, team);
    assignDuties(match, team);
  }
  for (const player of match.players) {
    if (player.team.human && player === player.team.controlled) continue;
    if (player.keeper) keeperIntent(match, player);
    else if (ball.owner === player) carrierIntent(match, player);
    else offBallIntent(match, player);
  }
}

function moveEveryone(match) {
  const ball = match.ball;
  for (const player of match.players) {
    const drain = TACTICS[player.team.tactic].drain;
    stepPlayer(player, match.dt, ball.owner === player, drain);
  }
  separatePlayers(match.players);
}

/** Celebrations, walk-offs and the dead-ball wait: everyone drifts to their shape or the scorer. */
function idleIntents(match) {
  const goal = match.lastGoal;
  for (const team of match.teams) updateAnchors(match, team);
  for (const player of match.players) {
    player.intent.action = null;
    if (match.phase === PHASE_GOAL && goal && player.team.index === goal.team && goal.scorer && !goal.ownGoal) {
      const scorer = goal.scorer;
      if (player === scorer) steerTo(player, goal.side > 0 ? PITCH.length - 2 : 2, goal.y < PITCH.width / 2 ? 2 : PITCH.width - 2, true, 1);
      else steerTo(player, scorer.x - player.team.dir * 1.5, scorer.y + ((player.slot % 3) - 1) * 1.6, !player.keeper, 1.5);
    } else steerTo(player, player.anchorX ?? player.x, player.anchorY ?? player.y, false, 3);
  }
}

/** Advance the match one fixed step. */
export function stepMatch(match) {
  const dt = match.dt;
  match.time += dt;
  match.phaseTimer += dt;
  const ball = match.ball;
  const running = match.phase === PHASE_PLAY || match.phase === PHASE_RESTART || match.phase === PHASE_KICKOFF;
  if (running) match.clock += dt * clockRate(match);

  switch (match.phase) {
    case PHASE_KICKOFF:
    case PHASE_RESTART: {
      const restart = match.restart;
      const human = restart.team.human && restart.team.controlled === restart.taker;
      decideIntents(match);
      const taker = restart.taker;
      const humanAction = human ? taker.intent.action : null;
      taker.intent.mx = taker.intent.my = 0;
      taker.intent.action = null;
      moveEveryone(match);
      holdDistance(match);
      if (ball.owner !== taker) gainBall(ball, taker);
      const pause = match.phase === PHASE_KICKOFF ? MATCH.kickoffPause : MATCH.restartPause;
      if (match.phaseTimer < pause) break;
      let action = humanAction && humanAction.type !== 'tackle' ? humanAction : null;
      if (!action && (!human || match.phaseTimer > pause + 6)) {
        if (restart.type === 'kickoff') {
          const mates = restart.team.players.filter((p) => p.role === 'MF');
          const nearest = mates.sort((a, b) => Math.hypot(a.x - taker.x, a.y - taker.y) - Math.hypot(b.x - taker.x, b.y - taker.y))[0];
          action = { type: 'pass', receiver: nearest, through: false, lofted: false };
        } else action = restartAction(match, taker, restart.type);
      }
      if (!action) break;
      if (restart.type === 'kickoff') match.emit('whistle', { label: match.half === 1 && match.clock < 60 ? 'Kick-off' : 'Play restarts' });
      match.phase = PHASE_PLAY;
      match.phaseTimer = 0;
      match.lastPasser = taker;
      performAction(match, taker, action);
      if (ball.owner === taker) match.phase = PHASE_RESTART;
      taker.kickCooldown = 0.5;
      break;
    }
    case PHASE_PLAY: {
      decideIntents(match);
      for (const player of match.players) {
        const action = player.intent.action;
        if (!action) continue;
        player.intent.action = null;
        const hadBall = ball.owner === player;
        performAction(match, player, action);
        if (hadBall && ball.owner !== player) match.lastPasser = player;
      }
      moveEveryone(match);
      for (const player of match.players) if (player.slide > 0 && resolveSlide(match, player) && match.phase !== PHASE_PLAY) return;
      settleBall(match);
      break;
    }
    case PHASE_GOAL:
      idleIntents(match);
      moveEveryone(match);
      if (match.phaseTimer > MATCH.goalPause) {
        const conceded = 1 - match.lastGoal.team;
        if (match.clock >= halfEnd(match)) endHalf(match);
        else setupKickoff(match, conceded);
      }
      break;
    case PHASE_HALFTIME:
      idleIntents(match);
      moveEveryone(match);
      if (match.phaseTimer > MATCH.halftimePause) startSecondHalf(match);
      break;
    case PHASE_FULLTIME:
      idleIntents(match);
      moveEveryone(match);
      break;
    default:
      break;
  }

  const events = stepBall(ball, dt);
  if (events & BALL_WOODWORK) match.emit('woodwork', { player: ball.lastTouch });
  if (events & BALL_BOUNCE) match.emit('bounce', { speed: Math.abs(ball.vz) });
  if (events & BALL_NET) match.emit('net', {});
  if (match.phase === PHASE_PLAY) {
    checkBoundaries(match);
    if (match.phase === PHASE_PLAY && match.clock >= halfEnd(match)) endHalf(match);
  }
  const possessor = ball.owner ? ball.owner.team.index : -1;
  tickStats(match.stats, running ? dt : 0, running ? possessor : -1, (ball.x / PITCH.length - 0.5) * 2 * match.teams[0].dir, matchMinute(match));
  updateExcitement(match);
}

function endHalf(match) {
  if (match.half === 1) {
    match.phase = PHASE_HALFTIME;
    match.phaseTimer = 0;
    match.clock = MATCH.halfMinutes * 60;
    match.emit('whistle', { label: 'Half time', long: true });
  } else {
    match.phase = PHASE_FULLTIME;
    match.phaseTimer = 0;
    match.emit('whistle', { label: 'Full time', long: true });
    match.emit('fulltime', {});
  }
  match.ball.owner = null;
  match.ball.vx *= 0.3;
  match.ball.vy *= 0.3;
}

/** Skip the half-time wait (the player pressed on). */
export function startSecondHalf(match) {
  if (match.phase !== PHASE_HALFTIME) return;
  match.half = 2;
  match.clock = MATCH.halfMinutes * 60;
  for (const team of match.teams) team.dir = -team.dir;
  // Half-time rest: everyone gets some legs back.
  for (const player of match.players) player.stamina = Math.min(1, player.stamina + 0.25);
  setupKickoff(match, 1 - match.firstKickoff);
}

/** How loud the crowd is: rises with the ball near a goal, shots in flight, and goals. */
function updateExcitement(match) {
  const ball = match.ball;
  const nearGoal = Math.min(ball.x, PITCH.length - ball.x);
  let target = 0.18 + clamp((30 - nearGoal) / 30, 0, 1) * 0.35;
  if (ball.shot && match.time - ball.shot.time < 1.5) target = 0.85;
  if (match.phase === PHASE_GOAL) target = 1;
  if (match.phase === PHASE_FULLTIME) target = 0.6;
  const rate = target > match.excitement ? 3 : 0.6;
  match.excitement += (target - match.excitement) * Math.min(1, rate * match.dt);
}

/** The side the human steers, if any. */
export function humanTeam(match) {
  return match.teams.find((team) => team.human) ?? null;
}
