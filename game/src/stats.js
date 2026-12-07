// The match record: possession time, shots and shots on target, expected goals, passes tried and
// completed, tackles, fouls, cards, corners and saves per side, the goals with scorer and minute,
// and a minute-by-minute momentum trace (who had the ball where) for the full-time graph.

export function createStats() {
  const pair = () => [0, 0];
  const stats = {
    possession: pair(),
    shots: pair(),
    onTarget: pair(),
    xg: pair(),
    passes: pair(),
    passesDone: pair(),
    tackles: pair(),
    fouls: pair(),
    cards: pair(),
    corners: pair(),
    saves: pair(),
    goals: [],
    momentum: new Array(96).fill(0),
    momentumWeight: new Array(96).fill(0),
    onPass: (team) => { stats.passes[team] += 1; },
    onPassDone: (team) => { stats.passesDone[team] += 1; },
    onShot: (team, xg) => { stats.shots[team] += 1; stats.xg[team] += xg; },
    onTackle: (team) => { stats.tackles[team] += 1; },
    onFoul: (team) => { stats.fouls[team] += 1; },
    onCard: (team) => { stats.cards[team] += 1; },
    onCorner: (team) => { stats.corners[team] += 1; },
    // A save is a shot on target for the other side.
    onSave: (keeperTeam) => { stats.saves[keeperTeam] += 1; stats.onTarget[1 - keeperTeam] += 1; },
    onGoal: (team, minute, scorer, ownGoal) => {
      stats.onTarget[team] += ownGoal ? 0 : 1;
      // Names are snapshotted: a substitute later takes over the player object.
      stats.goals.push({ team, minute, scorer, scorerName: scorer ? scorer.surname : '?', scorerNumber: scorer ? scorer.number : 0, ownGoal });
    },
  };
  return stats;
}

/**
 * Credit dt seconds of possession and add to the momentum trace: +1 while the home side has the
 * ball deep in the away half, -1 the other way round, scaled by how far up the pitch it is.
 */
export function tickStats(stats, dt, possessor, homePush, minute) {
  if (possessor >= 0) stats.possession[possessor] += dt;
  const slot = Math.min(stats.momentum.length - 1, Math.max(0, Math.floor(minute)));
  const sign = possessor === 0 ? 1 : possessor === 1 ? -1 : 0;
  stats.momentum[slot] += sign * (0.35 + Math.max(0, sign * homePush)) * dt;
  stats.momentumWeight[slot] += dt;
}

export function possessionShare(stats, team) {
  const total = stats.possession[0] + stats.possession[1];
  return total > 0 ? Math.round((stats.possession[team] / total) * 100) : 50;
}

export function passAccuracy(stats, team) {
  return stats.passes[team] > 0 ? Math.round((stats.passesDone[team] / stats.passes[team]) * 100) : 0;
}

/** Momentum per minute in -1..1 (home positive). */
export function momentumAt(stats, minute) {
  const w = stats.momentumWeight[minute];
  return w > 0 ? Math.max(-1, Math.min(1, stats.momentum[minute] / w)) : 0;
}

/** A 1..10 match rating for a player from their record. */
export function playerRating(player) {
  const r = player.record;
  const rating = 6 + r.goals * 1.1 + r.shots * 0.12 + r.passesDone * 0.05 + r.tackles * 0.22 + r.saves * 0.45 + r.touches * 0.01 - (r.passes - r.passesDone) * 0.06;
  return Math.max(4, Math.min(10, rating));
}
