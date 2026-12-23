/** Pure TypeScript ball-and-beam physics and discrete PID control.
 *  Decoupled from rendering: the Phaser scene only reads state and
 *  forwards inputs (setpoint, gains, nudges, manual angle). */

export const BEAM_LENGTH = 1.0; // metres, pivot at centre
export const HALF_BEAM = BEAM_LENGTH / 2;
export const SETPOINT_LIMIT = 0.4; // metres
export const MAX_ANGLE = (25 * Math.PI) / 180; // ±25 degrees
export const MAX_ANGLE_RATE = 1.2; // rad/s servo slew limit
export const FIXED_DT = 1 / 120;
export const GRAVITY = 9.81;
export const ROLLING_FACTOR = 5 / 7; // solid sphere, I = 2/5 mR^2
export const DAMPING = 0.1; // viscous damping coefficient
export const INTEGRAL_OUTPUT_LIMIT = 0.15; // rad, anti-windup clamp on I term
export const DERIVATIVE_FILTER_TAU = 0.05; // s, first-order low-pass on d(x)/dt

export type ControlMode = 'auto' | 'manual';

export interface PidGains {
  kp: number;
  ki: number;
  kd: number;
}

export interface PhysicsTelemetry {
  x: number;
  v: number;
  theta: number;
  thetaTarget: number;
  setpoint: number;
  p: number;
  i: number;
  d: number;
  integral: number;
  mode: ControlMode;
  ballFell: boolean;
  paused: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class BallBeamPhysics {
  x = 0;
  v = 0;
  theta = 0;
  thetaTarget = 0;
  setpoint = 0;
  kp = 1.2;
  ki = 0.15;
  kd = 0.8;
  mode: ControlMode = 'auto';
  paused = false;
  ballFell = false;

  private integral = 0;
  private prevX = 0;
  private filteredDerivative = 0;
  private p = 0;
  private i = 0;
  private d = 0;
  private accumulator = 0;

  onBallFell: (() => void) | null = null;

  setGains(gains: PidGains): void {
    this.kp = gains.kp;
    this.ki = gains.ki;
    this.kd = gains.kd;
  }

  setSetpoint(value: number): void {
    const clamped = clamp(value, -SETPOINT_LIMIT, SETPOINT_LIMIT);
    if (clamped !== this.setpoint) {
      this.setpoint = clamped;
      // Reset integral on setpoint change to avoid a windup transient.
      this.integral = 0;
      this.prevX = this.x;
      this.filteredDerivative = 0;
    }
  }

  setMode(mode: ControlMode): void {
    this.mode = mode;
    if (mode === 'manual') {
      this.thetaTarget = clamp(this.theta, -MAX_ANGLE, MAX_ANGLE);
      this.p = 0;
      this.i = 0;
      this.d = 0;
    }
  }

  /** Direct beam-angle command used in manual mode (radians, clamped). */
  setManualAngle(theta: number): void {
    this.thetaTarget = clamp(theta, -MAX_ANGLE, MAX_ANGLE);
  }

  nudge(deltaV: number): void {
    if (this.ballFell) return;
    this.v += deltaV;
  }

  resetBall(x0 = 0): void {
    this.x = clamp(x0, -HALF_BEAM + 0.05, HALF_BEAM - 0.05);
    this.v = 0;
    this.theta = 0;
    this.thetaTarget = 0;
    this.integral = 0;
    this.prevX = this.x;
    this.filteredDerivative = 0;
    this.p = 0;
    this.i = 0;
    this.d = 0;
    this.ballFell = false;
    this.accumulator = 0;
  }

  /** Advance by a variable frame delta using a fixed-timestep accumulator. */
  step(frameDt: number): void {
    if (this.paused || this.ballFell) return;
    this.accumulator += Math.min(frameDt, 0.1);
    while (this.accumulator >= FIXED_DT) {
      this.fixedStep(FIXED_DT);
      this.accumulator -= FIXED_DT;
      if (this.ballFell) break;
    }
  }

  getTelemetry(): PhysicsTelemetry {
    return {
      x: this.x,
      v: this.v,
      theta: this.theta,
      thetaTarget: this.thetaTarget,
      setpoint: this.setpoint,
      p: this.p,
      i: this.i,
      d: this.d,
      integral: this.integral,
      mode: this.mode,
      ballFell: this.ballFell,
      paused: this.paused,
    };
  }

  private fixedStep(dt: number): void {
    if (this.mode === 'auto') this.updatePid(dt);
    else {
      this.p = 0;
      this.i = 0;
      this.d = 0;
    }

    // Slew-rate limit: the servo cannot teleport the beam.
    const maxDelta = MAX_ANGLE_RATE * dt;
    this.theta += clamp(this.thetaTarget - this.theta, -maxDelta, maxDelta);
    this.theta = clamp(this.theta, -MAX_ANGLE, MAX_ANGLE);

    const xddot = ROLLING_FACTOR * GRAVITY * Math.sin(this.theta) - DAMPING * this.v;
    this.v += xddot * dt;
    this.x += this.v * dt;

    if (Math.abs(this.x) > HALF_BEAM) {
      this.ballFell = true;
      this.onBallFell?.();
    }
  }

  private updatePid(dt: number): void {
    const error = this.setpoint - this.x;
    this.p = this.kp * error;

    if (this.ki !== 0) {
      this.integral += error * dt;
      const integralLimit = INTEGRAL_OUTPUT_LIMIT / Math.abs(this.ki);
      this.integral = clamp(this.integral, -integralLimit, integralLimit);
    } else {
      this.integral = 0;
    }
    this.i = clamp(this.ki * this.integral, -INTEGRAL_OUTPUT_LIMIT, INTEGRAL_OUTPUT_LIMIT);

    // Derivative on measurement, low-pass filtered: no kick on setpoint jumps.
    const rawDerivative = (this.x - this.prevX) / dt;
    const alpha = dt / (dt + DERIVATIVE_FILTER_TAU);
    this.filteredDerivative += alpha * (rawDerivative - this.filteredDerivative);
    this.prevX = this.x;
    this.d = -this.kd * this.filteredDerivative;

    this.thetaTarget = clamp(this.p + this.i + this.d, -MAX_ANGLE, MAX_ANGLE);
  }
}