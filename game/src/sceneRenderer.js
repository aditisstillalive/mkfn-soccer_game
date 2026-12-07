// Paints one frame: under the broadcast camera, the stadium backdrop, the crowd, boards, grass
// and markings, goal nets, then players and ball sorted far-to-near, goal frames, the human's
// marker, pass preview and name tags; then, in screen space, the HUD.
import { VIEW, fitView, project, worldTransform } from './camera.js';
import { drawCrowd, drawStadiumBackdrop } from './crowd.js';
import { drawBoards, drawCornerFlags, drawGoalFrame, drawGoalNet, drawGrass, drawMarkings } from './pitchRenderer.js';
import { drawBall, drawPlayer } from './playerRenderer.js';
import { drawHud } from './hud.js';
import { drawOverlayOver, drawOverlayUnder } from './tacticalOverlay.js';
import { PHASE_GOAL } from './match.js';

export function createSceneRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const state = { fit: fitView(VIEW.width, VIEW.height) };

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    state.fit = fitView(canvas.width, canvas.height);
  }

  function setScreen() {
    const f = state.fit;
    ctx.setTransform(f.scale, 0, 0, f.scale, f.offsetX, f.offsetY);
  }

  function drawWorld(match, view) {
    const t = worldTransform(view.camera, state.fit, view.time);
    ctx.setTransform(t.a, 0, 0, t.a, t.e, t.f);
    drawStadiumBackdrop(ctx, view.time);
    drawCrowd(ctx, view.crowd, view.time, match.excitement);
    const goal = match.phase === PHASE_GOAL ? match.lastGoal : null;
    const flash = goal ? Math.max(0, 1 - match.phaseTimer / 3) : 0;
    const flashColour = goal ? match.teams[goal.team].club.shirt : '#fff';
    drawBoards(ctx, 'far', view.time, flash, flashColour);
    drawBoards(ctx, 'ends', view.time, flash, flashColour);
    drawGrass(ctx);
    drawMarkings(ctx);
    const bulge = goal ? Math.exp(-match.phaseTimer * 1.8) : 0;
    drawGoalNet(ctx, -1, goal && goal.side < 0 ? bulge : 0, goal);
    drawGoalNet(ctx, 1, goal && goal.side > 0 ? bulge : 0, goal);
    drawCornerFlags(ctx, view.time, [match.teams[match.teams[0].dir > 0 ? 1 : 0].club.shirt, match.teams[match.teams[0].dir > 0 ? 0 : 1].club.shirt]);

    // No tactics during a celebration.
    const showOverlay = view.overlay && !goal;
    if (showOverlay) drawOverlayUnder(ctx, match);
    // Pass preview: a dotted lane from the ball to the team-mate a pass would find.
    if (view.preview) {
      const a = project(match.ball.x, match.ball.y);
      const b = project(view.preview.x, view.preview.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffd23f';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.s * 0.9, b.s * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Depth sort: far (large y) first; the ball sits among the players by its own y.
    const items = match.players.map((p) => ({ y: p.y, p }));
    items.push({ y: match.ball.y + 0.01, ball: true });
    items.sort((a, b) => b.y - a.y);
    for (const item of items) {
      if (item.ball) drawBall(ctx, match.ball);
      else drawPlayer(ctx, item.p, view.time, item.p === view.controlled ? '#ffd23f' : null);
    }
    drawGoalFrame(ctx, -1);
    drawGoalFrame(ctx, 1);
    drawBoards(ctx, 'near', view.time, flash, flashColour);
    if (showOverlay) drawOverlayOver(ctx, match);
    drawTags(match, view);
  }

  /** Name and stamina over the human's player and the ball carrier. */
  function drawTags(match, view) {
    const tagged = new Set();
    if (view.controlled) tagged.add(view.controlled);
    if (match.ball.owner) tagged.add(match.ball.owner);
    const ball = project(match.ball.x, match.ball.y, match.ball.z);
    for (const player of tagged) {
      const head = project(player.x, player.y, 3.2);
      const label = `${player.number} ${player.surname.toUpperCase()}`;
      ctx.font = '700 10px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 10;
      // Never cover the ball with a name tag.
      if (Math.abs(ball.x - head.x) < w / 2 + 6 && ball.y > head.y - 26 && ball.y < head.y + 12) continue;
      ctx.fillStyle = player === view.controlled ? 'rgba(255,210,63,0.92)' : 'rgba(10,14,30,0.75)';
      ctx.fillRect(head.x - w / 2, head.y - 16, w, 13);
      ctx.fillStyle = player === view.controlled ? '#10131f' : '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, head.x, head.y - 9.5);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(head.x - w / 2, head.y - 3, w, 3);
      ctx.fillStyle = player.stamina > 0.55 ? '#5be37d' : player.stamina > 0.3 ? '#ffd23f' : '#ff5a5a';
      ctx.fillRect(head.x - w / 2, head.y - 3, w * player.stamina, 3);
      if (player === view.controlled) {
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.moveTo(head.x - 4, head.y - 20);
        ctx.lineTo(head.x + 4, head.y - 20);
        ctx.lineTo(head.x, head.y - 15);
        ctx.fill();
      }
    }
  }

  return {
    ctx,
    resize,
    get fit() {
      return state.fit;
    },
    /** Paint the match and HUD; `overlay(ctx)` (optional) draws a menu or results on top. */
    draw(match, view, overlay = null) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#05070f';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      drawWorld(match, view);
      ctx.restore();
      setScreen();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, VIEW.width, VIEW.height);
      ctx.clip();
      if (view.hud !== false) drawHud(ctx, match, view);
      if (overlay) overlay(ctx);
      ctx.restore();
    },
  };
}

