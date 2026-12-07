// Screenshot scenes behind ?shot=cover|shot|goal|fulltime (&seed=N): each plays a real AI-vs-AI
// match forward from kick-off with the game's own rules and stops on a moment worth showing (a
// pass in the air mid-match, a rising shot, the goal celebration, the full-time report). Nothing
// is posed: the same seed always stops on the same frame.
import { PITCH } from './config.js';
import { createMatch, stepMatch, PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY } from './match.js';
import { reportEvents } from './commentary.js';
import { crowdCheer } from './crowd.js';
import { pickReceiver } from './humanControl.js';

const LIMIT_STEPS = 60 * 900;

/** Run `match` until `done(events)` says stop; feeds the ticker and crowd as play would. */
function runUntil(match, scene, done) {
  for (let i = 0; i < LIMIT_STEPS; i += 1) {
    stepMatch(match);
    const events = match.events.splice(0);
    reportEvents(scene.ticker, events, match.clock / 60);
    for (const event of events) if (event.type === 'goal') crowdCheer(scene.crowd, event.team);
    scene.time += match.dt;
    scene.crowd.cheerTime += match.dt;
    if (done(events)) return true;
    if (match.phase === PHASE_FULLTIME && i > 10) return false;
  }
  return false;
}

/** The home player nearest the ball: who the HUD card shows. */
function homeFocus(match) {
  const team = match.teams[0];
  if (match.ball.owner && match.ball.owner.team === team) return match.ball.owner;
  let best = team.players[1];
  for (const player of team.players) {
    if (player.keeper) continue;
    if (Math.hypot(player.x - match.ball.x, player.y - match.ball.y) < Math.hypot(best.x - match.ball.x, best.y - match.ball.y)) best = player;
  }
  return best;
}

/**
 * Stage scene `name` and return what main.js needs to paint it: the match, a camera framing
 * ({x, y, zoom} on the pitch, or null to follow the ball) and the overlay to draw.
 */
export function stageShot(name, seed, scene) {
  const match = createMatch({ home: scene.home, away: scene.away, seed, humanHome: false, halfSeconds: 150 });
  scene.match = match;
  let frame = null;
  let overlay = null;
  if (name === 'shot') {
    let shotAt = -1;
    runUntil(match, scene, (events) => {
      if (shotAt < 0 && events.some((e) => e.type === 'shot' && e.power > 0.55) && match.clock > 20 * 60) shotAt = match.time;
      if (shotAt < 0) return false;
      const ball = match.ball;
      const toGoal = Math.min(Math.abs(ball.x), Math.abs(PITCH.length - ball.x));
      if (match.phase !== PHASE_PLAY || ball.owner) {
        shotAt = -1;
        return false;
      }
      return ball.z > 1.4 && toGoal < 14;
    });
    const ball = match.ball;
    const goalX = ball.vx > 0 ? PITCH.length : 0;
    frame = { x: (ball.x + goalX) / 2, y: ball.y * 0.6 + PITCH.width * 0.2, zoom: 2.8 };
  } else if (name === 'goal') {
    let goalAt = -1;
    runUntil(match, scene, (events) => {
      if (goalAt < 0 && events.some((e) => e.type === 'goal') && match.clock > 15 * 60) goalAt = match.time;
      return goalAt >= 0 && match.time - goalAt > 0.9;
    });
    const side = match.lastGoal ? match.lastGoal.side : 1;
    frame = { x: side > 0 ? PITCH.length - 9 : 9, y: PITCH.width * 0.52, zoom: 1.7 };
  } else if (name === 'fulltime') {
    runUntil(match, scene, () => match.phase === PHASE_FULLTIME && match.phaseTimer > 1.5);
    frame = { x: PITCH.length / 2, y: PITCH.width / 2, zoom: 1 };
    overlay = 'fulltime';
  } else {
    // Cover: past the hour, a long pass in the air, the score already moving.
    runUntil(match, scene, () => {
      const ball = match.ball;
      const central = ball.x > 22 && ball.x < PITCH.length - 22 && ball.y > 14;
      return match.clock > 62 * 60 && match.phase === PHASE_PLAY && !ball.owner && ball.z > 1.6 && ball.passTarget && central && match.score[0] + match.score[1] > 0;
    });
    frame = { x: PITCH.length / 2, y: PITCH.width * 0.42, zoom: 1.1 };
  }
  scene.controlled = homeFocus(match);
  scene.preview = match.ball.owner ? pickReceiver(match, match.ball.owner, Math.cos(match.ball.owner.facing), Math.sin(match.ball.owner.facing)) : null;
  return { match, frame, overlay, goalShot: name === 'goal' && match.phase === PHASE_GOAL };
}
