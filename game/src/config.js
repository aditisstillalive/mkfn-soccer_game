// Tuning constants for the whole match: pitch geometry in metres (x runs goal line to goal line,
// y runs from the near touchline at 0 to the far touchline at 68, z is height), ball physics,
// player movement and stamina, and the match clock. Every other module reads these, none writes.

export const STEP = 1 / 60;

export const PITCH = {
  length: 105,
  width: 68,
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2.2,
  penaltyDepth: 16.5,
  penaltyWidth: 40.32,
  goalAreaDepth: 5.5,
  goalAreaWidth: 18.32,
  penaltySpot: 11,
  circleRadius: 9.15,
  cornerRadius: 1,
};

export const BALL = {
  radius: 0.22,
  gravity: 9.81,
  airDrag: 0.09,
  rollDecel: 2.6,
  rollDrag: 0.35,
  bounce: 0.52,
  spinDecay: 0.9,
  spinForce: 3.2,
  controlHeight: 1.1,
};

export const PLAYER = {
  radius: 0.45,
  jogSpeed: 5.6,
  sprintSpeed: 8.2,
  accel: 18,
  turnRate: 10,
  controlRange: 0.95,
  dribbleOffset: 0.62,
  tackleRange: 1.7,
  slideRange: 3.0,
  slideTime: 0.55,
  tackleCooldown: 0.9,
  kickCooldown: 0.35,
};

export const STAMINA = {
  sprintDrain: 0.022,
  runDrain: 0.002,
  pressDrain: 0.008,
  recover: 0.009,
  slowFloor: 0.7,
};

export const KICK = {
  passMinSpeed: 9,
  passMaxSpeed: 26,
  arriveSpeed: 7.5,
  shotMinSpeed: 17,
  shotMaxSpeed: 33,
  chargeSeconds: 0.9,
};

export const MATCH = {
  halfSeconds: 150,
  halfMinutes: 45,
  goalPause: 3.6,
  restartPause: 0.9,
  kickoffPause: 1.4,
  halftimePause: 6,
};

export const TACTICS = [
  { id: 'low', label: 'LOW BLOCK', lineShift: -10, pressers: 1, pressRange: 14, drain: 0.6 },
  { id: 'balanced', label: 'BALANCED', lineShift: 0, pressers: 1, pressRange: 22, drain: 1 },
  { id: 'high', label: 'HIGH PRESS', lineShift: 9, pressers: 2, pressRange: 34, drain: 1.6 },
];

export const DIFFICULTY = [
  { id: 'amateur', label: 'AMATEUR', aiSkill: 0.72, reaction: 0.45 },
  { id: 'pro', label: 'PRO', aiSkill: 0.88, reaction: 0.3 },
  { id: 'legend', label: 'LEGEND', aiSkill: 1.0, reaction: 0.18 },
];

export const MATCH_LENGTHS = [
  { id: 'short', label: '4 MIN', halfSeconds: 120 },
  { id: 'standard', label: '6 MIN', halfSeconds: 180 },
  { id: 'long', label: '10 MIN', halfSeconds: 300 },
];

/** Penalty areas, goal mouths and similar shapes the AI and renderer both need. */
export function goalCentre(side) {
  return { x: side < 0 ? 0 : PITCH.length, y: PITCH.width / 2 };
}

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
