import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { advanceRound, createRound, gradeScore, startRound } from './session.ts';
import {
  THROW_CON_CONFIG,
  createThrowCon,
  moveThrowCon,
  pressThrowCon,
  throwConPower,
  throwConScore,
  throwConThrows,
  throwConTolerance,
  type ThrowConState,
  type ThrowConTarget,
} from './throw-con.ts';

// Contract: three throws. In "aim" the marker starts at throw.startAngle (whole steps from the
// centre, 0 is the centre); left/right move it one step and the action key locks it. In "power" a
// gauge climbs 0 -> 100 -> 0, timed from the locking press, and the action key throws. A throw
// scores one point only when both the angle and the power are within tolerance.
const THROWS = [
  { startAngle: -7, targetPower: 60 },
  { startAngle: 8, targetPower: 35 },
  { startAngle: -6, targetPower: 75 },
] as const satisfies readonly ThrowConTarget[];

const modes = [
  { easy: false, limitMs: 36_000, msPerPower: 20, angle: 1, power: 8 },
  { easy: true, limitMs: 54_000, msPerPower: 40, angle: 2, power: 15 },
] as const;

type Mode = (typeof modes)[number];

const create = (easy: boolean) => createThrowCon({ easy, throws: THROWS });

function aimAt(state: ThrowConState, angle: number, elapsedMs: number): ThrowConState {
  let next = state;
  // A bound turns a broken move into a failure instead of a hung test run.
  for (let steps = 0; next.angle !== angle; steps += 1) {
    if (steps >= 40) throw new Error(`Cannot aim at ${angle}`);
    next = moveThrowCon(next, next.angle < angle ? 1 : -1, elapsedMs);
  }
  return next;
}

/** Aims, locks at atMs and releases when the rising gauge reads exactly `power`. */
function throwWith(
  state: ThrowConState,
  mode: Mode,
  { angle = 0, power, atMs }: { angle?: number; power?: number; atMs: number },
): ThrowConState {
  const target = THROWS[state.throwIndex]!.targetPower;
  const locked = pressThrowCon(aimAt(state, angle, atMs), atMs);
  return pressThrowCon(locked, atMs + (power ?? target) * mode.msPerPower);
}

describe('throw-con round config', () => {
  it('describes three points where only three hits are good', () => {
    expect(THROW_CON_CONFIG).toEqual({
      gameId: 'throw-con',
      durationMs: 36_000,
      easyTimeScale: 1.5,
      passScore: 2,
      goodScore: 3,
      maxScore: 3,
    });
    expect([0, 1, 2, 3].map((score) => gradeScore(THROW_CON_CONFIG, score))).toEqual([
      'low',
      'low',
      'pass',
      'good',
    ]);
  });

  it.each(modes)('fits the shared round limits: easy=$easy', ({ easy, limitMs }) => {
    expect(createRound(THROW_CON_CONFIG, { easy }).limitMs).toBe(limitMs);
  });

  it.each(modes)('allows a wider miss in easy mode: easy=$easy', ({ easy, angle, power }) => {
    expect(throwConTolerance(easy)).toEqual({ angle, power });
  });
});

describe('throw-con throws from a seed', () => {
  it('are three reachable throws that always need aiming, and repeatable', () => {
    const { angle, power } = throwConTolerance(true);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffff_ffff }), (seed) => {
        const throws = throwConThrows(seed);
        expect(throws).toHaveLength(3);
        for (const { startAngle, targetPower } of throws) {
          expect(Number.isInteger(startAngle)).toBe(true);
          expect(Number.isInteger(targetPower)).toBe(true);
          expect(Math.abs(startAngle)).toBeGreaterThan(angle);
          expect(Math.abs(startAngle)).toBeLessThanOrEqual(10);
          expect(targetPower - power).toBeGreaterThan(0);
          expect(targetPower + power).toBeLessThan(100);
        }
        expect(throwConThrows(seed)).toEqual(throws);
      }),
    );
  });

  it('vary across seeds, on both sides of the centre', () => {
    const all = Array.from({ length: 50 }, (_, seed) => throwConThrows(seed));
    expect(new Set(all.map((throws) => JSON.stringify(throws))).size).toBeGreaterThan(10);
    expect(new Set(all.flat().map((entry) => Math.sign(entry.startAngle)))).toEqual(
      new Set([-1, 1]),
    );
  });
});

