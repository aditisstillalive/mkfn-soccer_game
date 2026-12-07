# Ferrowick Cup — an original browser soccer game

[![make.fun bounty](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/aditisstillalive/mkfn-soccer_game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/aditisstillalive/mkfn-soccer_game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

An eleven-a-side night match under floodlights between invented clubs of the invented Ferrowick
Cup, for the desktop browser, played with keyboard and mouse. Plain static files under `game/`
(ES modules drawing on a 2D canvas): no library, no build step, no network request, every sound
synthesised at run time.

![cover](screenshots/1-cover.jpg)

## Play

`node serve.ts`, then open http://localhost:8080. Pick your club, the opponent, formation,
pressing, difficulty and match length, and kick off.

| | |
|---|---|
| Move / sprint | WASD or arrows / Shift (sprinting spends stamina) |
| Pass | J or Space (hold for a longer ball; aims along your move keys) |
| Through ball / lofted pass | L / U |
| Shoot | K (hold to power up; a harder shot rises higher) |
| Tackle / slide | K / L without the ball |
| Switch player | Q (or J without the ball) |
| Mouse | left click: pass to, or switch to, the man nearest the cursor · right click: shoot at the cursor, or slide |
| Tactic | T: low block, balanced, high press |
| Substitute | B: your most tired player comes off at the next stoppage |
| Overlay / camera | V: tactical overlay · C: broadcast or wide camera · P pause · M mute |

## What is in it

- **Match engine** (`match.js`, `rules.js`): halves with ends switched, stoppage time, kick-offs,
  throw-ins, corners, goal kicks, free kicks, penalties, fouls and yellow cards, goals and own goals.
- **Ball** (`ballPhysics.js`): 3D flight with gravity, drag, bounce, rolling friction, sidespin
  that bends shots, posts and crossbar, and a net that holds the ball.
- **Team AI** (`teamShape.js`, `carrierAI.js`, `keeper.js`): formations as data that slide and
  stretch with the ball; pressing with triggers and cover; on-ball choices scored by expected goals,
  time-aware passing lanes and space; keepers who narrow the angle, read the shot and dive.
- **Stamina and the bench** (`players.js`, `substitutions.js`): sprinting and pressing drain
  stamina, tired legs lose pace and accuracy, three subs from a bench of five.
- **Broadcast** (`camera.js`, `pitchRenderer.js`, `crowd.js`, `playerRenderer.js`, `hud.js`,
  `tacticalOverlay.js`, `replay.js`): a perspective stadium with ~6,700 fans and club tifos,
  LED boards, a scoreboard and clock, live stats and xG, a radar, a tactical overlay, and slow-motion
  goal replays; half-time and full-time reports with momentum and player ratings.

All clubs, players, sponsors and the league are made up for this game.

## Screenshots

`screenshots/` are the game's own renders of `game/?shot=cover|shot|goal|fulltime&seed=1`
(see `shots.json`): a real computer-versus-computer match stopped on those moments.
Hand-in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

MIT licensed.
