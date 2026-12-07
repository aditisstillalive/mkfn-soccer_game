// Formation shapes as data: each slot has a role and a home position in the team's own frame,
// depth from 0 (own goal line) to 1 (opponent goal line) and width from 0 to 1 across the pitch.
// Slot 0 is always the keeper. teamShape.js stretches and slides these with the ball.

const GK = { role: 'GK', depth: 0.02, width: 0.5 };

export const FORMATIONS = {
  '4-4-2': [
    GK,
    { role: 'DF', depth: 0.2, width: 0.12 }, { role: 'DF', depth: 0.17, width: 0.38 }, { role: 'DF', depth: 0.17, width: 0.62 }, { role: 'DF', depth: 0.2, width: 0.88 },
    { role: 'MF', depth: 0.45, width: 0.14 }, { role: 'MF', depth: 0.42, width: 0.4 }, { role: 'MF', depth: 0.42, width: 0.6 }, { role: 'MF', depth: 0.45, width: 0.86 },
    { role: 'FW', depth: 0.7, width: 0.4 }, { role: 'FW', depth: 0.72, width: 0.6 },
  ],
  '4-3-3': [
    GK,
    { role: 'DF', depth: 0.2, width: 0.12 }, { role: 'DF', depth: 0.17, width: 0.38 }, { role: 'DF', depth: 0.17, width: 0.62 }, { role: 'DF', depth: 0.2, width: 0.88 },
    { role: 'MF', depth: 0.38, width: 0.5 }, { role: 'MF', depth: 0.47, width: 0.3 }, { role: 'MF', depth: 0.47, width: 0.7 },
    { role: 'FW', depth: 0.7, width: 0.15 }, { role: 'FW', depth: 0.74, width: 0.5 }, { role: 'FW', depth: 0.7, width: 0.85 },
  ],
  '3-5-2': [
    GK,
    { role: 'DF', depth: 0.17, width: 0.28 }, { role: 'DF', depth: 0.16, width: 0.5 }, { role: 'DF', depth: 0.17, width: 0.72 },
    { role: 'MF', depth: 0.44, width: 0.08 }, { role: 'MF', depth: 0.38, width: 0.36 }, { role: 'MF', depth: 0.4, width: 0.5 }, { role: 'MF', depth: 0.38, width: 0.64 }, { role: 'MF', depth: 0.44, width: 0.92 },
    { role: 'FW', depth: 0.71, width: 0.4 }, { role: 'FW', depth: 0.71, width: 0.6 },
  ],
  '4-2-3-1': [
    GK,
    { role: 'DF', depth: 0.2, width: 0.12 }, { role: 'DF', depth: 0.17, width: 0.38 }, { role: 'DF', depth: 0.17, width: 0.62 }, { role: 'DF', depth: 0.2, width: 0.88 },
    { role: 'MF', depth: 0.35, width: 0.4 }, { role: 'MF', depth: 0.35, width: 0.6 },
    { role: 'MF', depth: 0.55, width: 0.16 }, { role: 'MF', depth: 0.56, width: 0.5 }, { role: 'MF', depth: 0.55, width: 0.84 },
    { role: 'FW', depth: 0.75, width: 0.5 },
  ],
};

export const FORMATION_NAMES = Object.keys(FORMATIONS);
