// The match loop: two teams of eleven, the ball and the clock. One fixed step runs the phase
// machine (kickoff, play, restart, goal, half time, full time), asks the AI for every player's
// intent (a human-steered player's comes from humanControl.js), carries out actions, moves
// bodies and ball and hands the ball to whoever controls it; rules.js calls the laws.
// Everything that happens is emitted as an event.
import { BALL, DIFFICULTY, MATCH, PITCH, PLAYER, STEP, TACTICS, clamp } from './config.js';
import { buildSquad, clubById } from './clubs.js';
import { FORMATIONS } from './formations.js';
import { createRandom } from './random.js';
import { createBall, gainBall, stepBall, BALL_BOUNCE, BALL_NET, BALL_WOODWORK } from './ballPhysics.js';
import { createPlayer, separatePlayers, stepPlayer, steerTo } from './players.js';
import { assignDuties, offBallIntent, updateAnchors } from './teamShape.js';
import { carrierIntent, performCarrierAction } from './carrierAI.js';
import { keeperIntent, keeperSave } from './keeper.js';
import { passTo, passToPoint, resolveSlide, shoot, slideTackle, standingTackle } from './actions.js';
import { createStats, tickStats } from './stats.js';
import { createBench } from './substitutions.js';
import {
  PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_PLAY, PHASE_RESTART,
  awardFoul, checkBoundaries, holdDistance, restartAction, setupKickoff,
} from './rules.js';

export { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_KICKOFF, PHASE_PLAY, PHASE_RESTART };

function createTeam(index, clubId, formation, tactic, human) {
  const club = clubById(clubId);
  const team = { index, club, formation: formation ?? club.formation, tactic, human, dir: index === 0 ? 1 : -1, players: [], controlled: null, subsUsed: 0, subRequested: false };
  const squad = buildSquad(club);
  team.bench = createBench(squad);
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
    player.receivedFrom = match.lastPasser;
  } else if (ball.passFrom && ball.passFrom !== team) match.emit('interception', { player });
  ball.passFrom = null;
  ball.shot = null;
  player.record.touches += 1;
  if (match.possessionTeam !== team) match.emit('turnover', { team });
  match.possessionTeam = team;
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
