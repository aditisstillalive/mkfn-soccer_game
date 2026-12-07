// The ground under floodlights: mown grass in stripes, every marking of a full-size pitch
// (touchlines, goal lines, halfway line, centre circle and spot, both penalty areas, goal areas,
// penalty spots and arcs, corner arcs and flags), LED advertising boards with invented sponsors,
// and two goals in 3D: posts, crossbar and a mesh net that bulges when a ball hits it.
import { PITCH } from './config.js';
import { project } from './camera.js';

const L = PITCH.length;
const W = PITCH.width;
const SPONSORS = ['VOLTMERE', 'OTTERLY OATS', 'BRISKWAVE', 'KINDLE & CO', 'NORTHLAMP', 'FIZZWICK', 'HARBOUR BANK', 'PEBBLEPHONE', 'GRIDDLE', 'SUNMAST'];
const SPONSOR_COLOURS = ['#ff5a36', '#ffd23f', '#3ad0ff', '#a6ff4d', '#ff4fa3', '#ffffff'];

/** Fill a polygon of pitch points [x, y, z]. */
export function fillPoly(ctx, points, style) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 1) {
    const p = project(points[i][0], points[i][1], points[i][2] ?? 0);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
}

function strokePath(ctx, points, closed = false) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 1) {
    const p = project(points[i][0], points[i][1], points[i][2] ?? 0);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
}

function arcPoints(cx, cy, r, from, to, steps = 40) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = from + ((to - from) * i) / steps;
    points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return points;
}

function rect(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** The grass: a dark run-off apron, then the field mown in stripes and a faint cross-cut. */
export function drawGrass(ctx) {
  fillPoly(ctx, rect(-9, -6, L + 9, W + 5), '#1f5528');
  const bands = 18;
  const band = L / bands;
  for (let i = 0; i < bands; i += 1) {
    fillPoly(ctx, rect(i * band, 0, (i + 1) * band, W), i % 2 === 0 ? '#2f8a3c' : '#287a34');
  }
  // Cross-cut: a lighter sheen every other band across the pitch.
  const cross = W / 8;
  for (let j = 0; j < 8; j += 2) fillPoly(ctx, rect(0, j * cross, L, (j + 1) * cross), 'rgba(255,255,255,0.035)');
  // Floodlight pools.
  for (const [lx, ly] of [[18, 52], [L - 18, 52], [18, 14], [L - 18, 14]]) {
    const p = project(lx, ly);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 260);
    g.addColorStop(0, 'rgba(255,255,230,0.10)');
    g.addColorStop(1, 'rgba(255,255,230,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - 260, p.y - 260, 520, 520);
  }
}

/** Every white line of the pitch. */
export function drawMarkings(ctx) {
  ctx.strokeStyle = 'rgba(245,250,240,0.92)';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  strokePath(ctx, rect(0, 0, L, W), true);
  strokePath(ctx, [[L / 2, 0], [L / 2, W]]);
  strokePath(ctx, arcPoints(L / 2, W / 2, PITCH.circleRadius, 0, Math.PI * 2, 64), true);
  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : L;
    const s = side === 0 ? 1 : -1;
    const pa = PITCH.penaltyWidth / 2;
    const ga = PITCH.goalAreaWidth / 2;
    strokePath(ctx, [[gx, W / 2 - pa], [gx + s * PITCH.penaltyDepth, W / 2 - pa], [gx + s * PITCH.penaltyDepth, W / 2 + pa], [gx, W / 2 + pa]]);
    strokePath(ctx, [[gx, W / 2 - ga], [gx + s * PITCH.goalAreaDepth, W / 2 - ga], [gx + s * PITCH.goalAreaDepth, W / 2 + ga], [gx, W / 2 + ga]]);
    // The penalty arc: the part of a 9.15 m circle round the spot outside the area.
    const spotX = gx + s * PITCH.penaltySpot;
    const reach = Math.acos((PITCH.penaltyDepth - PITCH.penaltySpot) / PITCH.circleRadius);
    strokePath(ctx, side === 0 ? arcPoints(spotX, W / 2, PITCH.circleRadius, -reach, reach, 24) : arcPoints(spotX, W / 2, PITCH.circleRadius, Math.PI - reach, Math.PI + reach, 24));
    spot(ctx, spotX, W / 2);
    for (const cy of [0, W]) {
      const a0 = side === 0 ? (cy === 0 ? 0 : -Math.PI / 2) : cy === 0 ? Math.PI / 2 : Math.PI;
      strokePath(ctx, arcPoints(gx, cy, PITCH.cornerRadius, a0, a0 + Math.PI / 2, 8));
    }
  }
  spot(ctx, L / 2, W / 2);
}

function spot(ctx, x, y) {
  const p = project(x, y);
  ctx.fillStyle = 'rgba(245,250,240,0.95)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, p.s * 0.25, p.s * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Corner flags: a pole and a pennant that flutters. */
export function drawCornerFlags(ctx, time, colours) {
  for (const [x, y] of [[0, 0], [L, 0], [0, W], [L, W]]) {
    const base = project(x, y, 0);
    const top = project(x, y, 1.6);
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const flap = Math.sin(time * 6 + x + y) * 2;
    ctx.fillStyle = x === 0 ? colours[0] : colours[1];
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + top.s * 0.6, top.y + 2 + flap);
    ctx.lineTo(top.x, top.y + top.s * 0.4);
    ctx.fill();
  }
}

