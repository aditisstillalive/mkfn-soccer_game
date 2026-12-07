// The eight invented clubs of the Ferrowick Cup: names, kits, crest shapes, ratings and squads.
// Every club, town and player name here is made up; squads are generated from syllable pools
// with a seed per club, so the same club always fields the same players.
import { createRandom } from './random.js';

export const LEAGUE_NAME = 'FERROWICK CUP';

/**
 * pattern: plain | stripes | hoops | sash | halves | band. crest: shield | roundel | diamond | pennant.
 * rating 0..1 scales every generated player's attributes.
 */
export const CLUBS = [
  { id: 'kes', name: 'Vellmoor Kestrels', short: 'KES', town: 'Vellmoor', shirt: '#f2a23a', trim: '#1b1b22', shorts: '#1b1b22', socks: '#f2a23a', pattern: 'band', crest: 'shield', rating: 0.86, formation: '4-3-3', seed: 11 },
  { id: 'tid', name: 'Saltreach Tide', short: 'TID', town: 'Saltreach', shirt: '#1fa7a0', trim: '#f4f1e8', shorts: '#f4f1e8', socks: '#1fa7a0', pattern: 'hoops', crest: 'roundel', rating: 0.84, formation: '4-4-2', seed: 23 },
  { id: 'frg', name: 'Cinderholm Forge', short: 'FRG', town: 'Cinderholm', shirt: '#c8283c', trim: '#2a2a30', shorts: '#2a2a30', socks: '#c8283c', pattern: 'stripes', crest: 'diamond', rating: 0.83, formation: '4-2-3-1', seed: 37 },
  { id: 'lan', name: 'Lunwick Lanterns', short: 'LAN', town: 'Lunwick', shirt: '#f3dc3c', trim: '#1e2a5a', shorts: '#1e2a5a', socks: '#f3dc3c', pattern: 'sash', crest: 'pennant', rating: 0.8, formation: '3-5-2', seed: 41 },
  { id: 'stg', name: 'Brackenford Stags', short: 'STG', town: 'Brackenford', shirt: '#2e7d4f', trim: '#efe6cf', shorts: '#efe6cf', socks: '#2e7d4f', pattern: 'halves', crest: 'shield', rating: 0.81, formation: '4-4-2', seed: 53 },
  { id: 'gul', name: 'Orrinmouth Gulls', short: 'GUL', town: 'Orrinmouth', shirt: '#8cc8f0', trim: '#ffffff', shorts: '#ffffff', socks: '#8cc8f0', pattern: 'plain', crest: 'roundel', rating: 0.78, formation: '4-3-3', seed: 67 },
  { id: 'qry', name: 'Dunhallow Quarrymen', short: 'QRY', town: 'Dunhallow', shirt: '#7d5ba6', trim: '#f0c04a', shorts: '#2b2140', socks: '#7d5ba6', pattern: 'stripes', crest: 'diamond', rating: 0.82, formation: '3-5-2', seed: 79 },
  { id: 'rvn', name: 'Ashcombe Ravens', short: 'RVN', town: 'Ashcombe', shirt: '#2b2d36', trim: '#e84a5f', shorts: '#2b2d36', socks: '#e84a5f', pattern: 'band', crest: 'pennant', rating: 0.79, formation: '4-2-3-1', seed: 97 },
];

const FIRST = ['Aled', 'Bram', 'Cass', 'Dario', 'Eiko', 'Fenn', 'Goran', 'Hale', 'Ivo', 'Jory', 'Kael', 'Lio', 'Mads', 'Nico', 'Olan', 'Pim', 'Quin', 'Rafe', 'Sol', 'Tavi', 'Ulf', 'Vero', 'Wim', 'Yan', 'Zeb', 'Arno', 'Bastin', 'Cyrus', 'Dov', 'Emre'];
const HEAD = ['Ash', 'Brin', 'Cal', 'Dun', 'El', 'Fal', 'Gar', 'Hol', 'Ister', 'Kel', 'Lun', 'Mor', 'Nor', 'Orr', 'Pell', 'Quar', 'Rav', 'Sel', 'Thorn', 'Ulver', 'Var', 'Wyn', 'Yar', 'Zan'];
const TAIL = ['by', 'cott', 'dane', 'fell', 'gard', 'hurst', 'ick', 'lowe', 'mere', 'nash', 'ock', 'rigg', 'sell', 'ton', 'vik', 'wade', 'ard', 'ström', 'ez', 'ini', 'oux', 'enko'];

/** Squad numbers: the starting eleven by slot (keeper first), then the five on the bench. */
const NUMBERS = [1, 2, 5, 4, 3, 6, 8, 10, 7, 11, 9, 14, 15, 16, 18, 19];
/** The bench's preferred roles, in the order they are listed. */
export const BENCH_ROLES = ['DF', 'MF', 'MF', 'FW', 'DF'];

export function clubById(id) {
  return CLUBS.find((club) => club.id === id) ?? CLUBS[0];
}

/** Sixteen named players (eleven starters, five subs) with attributes in 0..1. */
export function buildSquad(club) {
  const rng = createRandom(club.seed * 7919);
  const used = new Set();
  const squad = [];
  for (let index = 0; index < NUMBERS.length; index += 1) {
    let name;
    do {
      name = `${rng.pick(FIRST)} ${rng.pick(HEAD)}${rng.pick(TAIL)}`;
    } while (used.has(name));
    used.add(name);
    const base = club.rating;
    const attr = () => Math.min(0.99, Math.max(0.45, base + rng.gauss() * 0.08));
    squad.push({
      name,
      surname: name.split(' ')[1],
      number: NUMBERS[index],
      pace: attr(),
      passing: attr(),
      shooting: attr(),
      tackling: attr(),
      keeping: index === 0 ? Math.min(0.99, base + 0.08) : 0.3,
      engine: attr(),
    });
  }
  return squad;
}

/** Overall rating on a 40..99 scale, shown on the team select cards. */
export function clubOverall(club) {
  return Math.round(40 + club.rating * 58);
}
