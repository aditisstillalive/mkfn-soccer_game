// The human's side: who you control (the ball carrier, the receiver of your pass, or the team-mate
// best placed to defend, with Q or a click to switch), and what your keys and mouse make them do.
// On the ball, J passes, L threads a through ball, U lofts one and K shoots (hold for power;
// aim with the move keys or the mouse); off it, K tackles, L slides and J switches.
import { PITCH, clamp } from './config.js';
import { screenToPitch } from './camera.js';
import { PHASE_KICKOFF, PHASE_PLAY, PHASE_RESTART, humanTeam } from './match.js';
import { bestPass, laneClearance } from './carrierAI.js';
import { interceptPoint } from './teamShape.js';
import { steerTo } from './players.js';

export function createHumanControl() {
  return { preview: null, aimY: null, lastAuto: 0 };
}

function nearestTo(team, x, y, except = null) {
  let best = null;
  let bestD = Infinity;
  for (const player of team.players) {
    if (player.keeper || player === except) continue;
    const d = Math.hypot(player.x - x, player.y - y);
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return best;
}

/**
 * The team-mate a pass in direction (dx, dy) is meant for: the best lined-up, not too far, in a
 * cone that widens if nobody is in the narrow one. With no direction held it is the pass the
 * AI would pick (bestPass), so a tap of J always finds a sensible ball.
 */
export function pickReceiver(match, carrier, dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    const pass = bestPass(match, carrier);
    if (pass) return pass.receiver;
  }
  const ux = len > 0 ? dx / len : Math.cos(carrier.facing);
  const uy = len > 0 ? dy / len : Math.sin(carrier.facing);
  for (const cone of [0.55, 0.1]) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of carrier.team.players) {
      if (mate === carrier) continue;
      const mx = mate.x - carrier.x;
      const my = mate.y - carrier.y;
      const d = Math.hypot(mx, my);
      if (d < 3 || d > 55) continue;
      const align = (mx * ux + my * uy) / d;
      if (align < cone) continue;
      const lane = laneClearance(match, carrier, mate, carrier.team);
      const score = align * 2.2 - d / 30 - (mate.keeper ? 1.5 : 0) + Math.min(0.6, lane) * 0.8;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (best) return best;
  }
  return null;
}

function chooseControlled(control, match, team, actions) {
  const ball = match.ball;
  if (ball.owner && ball.owner.team === team) {
    team.controlled = ball.owner;
    return;
  }
  if ((match.phase === PHASE_RESTART || match.phase === PHASE_KICKOFF) && match.restart && match.restart.team === team) {
    team.controlled = match.restart.taker;
    return;
  }
  if (ball.passTarget && ball.passTarget.team === team) {
    team.controlled = ball.passTarget;
    return;
  }
  const current = team.controlled;
  const wantSwitch = actions.some((a) => a.type === 'switch' || (a.type === 'pass' && !(ball.owner && ball.owner.team === team)));
  const nearest = nearestTo(team, ball.x, ball.y, wantSwitch ? current : null);
  if (!current || current.keeper || wantSwitch) {
    team.controlled = nearest;
    return;
  }
  // Auto-switch when the ball is lost or our man is badly out of the play.
  const dCur = Math.hypot(current.x - ball.x, current.y - ball.y);
  const dNear = Math.hypot(nearest.x - ball.x, nearest.y - ball.y);
  if (dCur > dNear + 8 && match.time - control.lastAuto > 0.8) {
    team.controlled = nearest;
    control.lastAuto = match.time;
  }
}

/**
 * Apply this frame's input to the human side. `actions` is input.take(); `fit` and `camera` map
 * the mouse. Returns nothing: it writes team.controlled and that player's intent.
 */
