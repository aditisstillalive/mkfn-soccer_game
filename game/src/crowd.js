// The stadium and its crowd: a night sky, the roof with floodlight banks, a tiered far stand
// and two end stands seated with ~5,000 fans in their club's colours (home end left, away end
// right, mixed along the side). Fans sway with the crowd's excitement, rise for a shot, and the
// scoring end erupts on a goal: jumping, arms up, scarves twirling and camera flashes.
import { PITCH } from './config.js';
import { project } from './camera.js';
import { createRandom } from './random.js';

const L = PITCH.length;
const W = PITCH.width;
const SKIN = ['#f1c9a5', '#d9a47a', '#b37a52', '#8a5a3b', '#5e3d29', '#f5d6bd'];
const NEUTRAL = ['#2a2f3d', '#3b3f4a', '#55505a', '#1f2430', '#6c6670', '#c9c4bd'];

/** Seat every fan once: stand rows rise away from the pitch. */
export function createCrowd(homeClub, awayClub, seed = 5) {
  const rng = createRandom(seed);
  const fans = [];
  const seat = (x, y, z, end) => {
    const homeSide = end === 'home' || (end === 'side' && x < L / 2 - 8);
    const awaySide = end === 'away' || (end === 'side' && x > L / 2 + 8);
    const club = homeSide ? homeClub : awaySide ? awayClub : rng.chance(0.5) ? homeClub : awayClub;
    const loyal = homeSide || awaySide ? 0.72 : 0.45;
    const roll = rng.next();
    const body = roll < loyal * 0.7 ? club.shirt : roll < loyal ? club.trim : rng.pick(NEUTRAL);
    fans.push({
      x, y, z,
      team: club === homeClub ? 0 : 1,
      body,
      head: rng.pick(SKIN),
      phase: rng.range(0, Math.PI * 2),
      rate: rng.range(5, 9),
      scarf: rng.chance(0.18) ? club.shirt : null,
      flash: rng.range(0, 1000),
    });
  };
  // Far side: 18 tiers along the whole length.
  for (let r = 0; r < 18; r += 1) {
    for (let x = -16; x <= L + 16; x += 0.72) seat(x + (r % 2) * 0.36, W + 6.5 + r * 0.85, 0.9 + r * 0.72, 'side');
  }
  // End stands behind each goal.
  for (let r = 0; r < 16; r += 1) {
    for (let y = -6; y <= W + 6; y += 0.78) {
      seat(-9 - r * 0.85, y + (r % 2) * 0.39, 0.9 + r * 0.72, 'home');
      seat(L + 9 + r * 0.85, y + (r % 2) * 0.39, 0.9 + r * 0.72, 'away');
    }
  }
  // Far-to-near order so nearer rows overlap the ones behind.
  fans.sort((a, b) => b.y - a.y || Math.abs(b.x - L / 2) - Math.abs(a.x - L / 2));
  for (const fan of fans) {
    const p = project(fan.x, fan.y, fan.z);
    fan.sx = p.x;
    fan.sy = p.y;
    fan.s = p.s;
  }
  return { fans, cheer: -1, cheerTime: 0 };
}

/** A goal for team index `team`: that end goes up. */
export function crowdCheer(crowd, team) {
  crowd.cheer = team;
  crowd.cheerTime = 0;
}

