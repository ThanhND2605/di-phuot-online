import { describe, expect, it } from 'vitest';
import {
  LOOK_HOLD_S,
  LOOK_PITCH_MAX_RAD,
  LOOK_PITCH_MIN_RAD,
  lookAhead,
  stepLook,
  type LookInputFrame,
  type LookState,
} from './look-around';

const idle: LookInputFrame = { dragXPx: 0, dragYPx: 0, keyYaw: 0, held: false };
function run(state: LookState, input: LookInputFrame, speedMps: number, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++)
    state = stepLook(state, input, speedMps, 1 / 60);
  return state;
}

describe('stepLook', () => {
  it('starts straight ahead and stays there without input', () => {
    expect(run(lookAhead(), idle, 10, 5)).toMatchObject({ yawRad: 0, pitchRad: 0 });
  });

  it('turns right for a rightward drag or the right key, left for the opposite', () => {
    const drag = stepLook(lookAhead(), { ...idle, dragXPx: 100, held: true }, 0, 1 / 60);
    expect(drag.yawRad).toBeCloseTo(0.6, 6);
    expect(stepLook(lookAhead(), { ...idle, dragXPx: -100, held: true }, 0, 1 / 60).yawRad).toBe(
      -drag.yawRad,
    );
    expect(run(lookAhead(), { ...idle, keyYaw: 1 }, 0, 0.5).yawRad).toBeCloseTo(0.8, 6);
    expect(run(lookAhead(), { ...idle, keyYaw: -1 }, 0, 0.5).yawRad).toBeCloseTo(-0.8, 6);
  });

  it('pitches down for a downward drag at half the yaw rate', () => {
    const down = stepLook(lookAhead(), { ...idle, dragYPx: 100, held: true }, 0, 1 / 60);
    expect(down.pitchRad).toBeCloseTo(0.3, 6);
    expect(down.yawRad).toBe(0);
  });

  it('clamps pitch to its limits and wraps yaw to (−π, π]', () => {
    const down = stepLook(lookAhead(), { ...idle, dragYPx: 10_000, held: true }, 0, 1 / 60);
    expect(down.pitchRad).toBe(LOOK_PITCH_MAX_RAD);
    const up = stepLook(lookAhead(), { ...idle, dragYPx: -10_000, held: true }, 0, 1 / 60);
    expect(up.pitchRad).toBe(LOOK_PITCH_MIN_RAD);
    // 3.6 rad is past π, so the view wraps round to the left side.
    const wrapped = stepLook(lookAhead(), { ...idle, dragXPx: 600, held: true }, 0, 1 / 60);
    expect(wrapped.yawRad).toBeCloseTo(3.6 - 2 * Math.PI, 6);
  });

  it('keeps the view while parked, however long the rider waits', () => {
    const looking = { yawRad: 1.2, pitchRad: 0.4, idleS: 0 };
    expect(run(looking, idle, 0, 30)).toMatchObject({ yawRad: 1.2, pitchRad: 0.4 });
  });

  it('holds the view briefly after release while moving, then returns behind the bike', () => {
    const looking = { yawRad: 1.2, pitchRad: 0.4, idleS: 0 };
    const held = run(looking, idle, 10, LOOK_HOLD_S - 0.1);
    expect(held).toMatchObject({ yawRad: 1.2, pitchRad: 0.4 });
    const returning = run(looking, idle, 10, LOOK_HOLD_S + 0.3);
    expect(returning.yawRad).toBeGreaterThan(0);
    expect(returning.yawRad).toBeLessThan(1.2);
    expect(run(looking, idle, 10, 8)).toMatchObject({ yawRad: 0, pitchRad: 0 });
  });

  it('does not return while the pointer or a look key is held', () => {
    const looking = { yawRad: 1.2, pitchRad: 0.4, idleS: 5 };
    expect(run(looking, { ...idle, held: true }, 10, 5)).toMatchObject({
      yawRad: 1.2,
      pitchRad: 0.4,
      idleS: 0,
    });
  });

  it('returns from a left view the short way, never passing through the rear', () => {
    let state: LookState = { yawRad: -3, pitchRad: 0, idleS: LOOK_HOLD_S };
    let previous = state.yawRad;
    for (let i = 0; i < 600; i++) {
      state = stepLook(state, idle, 10, 1 / 60);
      expect(state.yawRad).toBeGreaterThanOrEqual(previous);
      expect(state.yawRad).toBeLessThanOrEqual(0);
      previous = state.yawRad;
    }
    expect(state.yawRad).toBe(0);
  });
});
