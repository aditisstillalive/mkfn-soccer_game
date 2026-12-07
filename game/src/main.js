// Boot and the one loop. Screens: title (over a live computer-vs-computer attract match), help,
// match setup, play, pause, half-time report and full-time report. The match advances in fixed
// 1/60 s steps; each frame's events feed the ticker, the crowd, the camera and the sound.
//
// ?shot=cover|shot|goal|fulltime&seed=N stages a screenshot scene instead (see shots.js) and
// sets window.__shotReady once it is painted.
import { MATCH_LENGTHS, STEP, TACTICS, DIFFICULTY } from './config.js';
import { CLUBS } from './clubs.js';
import { FORMATION_NAMES } from './formations.js';
import { createMatch, stepMatch, startSecondHalf, humanTeam, PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME } from './match.js';
import { createCamera, snapCamera, updateCamera } from './camera.js';
import { createCrowd, crowdCheer } from './crowd.js';
import { createTicker, pushLine, reportEvents } from './commentary.js';
import { createInput } from './input.js';
import { applyHumanInput, createHumanControl } from './humanControl.js';
import { createSceneRenderer } from './sceneRenderer.js';
import { MAX_SUBS, mostTired } from './substitutions.js';
import { createRecorder, drawReplayBadge, recordStep, replayView, startReplay, stepReplay } from './replay.js';
import { SELECT_ROWS, drawHelp, drawPause, drawReport, drawSelect, drawTitle } from './screens.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createSceneRenderer(canvas);

function announce(message) {
  status.textContent = message;
}

/** Feed one frame's match events to the ticker, crowd, camera and sound. */
function routeEvents(app, events) {
  if (events.length === 0) return;
  reportEvents(app.ticker, events, app.match.clock / 60);
  for (const event of events) {
    if (event.type === 'goal') {
      crowdCheer(app.crowd, event.team);
      app.camera.shake = 1;
      if (app.human) app.goalAt = app.match.time;
      announce(`Goal for ${event.club.name}. ${app.match.score[0]} - ${app.match.score[1]}.`);
    }
    if (event.type === 'woodwork') app.camera.shake = 0.5;
  }
  if (app.audio) app.audio.play(events);
}

function newMatch(app, human) {
  const setup = app.setup;
  const home = CLUBS[setup.home].id;
  const away = CLUBS[setup.away].id;
  app.match = createMatch({
    home,
    away,
    seed: (Math.random() * 1e9) | 0,
    humanHome: human,
    homeTactic: setup.tactic,
    homeFormation: setup.formation >= 0 ? FORMATION_NAMES[setup.formation] : undefined,
    difficulty: setup.difficulty,
    halfSeconds: human ? MATCH_LENGTHS[setup.length].halfSeconds : 150,
  });
  app.crowd = createCrowd(CLUBS[setup.home], CLUBS[setup.away], 7);
  app.ticker = createTicker();
  app.control = createHumanControl();
  app.recorder = createRecorder();
  app.replay = null;
  app.replayQueued = null;
  app.goalAt = null;
  snapCamera(app.camera, app.match);
}