/** Sky, roof and floodlights behind the stands. */
export function drawStadiumBackdrop(ctx, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, '#070a16');
  sky.addColorStop(1, '#1a2140');
  ctx.fillStyle = sky;
  ctx.fillRect(-200, -200, 1680, 520);
  // Back wall of the stands.
  const backTop = project(L / 2, W + 22, 16).y;
  ctx.fillStyle = '#161a2a';
  ctx.fillRect(-200, backTop - 8, 1680, 330);
  // Roof edge and its floodlight banks.
  const roofY = backTop - 14;
  ctx.fillStyle = '#0b0e19';
  ctx.beginPath();
  ctx.moveTo(-200, roofY - 40);
  ctx.lineTo(1480, roofY - 40);
  ctx.lineTo(1480, roofY + 6);
  ctx.lineTo(-200, roofY + 6);
  ctx.fill();
  ctx.fillStyle = '#2b3150';
  ctx.fillRect(-200, roofY + 2, 1680, 4);
  for (let i = 0; i < 9; i += 1) {
    const x = 90 + i * 137;
    const g = ctx.createRadialGradient(x, roofY - 4, 0, x, roofY - 4, 120);
    g.addColorStop(0, 'rgba(255,250,225,0.55)');
    g.addColorStop(0.15, 'rgba(255,250,225,0.18)');
    g.addColorStop(1, 'rgba(255,250,225,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 120, roofY - 124, 240, 240);
    ctx.fillStyle = '#fffbe8';
    for (let k = -2; k <= 2; k += 1) ctx.fillRect(x + k * 8 - 3, roofY - 9, 6, 5);
  }
  // A few stars and a slow-moving cloud of floodlight haze.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 40; i += 1) {
    const sx = (i * 197.3) % 1280;
    const sy = (i * 71.1) % Math.max(10, roofY - 50);
    ctx.fillRect(sx, sy, 1.2, 1.2);
  }
  ctx.fillStyle = `rgba(160,180,255,${0.03 + 0.01 * Math.sin(time * 0.3)})`;
  ctx.fillRect(-200, roofY - 60, 1680, 60);
}

/** The terraces' concrete under the fans, then every fan. excitement 0..1 from the match. */
export function drawCrowd(ctx, crowd, time, excitement) {
  // Tier faces.
  for (const [x0, x1, y0, y1, zTop] of [[-17, L + 17, W + 6, W + 22, 13.5], [-23, -8, -7, W + 7, 12.5], [L + 8, L + 23, -7, W + 7, 12.5]]) {
    const pts = x1 - x0 > 30
      ? [[x0, y0, 0], [x1, y0, 0], [x1, y1, zTop], [x0, y1, zTop]]
      : [[x1, y0, 0], [x1, y1, 0], [x0, y1, zTop], [x0, y0, zTop]];
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const p = project(pt[0], pt[1], pt[2]);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#20253a';
    ctx.fill();
  }
  crowd.cheerTime += 1 / 60;
  const cheering = crowd.cheer >= 0 && crowd.cheerTime < 9;
  for (const fan of crowd.fans) {
    const w = fan.s * 0.52;
    const h = fan.s * 0.72;
    const wild = cheering && fan.team === crowd.cheer;
    const amp = wild ? 0.9 : 0.12 + excitement * 0.45;
    const bounce = Math.max(0, Math.sin(time * fan.rate * (wild ? 1.3 : 0.6) + fan.phase)) * amp * fan.s * 0.5;
    const x = fan.sx;
    const y = fan.sy - bounce;
    ctx.fillStyle = fan.body;
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = fan.head;
    ctx.fillRect(x - w * 0.32, y - h - w * 0.62, w * 0.64, w * 0.62);
    if (wild || (excitement > 0.75 && fan.phase < 1.2)) {
      // Arms up.
      ctx.fillStyle = fan.body;
      ctx.fillRect(x - w * 0.75, y - h - w * 0.9, w * 0.22, h * 0.8);
      ctx.fillRect(x + w * 0.53, y - h - w * 0.9, w * 0.22, h * 0.8);
      if (fan.scarf) {
        ctx.fillStyle = fan.scarf;
        const swing = Math.sin(time * 9 + fan.phase) * w;
        ctx.fillRect(x - w + swing, y - h - w * 1.6, w * 2, w * 0.35);
      }
    }
    // Camera flashes on big moments.
    if ((wild || excitement > 0.8) && ((fan.flash + time * 37) % 97) < 0.6) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fillRect(x - w, y - h - w, w * 2, w * 2);
    }
  }
}