describe.each(modes)('throw-con throws, easy=$easy', (mode) => {
  const { easy, limitMs, msPerPower } = mode;

  it('starts aiming the first throw off centre with an empty score', () => {
    const start = create(easy);
    expect(start).toMatchObject({ phase: 'aim', throwIndex: 0, angle: -7 });
    expect(throwConScore(start)).toBe(0);
  });

  it('moves the marker one step per press', () => {
    const start = create(easy);
    expect(moveThrowCon(start, 1, 0).angle).toBe(-6);
    expect(moveThrowCon(start, -1, 0).angle).toBe(-8);
    expect(aimAt(start, 0, 0)).toMatchObject({ phase: 'aim', throwIndex: 0, angle: 0 });
  });

  it('only locks the angle on the first press, and ignores moves afterwards', () => {
    const locked = pressThrowCon(aimAt(create(easy), 0, 1000), 1000);
    expect(locked).toMatchObject({ phase: 'power', throwIndex: 0, angle: 0 });
    expect(throwConScore(locked)).toBe(0);
    expect(moveThrowCon(locked, 1, 1000)).toEqual(locked);
    expect(moveThrowCon(locked, -1, 1000)).toEqual(locked);
  });

  it('runs the power gauge up and back down from the locking press', () => {
    const start = create(easy);
    expect(throwConPower(start, 5000)).toBeNull();
    const locked = pressThrowCon(start, 3000);
    for (const [units, power] of [
      [0, 0],
      [1, 1],
      [60, 60],
      [100, 100],
      [140, 60],
      [200, 0],
      [260, 60],
    ] as const) {
      expect(throwConPower(locked, 3000 + units * msPerPower)).toBe(power);
    }
  });

  it('scores when angle and power are both right, then aims the next throw', () => {
    const next = throwWith(create(easy), mode, { atMs: 1000 });
    expect(next).toMatchObject({ phase: 'aim', throwIndex: 1, angle: 8 });
    expect(throwConScore(next)).toBe(1);
    expect(throwConPower(next, 5000)).toBeNull();
  });

  it('also scores on the way back down', () => {
    const locked = pressThrowCon(aimAt(create(easy), 0, 0), 0);
    expect(throwConScore(pressThrowCon(locked, (200 - 60) * msPerPower))).toBe(1);
  });

  it.each([
    { name: 'angle just inside left', angle: -mode.angle, power: 60, score: 1 },
    { name: 'angle just inside right', angle: mode.angle, power: 60, score: 1 },
    { name: 'angle one past left', angle: -mode.angle - 1, power: 60, score: 0 },
    { name: 'angle one past right', angle: mode.angle + 1, power: 60, score: 0 },
    { name: 'power on the low edge', angle: 0, power: 60 - mode.power, score: 1 },
    { name: 'power on the high edge', angle: 0, power: 60 + mode.power, score: 1 },
    { name: 'power one short', angle: 0, power: 60 - mode.power - 1, score: 0 },
    { name: 'power one over', angle: 0, power: 60 + mode.power + 1, score: 0 },
  ])('judges $name as $score and uses the throw up', ({ angle, power, score }) => {
    const next = throwWith(create(easy), mode, { angle, power, atMs: 1000 });
    expect(throwConScore(next)).toBe(score);
    expect(next).toMatchObject({ phase: 'aim', throwIndex: 1 });
  });

  it.each([
    [[true, true, true], 3, 'good'],
    [[false, true, true], 2, 'pass'],
    [[true, false, true], 2, 'pass'],
    [[true, true, false], 2, 'pass'],
    [[false, true, false], 1, 'low'],
    [[false, false, false], 0, 'low'],
  ] as const)('scores throws %j as %i (%s)', (hits, score, grade) => {
    let state = create(easy);
    hits.forEach((hit, i) => {
      state = throwWith(state, mode, { angle: hit ? 0 : 5, atMs: (i + 1) * 4000 });
    });
    expect(state.phase).toBe('done');
    expect(throwConScore(state)).toBe(score);
    const running = startRound(createRound(THROW_CON_CONFIG, { easy }), {
      placeId: 'place',
      clockMin: 600,
    }).state;
    const step = advanceRound(running, { elapsedMs: limitMs, score: throwConScore(state) });
    expect(step.emitted).toMatchObject({ type: 'result', gameId: 'throw-con', grade });
  });

  it('allows exactly three throws', () => {
    let done = create(easy);
    for (const at of [4000, 8000, 12_000]) done = throwWith(done, mode, { atMs: at });
    expect(done.phase).toBe('done');
    expect(throwConPower(done, 20_000)).toBeNull();
    expect(pressThrowCon(done, 20_000)).toEqual(done);
    expect(moveThrowCon(done, 1, 20_000)).toEqual(done);
  });

  it('counts a throw just before the limit but not at or after it', () => {
    let state = throwWith(create(easy), mode, { atMs: 1000 });
    state = throwWith(state, mode, { atMs: 8000 });
    const releaseAfter = THROWS[2].targetPower * msPerPower;
    const lockAt = limitMs - 1 - releaseAfter;
    const locked = pressThrowCon(aimAt(state, 0, lockAt), lockAt);
    expect(throwConScore(pressThrowCon(locked, limitMs - 1))).toBe(3);
    // Same gauge reading one whole up-and-down later, so only the time limit can refuse it.
    for (const late of [limitMs, limitMs - 1 + 200 * msPerPower]) {
      expect(pressThrowCon(locked, late)).toEqual(locked);
    }
  });

  it('accepts no aiming or locking once time is up', () => {
    const start = create(easy);
    expect(moveThrowCon(start, 1, limitMs - 1).angle).toBe(-6);
    expect(moveThrowCon(start, 1, limitMs)).toEqual(start);
    expect(pressThrowCon(start, limitMs)).toEqual(start);
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    const start = create(easy);
    expect(() => moveThrowCon(start, 1, elapsedMs)).toThrow(RangeError);
    expect(() => pressThrowCon(start, elapsedMs)).toThrow(RangeError);
    const locked = pressThrowCon(start, 0);
    expect(() => pressThrowCon(locked, elapsedMs)).toThrow(RangeError);
    expect(() => throwConPower(locked, elapsedMs)).toThrow(RangeError);
  });

  it.each([0, 2, -2, 0.5, Number.NaN])('rejects move direction %s', (direction) => {
    expect(() => moveThrowCon(create(easy), direction as 1 | -1, 0)).toThrow(RangeError);
  });

  it('does not mutate earlier states or the given throws', () => {
    const start = create(easy);
    const locked = pressThrowCon(start, 0);
    const before = JSON.stringify([start, locked, THROWS]);
    moveThrowCon(start, 1, 0);
    pressThrowCon(locked, 60 * msPerPower);
    expect(JSON.stringify([start, locked, THROWS])).toBe(before);
  });

  it('scores exactly the attempts where both angle and power are within tolerance', () => {
    const attempt = fc.record({
      angle: fc.integer({ min: -4, max: 4 }),
      power: fc.integer({ min: 0, max: 100 }),
    });
    fc.assert(
      fc.property(fc.tuple(attempt, attempt, attempt), (attempts) => {
        let state = create(easy);
        attempts.forEach(({ angle, power }, i) => {
          state = throwWith(state, mode, { angle, power, atMs: (i + 1) * 5000 });
        });
        const hits = attempts.filter(
          ({ angle, power }, i) =>
            Math.abs(angle) <= mode.angle && Math.abs(power - THROWS[i]!.targetPower) <= mode.power,
        );
        expect(throwConScore(state)).toBe(hits.length);
      }),
    );
  });

  it('never loses points or scores more than one per finished throw', () => {
    const step = fc.record({
      action: fc.constantFrom('wait', 'left', 'right', 'press'),
      waitMs: fc.integer({ min: 0, max: 4000 }),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 80 }), (steps) => {
        let state = create(easy);
        let elapsedMs = 0;
        for (const { action, waitMs } of steps) {
          elapsedMs += waitMs;
          const next =
            action === 'wait'
              ? state
              : action === 'press'
                ? pressThrowCon(state, elapsedMs)
                : moveThrowCon(state, action === 'left' ? -1 : 1, elapsedMs);
          const gained = throwConScore(next) - throwConScore(state);
          expect(gained === 0 || gained === 1).toBe(true);
          expect(throwConScore(next)).toBeLessThanOrEqual(
            next.phase === 'done' ? THROWS.length : next.throwIndex,
          );
          const power = throwConPower(next, elapsedMs);
          if (next.phase === 'power') {
            expect(power).toBeGreaterThanOrEqual(0);
            expect(power).toBeLessThanOrEqual(100);
          } else expect(power).toBeNull();
          if (state.phase === 'done' || elapsedMs >= limitMs) expect(next).toEqual(state);
          state = next;
        }
      }),
    );
  });
});
