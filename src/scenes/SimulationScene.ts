import Phaser from 'phaser';
import {
  BallBeamPhysics,
  HALF_BEAM,
  SETPOINT_LIMIT,
  type ControlMode,
  type PidGains,
  type PhysicsTelemetry,
} from '../physics/BallBeamPhysics';
import { ControlPanel } from '../ui/ControlPanel';

const PIVOT_X = 480;
const PIVOT_Y = 340;
const PIXELS_PER_M = 380;
const BEAM_HALF_THICKNESS = 7;
const BALL_RADIUS_PX = 18;
const NUDGE_VELOCITY = 0.35;
const MANUAL_TILT_STEP = 0.03;

interface Vec {
  x: number;
  y: number;
}

export class SimulationScene extends Phaser.Scene {
  readonly sim = new BallBeamPhysics();
  onTelemetry: ((telemetry: PhysicsTelemetry) => void) | null = null;

  private graphics: Phaser.GameObjects.Graphics | null = null;
  private tickLabels: Phaser.GameObjects.Text[] = [];
  private fellText: Phaser.GameObjects.Text | null = null;
  private hintText: Phaser.GameObjects.Text | null = null;
  private draggingSetpoint = false;

  create(): void {
    this.cameras.main.setBackgroundColor(0x0f172a);
    this.graphics = this.add.graphics();

    for (let cm = -50; cm <= 50; cm += 10) {
      const label = this.add
        .text(0, 0, `${cm} cm`, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#94a3b8',
        })
        .setOrigin(0.5);
      this.tickLabels.push(label);
      label.setVisible(cm % 20 === 0);
    }

