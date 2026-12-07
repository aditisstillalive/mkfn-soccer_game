// Keyboard and mouse. Held keys give the move direction and sprint; pass, shot and through-ball
// keys charge while held and fire on release with a power from the hold time; menu keys and
// mouse clicks come out as a queue of actions. Mouse positions stay in canvas pixels; camera.js
// turns them into pitch points.
import { KICK } from './config.js';

const MOVE_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, 1], KeyW: [0, 1],
  ArrowDown: [0, -1], KeyS: [0, -1],
};
/** Keys that charge while held and fire on release. */
const CHARGE_KEYS = { KeyJ: 'pass', Space: 'pass', KeyK: 'shoot', KeyL: 'through', KeyU: 'lob' };
/** Keys that fire at once. */
const TAP_KEYS = { KeyQ: 'switch', KeyT: 'tactic', KeyC: 'camera', KeyP: 'pause', Escape: 'back', KeyM: 'mute', Enter: 'confirm', KeyH: 'help', KeyB: 'sub', KeyV: 'overlay' };

export function createInput(canvas) {
  const held = new Set();
  const charging = new Map();
  const queue = [];
  const mouse = { x: 0, y: 0, inside: false, moved: 0, down: [null, null, null] };

  const now = () => performance.now() / 1000;
  const power = (start) => Math.min(1, (now() - start) / KICK.chargeSeconds);

  window.addEventListener('keydown', (event) => {
    const code = event.code;
    if (code === 'Space' || code.startsWith('Arrow') || code === 'Tab') event.preventDefault();
    if (event.repeat) return;
    held.add(code);
    if (MOVE_KEYS[code]) queue.push({ type: 'nav', dx: MOVE_KEYS[code][0], dy: MOVE_KEYS[code][1] });
    if (CHARGE_KEYS[code]) {
      charging.set(code, now());
      queue.push({ type: 'press', kind: CHARGE_KEYS[code] });
      if (code === 'Space') queue.push({ type: 'confirm' });
    }
    if (TAP_KEYS[code]) queue.push({ type: TAP_KEYS[code] });
  });
  window.addEventListener('keyup', (event) => {
    const code = event.code;
    held.delete(code);
    if (charging.has(code)) {
      queue.push({ type: CHARGE_KEYS[code], power: power(charging.get(code)) });
      charging.delete(code);
    }
  });
  window.addEventListener('blur', () => {
    held.clear();
    charging.clear();
  });

  const locate = (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  };
  canvas.addEventListener('mousemove', (event) => {
    locate(event);
    mouse.inside = true;
    mouse.moved = now();
  });
  canvas.addEventListener('mouseleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('mousedown', (event) => {
    locate(event);
    mouse.down[event.button] = now();
    queue.push({ type: 'mousedown', button: event.button, x: mouse.x, y: mouse.y });
  });
  window.addEventListener('mouseup', (event) => {
    const start = mouse.down[event.button];
    if (start == null) return;
    mouse.down[event.button] = null;
    queue.push({ type: 'click', button: event.button, x: mouse.x, y: mouse.y, power: power(start) });
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    mouse,
    /** Move direction on the pitch: +x to the right, +y away from the camera. */
    move() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const dir = MOVE_KEYS[code];
        if (dir) {
          x += dir[0];
          y += dir[1];
        }
      }
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprint: () => held.has('ShiftLeft') || held.has('ShiftRight'),
    /** The kick being charged right now, for the power meter: {kind, power} or null. */
    charge() {
      for (const [code, start] of charging) return { kind: CHARGE_KEYS[code], power: power(start) };
      for (const button of [0, 2]) {
        if (mouse.down[button] != null) return { kind: button === 0 ? 'pass' : 'shoot', power: power(mouse.down[button]) };
      }
      return null;
    },
    take() {
      const actions = queue.slice();
      queue.length = 0;
      return actions;
    },
  };
}
