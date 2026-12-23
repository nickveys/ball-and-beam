# Ball-and-Beam PID Control System

Interactive 2D ball-and-beam simulation built with Phaser 3 and TypeScript
(bundled with Vite). A ball rolls on a pivoted beam; a discrete PID
controller tilts the beam to hold the ball at a target position.

## Prerequisites

- [mise](https://mise.jdx.dev/) — the Node version is pinned locally in
  `.mise/config.toml` (`node = "26.14.0"`). Trust the config once:

  ```sh
  mise trust
  ```

## Run

```sh
npm install
npm run dev
```

Then open http://localhost:5173 in a browser. (If `npm` is not yet on your
PATH, prefix commands with `mise exec node@26.14.0 --`, e.g.
`mise exec node@26.14.0 -- npm install`.)

## Controls

| Action | How |
| --- | --- |
| Move setpoint | Click / drag on the beam (clamped to ±0.4 m) |
| Nudge ball | `←` / `→` keys, or Nudge buttons in the panel |
| Reset ball | `R` key or Reset Ball button |
| Pause / resume | `Space` key or Pause button |
| Manual mode | Auto/Manual button; then tilt with `↑` / `↓` or `W` / `S` |

The control panel lets you tune `Kp`, `Ki`, and `Kd` live and shows position,
velocity, beam angle, and the P/I/D contributions, plus a 10-second
position-vs-setpoint oscilloscope.

## Physics & control

- Fixed-timestep simulation (`dt = 1/120 s`), independent of frame rate.
- Ball rolling without slipping: `x'' = (5/7)·g·sin(θ) − b·x'` (solid sphere,
  `I = 2/5·mR²`), beam length `L = 1.0 m`.
- Beam angle clamped to ±25° with a servo slew-rate limit.
- Discrete PID with integral anti-windup clamping and a filtered
  derivative-on-measurement (no derivative kick on setpoint changes).
  Defaults: `Kp = 1.2`, `Ki = 0.15`, `Kd = 0.8`.

## Project layout

```
src/
  physics/BallBeamPhysics.ts        Pure physics + PID (no rendering)
  physics/BallBeamPhysics.test.ts   Vitest unit tests
  scenes/SimulationScene.ts         Phaser rendering & interaction
  ui/ControlPanel.ts                HTML/CSS control panel & telemetry
  ui/control-panel.css
  main.ts                           Game bootstrap & panel wiring
```

## Scripts

```sh
npm run dev         # development server
npm run build       # typecheck + production build
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit tests
```