    this.hintText = this.add
      .text(480, 40, 'Drag on the beam to move the setpoint  •  ←/→ nudge ball  •  R reset  •  Space pause', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#cbd5e1',
      })
      .setOrigin(0.5);

    this.fellText = this.add
      .text(480, 200, 'BALL FELL — press Reset or R', {
        fontFamily: 'monospace',
        fontSize: '28px',
        color: '#f87171',
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.sim.onBallFell = () => {
      this.fellText?.setVisible(true);
    };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.pointerToSetpoint(pointer) !== null) {
        this.draggingSetpoint = true;
        this.applyPointerSetpoint(pointer);
      }
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.draggingSetpoint) this.applyPointerSetpoint(pointer);
    });
    this.input.on('pointerup', () => {
      this.draggingSetpoint = false;
    });

    this.input.keyboard?.on('keydown-LEFT', () => this.nudge(-NUDGE_VELOCITY));
    this.input.keyboard?.on('keydown-RIGHT', () => this.nudge(NUDGE_VELOCITY));
    this.input.keyboard?.on('keydown-R', () => this.resetBall());
    this.input.keyboard?.on('keydown-SPACE', () => this.togglePause());
    this.input.keyboard?.on('keydown-UP', () => this.tiltManual(-MANUAL_TILT_STEP));
    this.input.keyboard?.on('keydown-DOWN', () => this.tiltManual(MANUAL_TILT_STEP));
    this.input.keyboard?.on('keydown-W', () => this.tiltManual(-MANUAL_TILT_STEP));
    this.input.keyboard?.on('keydown-S', () => this.tiltManual(MANUAL_TILT_STEP));

    this.render();
    this.wireControlPanel();
  }

  /** Build the HTML control panel and feed it telemetry from update(). */
  private wireControlPanel(): void {
    const container = document.getElementById('control-panel');
    if (!container) return;
    const panel = new ControlPanel(container, {
      onGainsChange: (gains) => this.setGains(gains),
      onSetpointChange: (value) => this.setSetpoint(value),
      onReset: () => this.resetBall(),
      onNudge: (deltaV) => this.nudge(deltaV),
      onPauseToggle: () => this.togglePause(),
      onModeChange: (mode) => this.setMode(mode),
    });
    this.onTelemetry = (telemetry) => panel.updateTelemetry(telemetry);
  }

  update(_time: number, delta: number): void {
    this.sim.step(delta / 1000);
    this.render();
    this.onTelemetry?.(this.sim.getTelemetry());
  }

  setGains(gains: PidGains): void {
    this.sim.setGains(gains);
  }

  setSetpoint(value: number): void {
    this.sim.setSetpoint(value);
  }

  setMode(mode: ControlMode): void {
    this.sim.setMode(mode);
  }

  resetBall(): void {
    this.sim.resetBall();
    this.fellText?.setVisible(false);
  }

  nudge(deltaV: number): void {
    this.sim.nudge(deltaV);
  }

  togglePause(): void {
    this.sim.paused = !this.sim.paused;
  }

  private tiltManual(deltaTheta: number): void {
    if (this.sim.mode !== 'manual') return;
    this.sim.setManualAngle(this.sim.thetaTarget + deltaTheta);
  }

  /** Metre position along the beam nearest the pointer, or null if far from the beam. */
  private pointerToSetpoint(pointer: Phaser.Input.Pointer): number | null {
    const theta = this.sim.theta;
    const along: Vec = { x: Math.cos(theta), y: Math.sin(theta) };
    const dx = pointer.x - PIVOT_X;
    const dy = pointer.y - PIVOT_Y;
    const alongPx = dx * along.x + dy * along.y;
    const normalPx = -dx * Math.sin(theta) - dy * Math.cos(theta);
    if (Math.abs(alongPx) > HALF_BEAM * PIXELS_PER_M + 20 || Math.abs(normalPx) > 80) {
      return null;
    }
    return Math.max(-SETPOINT_LIMIT, Math.min(SETPOINT_LIMIT, alongPx / PIXELS_PER_M));
  }

  private applyPointerSetpoint(pointer: Phaser.Input.Pointer): void {
    const value = this.pointerToSetpoint(pointer);
    if (value !== null) this.sim.setSetpoint(value);
  }

  private beamPoint(xMetres: number, normalPx: number): Vec {
    const theta = this.sim.theta;
    return {
      x: PIVOT_X + Math.cos(theta) * xMetres * PIXELS_PER_M - Math.sin(theta) * normalPx,
      y: PIVOT_Y + Math.sin(theta) * xMetres * PIXELS_PER_M - Math.cos(theta) * normalPx,
    };
  }

  private render(): void {
    const g = this.graphics;
    if (!g) return;
    g.clear();

    // Background grid.
    g.lineStyle(1, 0x1e293b, 0.8);
    for (let x = 0; x <= 960; x += 40) g.lineBetween(x, 0, x, 600);
    for (let y = 0; y <= 600; y += 40) g.lineBetween(0, y, 960, y);

    // Fulcrum: triangular base below the pivot.
    g.fillStyle(0x475569, 1);
    g.beginPath();
    g.moveTo(PIVOT_X - 70, PIVOT_Y + 95);
    g.lineTo(PIVOT_X + 70, PIVOT_Y + 95);
    g.lineTo(PIVOT_X, PIVOT_Y + 4);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x64748b, 1);
    g.fillRect(PIVOT_X - 90, PIVOT_Y + 95, 180, 12);
    g.fillStyle(0x94a3b8, 1);
    g.fillCircle(PIVOT_X, PIVOT_Y, 8);

    // Beam (rotated rectangle centred on the pivot).
    const corners = [
      this.beamPoint(-HALF_BEAM, -BEAM_HALF_THICKNESS),
      this.beamPoint(HALF_BEAM, -BEAM_HALF_THICKNESS),
      this.beamPoint(HALF_BEAM, BEAM_HALF_THICKNESS),
      this.beamPoint(-HALF_BEAM, BEAM_HALF_THICKNESS),
    ];
    g.fillStyle(0x94a3b8, 1);
    g.fillPoints(corners, true);
    g.lineStyle(2, 0xe2e8f0, 1);
    g.strokePoints(corners, true);

    // Ruler ticks every 10 cm; longer major ticks every 20 cm.
    g.lineStyle(1, 0x334155, 1);
    for (let cm = -50; cm <= 50; cm += 10) {
      const major = cm % 20 === 0;
      const inner = this.beamPoint(cm / 100, -(major ? 14 : 9));
      const outer = this.beamPoint(cm / 100, BEAM_HALF_THICKNESS);
      g.lineBetween(inner.x, inner.y, outer.x, outer.y);
    }
    this.tickLabels.forEach((label, index) => {
      const cm = -50 + index * 10;
      const pos = this.beamPoint(cm / 100, -34);
      label.setPosition(pos.x, pos.y);
    });

    // Setpoint marker: glowing triangle + ring above the beam.
    const sp = this.beamPoint(this.sim.setpoint, 0);
    const spTop = this.beamPoint(this.sim.setpoint, -52);
    g.lineStyle(2, 0xf59e0b, 1);
    g.strokeCircle(sp.x, sp.y, 12);
    g.fillStyle(0xf59e0b, 1);
    g.beginPath();
    g.moveTo(spTop.x, spTop.y);
    g.lineTo(sp.x - 9, sp.y - 22);
    g.lineTo(sp.x + 9, sp.y - 22);
    g.closePath();
    g.fillPath();

    // Ball resting on the top surface of the beam.
    if (!this.sim.ballFell) {
      const centre = this.beamPoint(
        this.sim.x,
        BEAM_HALF_THICKNESS + BALL_RADIUS_PX,
      );
      const rollingAngle = this.sim.x / (BALL_RADIUS_PX / PIXELS_PER_M);
      const stripeAngle = rollingAngle;
      const ux = Math.cos(stripeAngle);
      const uy = Math.sin(stripeAngle);
      const stripeLength = BALL_RADIUS_PX - 4;
      g.fillStyle(0xef4444, 1);
      g.fillCircle(centre.x, centre.y, BALL_RADIUS_PX);
      g.lineStyle(3, 0xfef2f2, 1);
      g.lineBetween(
        centre.x - ux * stripeLength,
        centre.y - uy * stripeLength,
        centre.x + ux * stripeLength,
        centre.y + uy * stripeLength,
      );
      g.fillStyle(0xffffff, 1);
      g.fillCircle(
        centre.x + ux * BALL_RADIUS_PX * 0.55,
        centre.y + uy * BALL_RADIUS_PX * 0.55,
        4,
      );
      g.lineStyle(2, 0x7f1d1d, 1);
      g.strokeCircle(centre.x, centre.y, BALL_RADIUS_PX);
    }

    this.hintText?.setText(
      this.sim.mode === 'manual'
        ? 'MANUAL MODE — ↑/↓ or W/S tilt the beam  •  Drag on the beam to move the setpoint'
        : 'AUTO MODE — drag on the beam to move the setpoint  •  ←/→ nudge ball  •  R reset  •  Space pause',
    );
  }
}