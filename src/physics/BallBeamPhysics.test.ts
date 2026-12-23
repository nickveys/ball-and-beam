import { describe, expect, it } from 'vitest';
import {
  BallBeamPhysics,
  FIXED_DT,
  INTEGRAL_OUTPUT_LIMIT,
  MAX_ANGLE,
  MAX_ANGLE_RATE,
  SETPOINT_LIMIT,
} from './BallBeamPhysics';

function simulate(physics: BallBeamPhysics, seconds: number): void {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) physics.step(FIXED_DT);
}

describe('BallBeamPhysics', () => {
  it('starts at rest at the centre with default gains', () => {
    const physics = new BallBeamPhysics();
    expect(physics.x).toBe(0);
    expect(physics.v).toBe(0);
    expect(physics.theta).toBe(0);
    expect(physics.ballFell).toBe(false);
    expect(physics.kp).toBe(1.2);
    expect(physics.ki).toBe(0.15);
    expect(physics.kd).toBe(0.8);
  });

  it('converges to a positive setpoint and settles', () => {
    const physics = new BallBeamPhysics();
    physics.setSetpoint(0.2);
    simulate(physics, 6);
    expect(Math.abs(physics.x - 0.2)).toBeLessThan(0.02);
    expect(Math.abs(physics.v)).toBeLessThan(0.05);
  });

  it('recovers from an initial offset back to the centre setpoint', () => {
    const physics = new BallBeamPhysics();
    physics.resetBall(0.3);
    simulate(physics, 6);
    expect(Math.abs(physics.x)).toBeLessThan(0.02);
    expect(Math.abs(physics.v)).toBeLessThan(0.05);
  });

  it('tilts the beam toward a ball left of the setpoint', () => {
    const physics = new BallBeamPhysics();
    physics.setSetpoint(0.2);
    simulate(physics, 0.1);
    expect(physics.theta).toBeGreaterThan(0);
  });

  it('clamps the setpoint to ±0.4 m', () => {
    const physics = new BallBeamPhysics();
    physics.setSetpoint(1);
    expect(physics.setpoint).toBe(SETPOINT_LIMIT);
    physics.setSetpoint(-1);
    expect(physics.setpoint).toBe(-SETPOINT_LIMIT);
  });

  it('clamps the beam angle and respects the servo slew rate', () => {
    const physics = new BallBeamPhysics();
    physics.setGains({ kp: 10, ki: 0, kd: 0 });
    physics.setSetpoint(0.4);
    simulate(physics, 2);
    expect(Math.abs(physics.theta)).toBeLessThanOrEqual(MAX_ANGLE);

    const manual = new BallBeamPhysics();
    manual.setMode('manual');
    manual.setManualAngle(MAX_ANGLE);
    manual.step(FIXED_DT);
    expect(manual.theta).toBeLessThanOrEqual(MAX_ANGLE_RATE * FIXED_DT + 1e-9);
  });

  it('clamps the integral contribution (anti-windup)', () => {
    const physics = new BallBeamPhysics();
    physics.setGains({ kp: 0, ki: 5, kd: 0 });
    physics.setSetpoint(0.4);
    simulate(physics, 10);
    expect(Math.abs(physics.getTelemetry().i)).toBeLessThanOrEqual(
      INTEGRAL_OUTPUT_LIMIT + 1e-9,
    );
    expect(Math.abs(physics.theta)).toBeLessThanOrEqual(MAX_ANGLE);
  });

  it('applies a velocity impulse on nudge', () => {
    const physics = new BallBeamPhysics();
    physics.nudge(0.5);
    expect(physics.v).toBe(0.5);
    physics.nudge(-0.2);
    expect(physics.v).toBeCloseTo(0.3);
  });

  it('detects when the ball rolls off the beam', () => {
    const physics = new BallBeamPhysics();
    physics.resetBall(0.49);
    physics.nudge(1);
    simulate(physics, 1);
    expect(physics.ballFell).toBe(true);
  });

  it('resetBall clears state, integral, and the ball-fell flag', () => {
    const physics = new BallBeamPhysics();
    physics.resetBall(0.49);
    physics.nudge(1);
    simulate(physics, 1);
    expect(physics.ballFell).toBe(true);

    physics.resetBall(0.1);
    expect(physics.ballFell).toBe(false);
    expect(physics.x).toBe(0.1);
    expect(physics.v).toBe(0);
    expect(physics.getTelemetry().integral).toBe(0);
  });
});