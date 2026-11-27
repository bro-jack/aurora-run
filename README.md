# AURORA RUN — Arctic Night Flight

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/bro-jack/aurora-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/bro-jack/aurora-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A twin-engine fighter flies high over the Arctic glacier at night, under the
aurora borealis. Thread **12 glowing cyan rings**, then bring her home to the
lit ice runway. Hand-written WebGL2, no libraries, no network.

## Play

Serve `game/` with any static server and open `game/index.html`:

```sh
node serve.ts        # http://localhost:8080
```

- **Takeoff:** hold `W` (throttle up), rotate with `↑` at 120 kt.
- **Steer:** `←` `→` bank, `↑` `↓` pitch. Mouse drag also steers.
- **Throttle:** `W`/`S`, `SHIFT` boost. Touch: left joystick + right throttle slider.
- **Camera:** `C` toggles chase / cockpit. `ESC` pauses. `M` mutes.
- **Navigate:** follow the cyan flight-director diamond to the next ring; the
  amber bug on the compass strip is its bearing. The GPS moving map (bottom
  left) shows the route, rings and runway.
- **Rings:** fly through the centre for DEAD CENTER +250.
- **Landing:** after ring 12, follow the GPS route back to runway 09 — gentle
  sink, slow speed, centred on the strip.

## Modes

- **Aurora Run** — 12 rings + ice landing.
- **Time Trial** — 12 rings, 150 s, no landing required.
- **Precision** — 8 small rings + ice landing.

## Tech

- Hand-written WebGL2 (GLSL ES 3.00, depth buffer, per-fragment moon +
  hemisphere + aurora-fill lighting, smooth normals, exponential fog, ACES
  tone mapping). No Three.js, no external libraries.
- Terrain: layered-noise heightfield (flowing glacier slopes, snow mountains,
  frozen lake with ice floes). Sky: animated aurora curtains, stars, moon.
- Dynamic internal render up to 4K (adaptive tiers 1280/1920/2560/3840).
- Original dramatic music + SFX, all synthesized in WebAudio (no audio files).
- Cockpit: three live instrument screens (TAC radar, ADI horizon, ENG/FUEL).

## Entry

`main.ts` (Node 22) copies `game/` + `screenshots/` to `/output` and writes
`dossier.json` via `vendor/makefun-game.ts`. Screenshots in `screenshots/`
are real renders of the game (see `shots.json` for the staging queries).