export function applyHumanInput(control, match, input, actions, camera, fit) {
  const team = humanTeam(match);
  if (!team) return;
  if (match.phase !== PHASE_PLAY && match.phase !== PHASE_RESTART && match.phase !== PHASE_KICKOFF) return;
  const ball = match.ball;
  // A left click while defending switches to the man nearest the cursor.
  for (const action of actions) {
    if (action.type === 'click' && action.button === 0 && !(ball.owner && ball.owner.team === team)) {
      const at = screenToPitch(camera, fit, action.x, action.y);
      team.controlled = nearestTo(team, at.x, at.y);
    }
  }
  chooseControlled(control, match, team, actions);
  const player = team.controlled;
  if (!player) return;
  const move = input.move();
  const intent = player.intent;
  intent.mx = move.x;
  intent.my = move.y;
  intent.sprint = input.sprint();
  // Receiving assist: with no keys held, our man comes to meet a pass meant for him.
  if (move.x === 0 && move.y === 0 && ball.passTarget === player && !ball.owner) {
    const at = interceptPoint(player, ball);
    steerTo(player, at.x, at.y, true, 0.8);
  }
  const onBall = ball.owner === player || (!ball.owner && Math.hypot(ball.x - player.x, ball.y - player.y) < 1.4 && ball.z < 1.1);

  // Pass preview: who a pass now would go to.
  control.preview = ball.owner === player ? pickReceiver(match, player, move.x, move.y) : null;
  const mouseFresh = input.mouse.inside && performance.now() / 1000 - input.mouse.moved < 4;
  const mouseAt = mouseFresh ? screenToPitch(camera, fit, input.mouse.x, input.mouse.y) : null;
  control.mouseAt = mouseAt;

  for (const action of actions) {
    switch (action.type) {
      case 'pass':
      case 'lob':
      case 'through': {
        if (!onBall) break;
        const receiver = pickReceiver(match, player, move.x, move.y) ?? control.preview;
        if (!receiver) {
          const dir = Math.hypot(move.x, move.y) > 0 ? move : { x: Math.cos(player.facing), y: Math.sin(player.facing) };
          const reach = 10 + action.power * 30;
          intent.action = { type: 'passPoint', tx: clamp(player.x + dir.x * reach, 1, PITCH.length - 1), ty: clamp(player.y + dir.y * reach, 1, PITCH.width - 1), lofted: action.type === 'lob' || action.power > 0.75 };
        } else {
          intent.action = { type: 'humanPass', receiver, through: action.type === 'through', lofted: action.type === 'lob' || (action.type === 'through' && action.power > 0.75) };
        }
        break;
      }
      case 'shoot': {
        if (onBall) {
          const centre = PITCH.width / 2;
          const aimY = mouseAt ? clamp(mouseAt.y, centre - 4.5, centre + 4.5) : centre + move.y * (PITCH.goalWidth / 2 - 0.5);
          const curl = mouseAt ? 0 : -move.y * team.dir * 0.4;
          intent.action = { type: 'humanShoot', aimY, power: Math.max(0.12, action.power), curl };
        } else intent.action = { type: 'tackle', slide: false };
        break;
      }
      case 'click': {
        const at = screenToPitch(camera, fit, action.x, action.y);
        if (action.button === 0 && onBall) {
          const target = nearestTo(team, at.x, at.y, player);
          if (target && Math.hypot(target.x - at.x, target.y - at.y) < 8) intent.action = { type: 'humanPass', receiver: target, through: false, lofted: action.power > 0.6 };
          else intent.action = { type: 'passPoint', tx: clamp(at.x, 1, PITCH.length - 1), ty: clamp(at.y, 1, PITCH.width - 1), lofted: action.power > 0.6 };
        } else if (action.button === 2) {
          if (onBall) {
            const centre = PITCH.width / 2;
            intent.action = { type: 'humanShoot', aimY: clamp(at.y, centre - 4.5, centre + 4.5), power: Math.max(0.15, action.power), curl: 0 };
          } else intent.action = { type: 'tackle', slide: true };
        }
        break;
      }
      default:
        break;
    }
    if (action.type === 'through' && !onBall) intent.action = { type: 'tackle', slide: true };
  }
}