function board(ctx, a, b, h, text, colour, glow) {
  const p0 = project(a[0], a[1], 0);
  const p1 = project(b[0], b[1], 0);
  const p2 = project(b[0], b[1], h);
  const p3 = project(a[0], a[1], h);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.closePath();
  ctx.fillStyle = '#0d1020';
  ctx.fill();
  const midX = (p0.x + p1.x + p2.x + p3.x) / 4;
  const midY = (p0.y + p1.y + p2.y + p3.y) / 4;
  const height = Math.abs(p3.y - p0.y);
  const width = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  if (height < 3 || width < 12) return;
  ctx.fillStyle = colour;
  ctx.globalAlpha = 0.85 + glow * 0.15;
  ctx.font = `800 ${Math.max(5, height * 0.62).toFixed(1)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, midX, midY, width * 0.92);
  ctx.globalAlpha = 1;
}

/**
 * LED boards round the pitch; `side` picks which run: 'far', 'ends' or 'near'. They cycle
 * sponsors over time and flash the scorer's colours after a goal (flash 0..1).
 */
export function drawBoards(ctx, side, time, flash, flashColour) {
  const segment = 12;
  const roll = Math.floor(time / 6);
  const h = 0.9;
  const draw = (a, b, i) => {
    const goal = flash > 0 && Math.floor(time * 6) % 2 === 0;
    const text = goal ? 'GOAL' : SPONSORS[(i + roll) % SPONSORS.length];
    const colour = goal ? flashColour : SPONSOR_COLOURS[(i + roll) % SPONSOR_COLOURS.length];
    board(ctx, a, b, h, text, colour, flash);
  };
  if (side === 'far') {
    for (let i = 0; i * segment < L + 8; i += 1) draw([-4 + i * segment, W + 3.5], [-4 + (i + 1) * segment, W + 3.5], i);
  } else if (side === 'ends') {
    for (const x of [-4.5, L + 4.5]) for (let i = 0; i < 6; i += 1) draw([x, -3 + i * 12.4], [x, -3 + (i + 1) * 12.4], i + (x > 0 ? 3 : 0));
  } else {
    for (let i = 0; i * segment < L + 8; i += 1) draw([-4 + i * segment, -4.5], [-4 + (i + 1) * segment, -4.5], i + 5);
  }
}

/**
 * One goal (side -1 left, 1 right): the net's back, sides and roof as a mesh. `bulge` (0..1) and
 * `at` ({y, z}) push the back netting out where the ball struck it.
 */
export function drawGoalNet(ctx, side, bulge, at) {
  const gx = side < 0 ? 0 : L;
  const back = gx + side * PITCH.goalDepth;
  const y0 = W / 2 - PITCH.goalWidth / 2;
  const y1 = W / 2 + PITCH.goalWidth / 2;
  const h = PITCH.goalHeight;
  const push = (y, z) => {
    if (!bulge || !at) return 0;
    const d2 = (y - at.y) ** 2 + (z - at.z) ** 2;
    return side * bulge * 0.9 * Math.exp(-d2 / 2.2);
  };
  // Shadowed interior.
  fillPoly(ctx, [[gx, y0, 0], [back, y0, 0], [back, y1, 0], [gx, y1, 0]], 'rgba(0,0,0,0.22)');
  fillPoly(ctx, [[back, y0, 0], [back, y1, 0], [back, y1, h * 0.85], [back, y0, h * 0.85]], 'rgba(255,255,255,0.06)');
  ctx.strokeStyle = 'rgba(235,240,255,0.42)';
  ctx.lineWidth = 0.6;
  const step = 0.35;
  for (let y = y0; y <= y1 + 0.01; y += step) {
    const pts = [];
    for (let z = 0; z <= h * 0.85 + 0.01; z += h * 0.85 / 6) pts.push([back + push(y, z), y, z]);
    pts.push([gx, y, h]);
    strokePath(ctx, pts);
  }
  for (let z = 0; z <= h * 0.85 + 0.01; z += step) {
    const pts = [];
    for (let y = y0; y <= y1 + 0.01; y += step) pts.push([back + push(y, z), y, z]);
    strokePath(ctx, pts);
  }
  for (const y of [y0, y1]) {
    for (let x = 0; x <= PITCH.goalDepth + 0.01; x += step) {
      const xx = gx + side * x;
      strokePath(ctx, [[xx, y, 0], [xx, y, h - (x / PITCH.goalDepth) * h * 0.15]]);
    }
  }
}

/** Posts and crossbar, drawn after the players so they stand in front. */
export function drawGoalFrame(ctx, side) {
  const gx = side < 0 ? 0 : L;
  const y0 = W / 2 - PITCH.goalWidth / 2;
  const y1 = W / 2 + PITCH.goalWidth / 2;
  const h = PITCH.goalHeight;
  ctx.lineCap = 'round';
  for (const [colour, width] of [['rgba(0,0,0,0.35)', 4.2], ['#f7f7f2', 2.8]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    strokePath(ctx, [[gx, y0, 0], [gx, y0, h], [gx, y1, h], [gx, y1, 0]]);
  }
  // Posts' shadows on the grass.
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  strokePath(ctx, [[gx, y0, 0], [gx + side * 1.2, y0 + 1.2, 0]]);
  strokePath(ctx, [[gx, y1, 0], [gx + side * 1.2, y1 + 1.2, 0]]);
  ctx.lineCap = 'butt';
}