function runShot(name, seed) {
  const scene = { home: 'kes', away: 'tid', ticker: createTicker(), crowd: null, time: 0 };
  scene.crowd = createCrowd(CLUBS[0], CLUBS[1], 7);
  const staged = stageShot(name, seed, scene);
  const camera = createCamera();
  if (!staged.frame) camera.mode = 'wide';
  snapCamera(camera, staged.match, staged.frame);
  renderer.resize();
  const view = { camera, crowd: scene.crowd, ticker: scene.ticker, controlled: scene.controlled, preview: scene.preview, time: scene.time, hud: staged.overlay !== 'fulltime', overlay: staged.overlay !== 'fulltime' };
  const overlay = staged.overlay === 'fulltime' ? (ctx) => drawReport(ctx, staged.match, true, { index: 0 }) : null;
  let painted = 0;
  function paint() {
    renderer.draw(staged.match, view, overlay);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const app = {
    screen: 'title',
    menu: { index: 0 },
    row: 6,
    setup: { home: 0, away: 1, formation: -1, tactic: 1, difficulty: 1, length: 1 },
    camera: createCamera(),
    audio: createAudio(),
    buttons: [],
    helpReturn: 'title',
    human: false,
    overlay: true,
  };
  app.camera.mode = 'wide';
  newMatch(app, false);
  // ?debug exposes the running app to automated play-tests.
  if (params.has('debug')) window.__app = app;
  let accumulator = 0;
  let last = performance.now();
  let time = 0;

  const cycle = (value, n, d) => (value + d + n) % n;

  function changeSetup(id, d) {
    const s = app.setup;
    if (id === 'home') s.home = cycle(s.home, CLUBS.length, d);
    if (id === 'away') s.away = cycle(s.away, CLUBS.length, d);
    if (s.home === s.away) {
      if (id === 'home') s.home = cycle(s.home, CLUBS.length, d);
      else s.away = cycle(s.away, CLUBS.length, d);
    }
    if (id === 'formation') s.formation = cycle(s.formation + 1, FORMATION_NAMES.length + 1, d) - 1;
    if (id === 'tactic') s.tactic = cycle(s.tactic, TACTICS.length, d);
    if (id === 'difficulty') s.difficulty = cycle(s.difficulty, DIFFICULTY.length, d);
    if (id === 'length') s.length = cycle(s.length, MATCH_LENGTHS.length, d);
    if (id === 'home' || id === 'away') newMatch(app, false);
  }

  function startMatch() {
    app.human = true;
    newMatch(app, true);
    app.screen = 'play';
    app.camera.mode = 'broadcast';
    announce(`Kick-off. ${CLUBS[app.setup.home].name} against ${CLUBS[app.setup.away].name}.`);
  }

  function choose(id) {
    switch (id) {
      case 'play':
        app.screen = 'select';
        app.row = 6;
        break;
      case 'help':
        app.helpReturn = app.screen;
        app.screen = 'help';
        break;
      case 'back':
        app.screen = app.helpReturn;
        break;
      case 'start':
        startMatch();
        break;
      case 'resume':
        app.screen = 'play';
        break;
      case 'quit':
      case 'menu':
        app.screen = 'title';
        app.menu.index = 0;
        app.human = false;
        app.camera.mode = 'wide';
        newMatch(app, false);
        break;
      case 'rematch':
        startMatch();
        break;
      case 'continue':
        startSecondHalf(app.match);
        app.screen = 'play';
        break;
      default:
        if (id && id.endsWith('-prev')) changeSetup(id.slice(0, -5), -1);
        if (id && id.endsWith('-next')) changeSetup(id.slice(0, -5), 1);
    }
  }

  function menuIds() {
    if (app.screen === 'title') return ['play', 'help'];
    if (app.screen === 'pause') return ['resume', 'help', 'quit'];
    if (app.screen === 'fulltime') return ['rematch', 'menu'];
    return [];
  }

  function handleMenus(actions) {
    for (const action of actions) {
      if (action.type === 'click' && action.button === 0) {
        const f = renderer.fit;
        const x = (action.x - f.offsetX) / f.scale;
        const y = (action.y - f.offsetY) / f.scale;
        const hit = app.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        if (hit) choose(hit.id);
        continue;
      }
      if (action.type === 'mute') app.audio.toggleMute();
      if (app.screen === 'select') {
        if (action.type === 'nav' && action.dy !== 0) app.row = cycle(app.row, SELECT_ROWS.length, -action.dy);
        if (action.type === 'nav' && action.dx !== 0 && SELECT_ROWS[app.row] !== 'start') changeSetup(SELECT_ROWS[app.row], action.dx);
        if (action.type === 'confirm') startMatch();
        if (action.type === 'back') app.screen = 'title';
        continue;
      }
      if (app.screen === 'help') {
        if (action.type === 'confirm' || action.type === 'back' || action.type === 'help') choose('back');
        continue;
      }
      if (app.screen === 'halftime') {
        if (action.type === 'confirm') choose('continue');
        continue;
      }
      const ids = menuIds();
      if (ids.length > 0) {
        if (action.type === 'nav' && action.dy !== 0) app.menu.index = cycle(app.menu.index, ids.length, -action.dy);
        if (action.type === 'confirm') choose(ids[app.menu.index]);
        if (action.type === 'back' && app.screen === 'pause') choose('resume');
      }
    }
  }

  function handlePlay(actions) {
    const team = humanTeam(app.match);
    for (const action of actions) {
      if (action.type === 'pause' || action.type === 'back') {
        app.screen = 'pause';
        app.menu.index = 0;
        announce('Paused.');
      }
      if (action.type === 'tactic' && team) {
        team.tactic = (team.tactic + 1) % TACTICS.length;
        pushLine(app.ticker, { stamp: 'TAC', text: `Tactic: ${TACTICS[team.tactic].label}`, tone: 'hot' });
      }
      if (action.type === 'sub' && team && team.subsUsed < MAX_SUBS && !team.subRequested) {
        team.subRequested = true;
        const tired = mostTired(team);
        pushLine(app.ticker, { stamp: 'SUB', text: `${tired ? tired.surname : 'A player'} comes off at the next stoppage`, tone: 'sub' });
      }
      if (action.type === 'overlay') app.overlay = !app.overlay;
      if (action.type === 'camera') app.camera.mode = app.camera.mode === 'wide' ? 'broadcast' : 'wide';
      if (action.type === 'mute') app.audio.toggleMute();
      if (action.type === 'help') {
        app.helpReturn = 'pause';
        app.screen = 'help';
      }
    }
    applyHumanInput(app.control, app.match, input, actions, app.camera, renderer.fit);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += elapsed;
    renderer.resize();
    const actions = input.take();
    if (actions.some((a) => a.type === 'mousedown' || a.type === 'press' || a.type === 'confirm' || a.type === 'nav')) app.audio.unlock();
    if (app.screen === 'play') handlePlay(actions);
    else handleMenus(actions);

    const running = app.screen !== 'pause' && app.screen !== 'halftime' && !(app.screen === 'help' && app.human);
    if (app.replay && running) {
      // The match waits while the replay runs; any key or click skips it.
      const skip = actions.some((a) => a.type === 'press' || a.type === 'confirm' || a.type === 'click');
      if (skip || !stepReplay(app.replay, elapsed)) app.replay = null;
      accumulator = 0;
    } else if (running) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        stepMatch(app.match);
        recordStep(app.recorder, app.match);
        accumulator -= STEP;
        routeEvents(app, app.match.events.splice(0));
      }
    } else accumulator = 0;
    // A goal: keep recording a moment past the line, then replay the move mid-celebration.
    if (app.goalAt !== null && app.match.time - app.goalAt > 0.8) {
      app.replayQueued = startReplay(app.recorder);
      app.goalAt = null;
    }
    if (app.replayQueued && app.match.phase === PHASE_GOAL && app.match.phaseTimer > 2.2) {
      app.replay = app.replayQueued;
      app.replayQueued = null;
    }
    // Attract mode loops: a finished demo match starts a fresh one.
    if (!app.human && app.match.phase === PHASE_FULLTIME && app.match.phaseTimer > 4) newMatch(app, false);
    if (!app.human && app.match.phase === PHASE_HALFTIME) startSecondHalf(app.match);
    if (app.human && app.screen === 'play' && app.match.phase === PHASE_HALFTIME) {
      app.screen = 'halftime';
      announce('Half time.');
    }
    if (app.human && app.screen === 'play' && app.match.phase === PHASE_FULLTIME && app.match.phaseTimer > 1.5) {
      app.screen = 'fulltime';
      app.menu.index = 0;
      announce(`Full time. ${app.match.score[0]} - ${app.match.score[1]}.`);
    }
    const shown = app.replay ? replayView(app.replay, app.match) : app.match;
    updateCamera(app.camera, shown, elapsed, app.replay ? { x: shown.ball.x, y: shown.ball.y, zoom: 2.3 } : null);
    app.audio.setExcitement(app.match.excitement);

    const team = humanTeam(app.match);
    const view = {
      camera: app.camera,
      crowd: app.crowd,
      ticker: app.ticker,
      controlled: team ? team.controlled : null,
      preview: app.control.preview,
      charge: app.screen === 'play' ? input.charge() : null,
      time,
      overlay: app.overlay && app.human,
      hud: !['title', 'select', 'halftime', 'fulltime'].includes(app.screen) && !(app.screen === 'help' && !app.human),
      hint: app.screen === 'play' && app.match.clock < 240 ? 'J pass · L through · U lob · K shoot/tackle · Shift sprint · Q switch · T tactic · B sub · V overlay · click pass, right-click shoot' : null,
    };
    if (app.replay) {
      view.overlay = false;
      view.preview = null;
      view.controlled = null;
    }
    renderer.draw(shown, view, (ctx) => {
      if (app.replay) drawReplayBadge(ctx, time);
      if (app.screen === 'title') app.buttons = drawTitle(ctx, app.menu, time);
      else if (app.screen === 'select') app.buttons = drawSelect(ctx, app.setup, app.row);
      else if (app.screen === 'help') app.buttons = drawHelp(ctx);
      else if (app.screen === 'pause') app.buttons = drawPause(ctx, app.menu);
      else if (app.screen === 'halftime') app.buttons = drawReport(ctx, app.match, false, app.menu);
      else if (app.screen === 'fulltime') app.buttons = drawReport(ctx, app.match, true, app.menu);
      else app.buttons = [];
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && app.screen === 'play') app.screen = 'pause';
  });
  announce('Ferrowick Cup. Press Enter or click Kick off.');
  requestAnimationFrame(frame);
}

const shot = params.get('shot');
if (shot) {
  const seedParam = Number.parseInt(params.get('seed') ?? '1', 10);
  runShot(shot, Number.isInteger(seedParam) ? seedParam : 1);
} else runGame();
