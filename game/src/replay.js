// Instant replay. A recorder keeps the last six seconds of play (ball and every player, 30 times
// a second); after a goal the build-up is shown again at half speed under a close camera with a
// REPLAY badge. Playback builds a stand-in match view from the snapshots; the real match waits.

const RATE = 30;
const KEEP_SECONDS = 6;
const PLAYER_FIELDS = ['x', 'y', 'vx', 'vy', 'facing', 'runPhase', 'slide', 'slideDirX', 'dive', 'diveY', 'celebrate', 'stamina'];

export function createRecorder() {
  return { frames: [], clock: 0 };
}

/** Called every match step: keep a snapshot every 1/30 s. */
export function recordStep(recorder, match) {
  recorder.clock += match.dt;
  if (recorder.clock < 1 / RATE) return;
  recorder.clock = 0;
  const ball = match.ball;
  recorder.frames.push({
    ball: { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy, vz: ball.vz },
    players: match.players.map((p) => PLAYER_FIELDS.map((key) => p[key])),
    clock: match.clock,
  });
  if (recorder.frames.length > RATE * KEEP_SECONDS) recorder.frames.shift();
}

/** Start a replay of what the recorder holds (the goal and the move before it). */
export function startReplay(recorder) {
  if (recorder.frames.length < RATE) return null;
  return { frames: recorder.frames.slice(), t: 0, speed: 0.5 };
}

/** Advance playback; returns false once it has run out. */
export function stepReplay(replay, dt) {
  replay.t += dt * replay.speed;
  return replay.t * RATE < replay.frames.length - 1;
}

/** A match-shaped view of the replay's current frame for the renderer. */
export function replayView(replay, match) {
  const index = Math.min(replay.frames.length - 1, Math.floor(replay.t * RATE));
  const frame = replay.frames[index];
  const trail = [];
  for (let i = Math.max(0, index - 10); i <= index; i += 1) {
    const b = replay.frames[i].ball;
    trail.push(b.x, b.y, b.z);
  }
  const players = match.players.map((player, i) => {
    const ghost = { ...player };
    PLAYER_FIELDS.forEach((key, k) => {
      ghost[key] = frame.players[i][k];
    });
    return ghost;
  });
  const ball = { ...match.ball, ...frame.ball, trail, owner: null, shot: null, passTarget: null, inNet: 0 };
  return { ...match, players, ball, clock: frame.clock, phase: 'play' };
}

/** The badge in the corner while a replay runs. */
export function drawReplayBadge(ctx, time) {
  ctx.fillStyle = 'rgba(8,12,26,0.85)';
  ctx.fillRect(1090, 96, 168, 36);
  ctx.fillStyle = Math.floor(time * 2) % 2 === 0 ? '#ff4a4a' : '#7a1f1f';
  ctx.beginPath();
  ctx.arc(1110, 114, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('REPLAY  ½×', 1126, 115);
}
