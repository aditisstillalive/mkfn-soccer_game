// The bench: five substitutes per side, three changes allowed, made only at a dead ball. The
// computer manager brings on fresh legs for its most tired players from the hour mark; the
// human asks with B and the change is made at the next stoppage. A sub takes over the slot,
// so the shape holds, and arrives with full stamina.
import { BENCH_ROLES } from './clubs.js';

export const MAX_SUBS = 3;

/** Bench entries from the squad's last five players. */
export function createBench(squad) {
  return squad.slice(11).map((info, i) => ({ info, role: BENCH_ROLES[i], used: false }));
}

/** Swap `off` for bench entry `entry` in place; returns the event for the ticker. */
function substitute(match, team, off, entry) {
  const info = entry.info;
  const offName = off.surname;
  off.name = info.name;
  off.surname = info.surname;
  off.number = info.number;
  off.pace = info.pace;
  off.passing = info.passing;
  off.shooting = info.shooting;
  off.tackling = info.tackling;
  off.engine = info.engine;
  off.stamina = 1;
  off.distance = 0;
  off.cards = 0;
  off.record = { passes: 0, passesDone: 0, shots: 0, goals: 0, tackles: 0, saves: 0, touches: 0 };
  entry.used = true;
  team.subsUsed += 1;
  match.emit('sub', { club: team.club, on: off, offName });
}

/** The bench entry best suited to replace `player`: same role first, else anyone left. */
function benchFor(team, player) {
  const left = team.bench.filter((entry) => !entry.used);
  return left.find((entry) => entry.role === player.role) ?? left[0] ?? null;
}

/** The most tired outfield player, if tired enough to need a change. */
export function mostTired(team, threshold = 1) {
  let worst = null;
  for (const player of team.players) {
    if (player.keeper) continue;
    if (player.stamina < threshold && (!worst || player.stamina < worst.stamina)) worst = player;
  }
  return worst;
}

/** At a stoppage: make the human's queued change, or let the computer manager decide. */
export function substitutionsAtStoppage(match) {
  for (const team of match.teams) {
    if (team.subsUsed >= MAX_SUBS) continue;
    if (team.human) {
      if (!team.subRequested) continue;
      team.subRequested = false;
      const off = mostTired(team);
      const entry = off && benchFor(team, off);
      if (entry) substitute(match, team, off, entry);
      continue;
    }
    if (match.clock < 55 * 60) continue;
    const off = mostTired(team, 0.38);
    const entry = off && benchFor(team, off);
    if (entry && match.rng.chance(0.5)) substitute(match, team, off, entry);
  }
}
