// The broadcast camera. A fixed pinhole projection, high in the near stand, maps pitch metres
// (x, y, z) to a 1280x800 stadium frame where the whole ground is in view; a 2D zoom then follows
// the ball inside that frame (wide or close broadcast), with a little lead and shake on big hits.
// screenToPitch inverts it all so the mouse can point at a spot on the grass.
import { PITCH, clamp } from './config.js';

export const VIEW = { width: 1280, height: 800 };

// Projection constants: near touchline at y = 700 px, far touchline at y = 300 px, 11.3 px/m near.
const DEPTH = 174.9;
const FOCAL = 1976;
const HORIZON = -728.6;
const EYE = 126.4;
const CENTRE_X = VIEW.width / 2;

/** Stadium-frame position of a pitch point, and its scale in px per metre. */
export function project(x, y, z = 0) {
  const d = y + DEPTH;
  const s = FOCAL / d;
  return { x: CENTRE_X + (x - PITCH.length / 2) * s, y: HORIZON + (EYE - z) * s, s };
}

/** px per metre at pitch depth y. */
export function scaleAt(y) {
  return FOCAL / (y + DEPTH);
}

export function createCamera() {
  return { zoom: 1, fx: VIEW.width / 2, fy: VIEW.height / 2, mode: 'broadcast', shake: 0, leadX: 0 };
}

export const CAMERA_ZOOM = { broadcast: 1.75, wide: 1.0 };

/** Ease the camera toward the ball (or a fixed framing when `frame` is given). */
export function updateCamera(cam, match, dt, frame = null) {
  const ball = match.ball;
  const want = frame ? frame.zoom : CAMERA_ZOOM[cam.mode];
  cam.zoom += (want - cam.zoom) * Math.min(1, dt * 2.5);
  let tx;
  let ty;
  if (frame) {
    const p = project(frame.x, frame.y, 0);
    tx = p.x;
    ty = p.y;
  } else {
    cam.leadX += (ball.vx * 0.35 - cam.leadX) * Math.min(1, dt * 1.5);
    const p = project(ball.x + cam.leadX, ball.y, ball.z * 0.5);
    tx = p.x;
    ty = p.y - 30;
  }
  const k = Math.min(1, dt * 4);
  cam.fx += (tx - cam.fx) * k;
  cam.fy += (ty - cam.fy) * k;
  cam.shake = Math.max(0, cam.shake - dt * 2);
  clampFocus(cam);
}

/** Snap straight to the target framing (used for screenshots and kick-offs). */
export function snapCamera(cam, match, frame = null) {
  for (let i = 0; i < 240; i += 1) updateCamera(cam, match, 1 / 30, frame);
}

function clampFocus(cam) {
  const halfW = VIEW.width / 2 / cam.zoom;
  const halfH = VIEW.height / 2 / cam.zoom;
  cam.fx = clamp(cam.fx, halfW, VIEW.width - halfW);
  cam.fy = clamp(cam.fy, halfH, VIEW.height - halfH);
}

/** The canvas transform for the world: fit the 1280x800 frame to the canvas, then zoom on the focus. */
export function worldTransform(cam, fit, time) {
  const shakeX = cam.shake > 0 ? Math.sin(time * 61) * cam.shake * 6 : 0;
  const shakeY = cam.shake > 0 ? Math.cos(time * 53) * cam.shake * 4 : 0;
  const k = fit.scale * cam.zoom;
  return {
    a: k,
    e: fit.offsetX + (VIEW.width / 2 - cam.fx * cam.zoom + shakeX) * fit.scale,
    f: fit.offsetY + (VIEW.height / 2 - cam.fy * cam.zoom + shakeY) * fit.scale,
  };
}

/** A canvas pixel back to the pitch point under it (on the grass, z = 0). */
export function screenToPitch(cam, fit, px, py) {
  const vx = (px - fit.offsetX) / fit.scale;
  const vy = (py - fit.offsetY) / fit.scale;
  const sx = (vx - VIEW.width / 2) / cam.zoom + cam.fx;
  const sy = (vy - VIEW.height / 2) / cam.zoom + cam.fy;
  const s = (sy - HORIZON) / EYE;
  const d = FOCAL / Math.max(s, 0.01);
  return { x: PITCH.length / 2 + (sx - CENTRE_X) / s, y: d - DEPTH };
}

/** How a canvas of the given size fits the 1280x800 frame (letterboxed, centred). */
export function fitView(width, height) {
  const scale = Math.min(width / VIEW.width, height / VIEW.height);
  return { scale, offsetX: (width - VIEW.width * scale) / 2, offsetY: (height - VIEW.height * scale) / 2 };
}
