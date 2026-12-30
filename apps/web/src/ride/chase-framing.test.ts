import { nextRandom } from '@phuot/shared';
import { describe, expect, it } from 'vitest';
import { CHASE_FRAME, framedPitchRad, type ChaseFraming } from './chase-framing';

const FOV_RAD = (65 * Math.PI) / 180;
const RIDER_HEIGHT_M = 2.88;
const EPSILON = 1e-9;

function straightRoad(grade: number, distanceM: number): ChaseFraming {
  const rearRiseM = Math.max(0, -grade * distanceM);
  return {
    pitchRad: Math.atan2(grade * 9 + 1.15 - 3.2 - rearRiseM, distanceM + 9),
    aboveWheelM: 3.2 + 0.15 + rearRiseM,
    flatDistanceM: distanceM,
    riderHeightM: RIDER_HEIGHT_M,
    fovRad: FOV_RAD,
    weight: 1,
  };
}

// This oracle comes from the two angular inequalities, independently of the implementation.
function limits(input: ChaseFraming) {
  const halfFovTan = Math.tan(input.fovRad / 2);
  return {
    lower:
      Math.atan2(input.riderHeightM - input.aboveWheelM, input.flatDistanceM) -
      Math.atan(CHASE_FRAME.helmetMaxNdc * halfFovTan),
    upper:
      Math.atan2(-input.aboveWheelM, input.flatDistanceM) -
      Math.atan(CHASE_FRAME.wheelMinNdc * halfFovTan),
  };
}

function ndc(input: ChaseFraming, heightM: number, pitchRad: number) {
  const phi = Math.atan2(heightM - input.aboveWheelM, input.flatDistanceM);
  return Math.tan(phi - pitchRad) / Math.tan(input.fovRad / 2);
}

describe('framedPitchRad acceptance contract', () => {
  it('pins the accepted NDC band', () => {
    expect(CHASE_FRAME).toEqual({ wheelMinNdc: -0.72, helmetMaxNdc: 0.25 });
  });

  it.each([6.5, 8])('preserves the exact flat-road pitch at distance %s m', (distanceM) => {
    const input = straightRoad(0, distanceM);
    expect(ndc(input, 0, input.pitchRad)).toBeGreaterThan(CHASE_FRAME.wheelMinNdc);
    expect(ndc(input, RIDER_HEIGHT_M, input.pitchRad)).toBeLessThan(CHASE_FRAME.helmetMaxNdc);
    expect(framedPitchRad(input)).toBe(input.pitchRad);
  });

  it('puts the wheel exactly on the lower boundary on a steep ascent', () => {
    const input = straightRoad(0.6, 6.5);
    expect(ndc(input, 0, input.pitchRad)).toBeLessThan(CHASE_FRAME.wheelMinNdc);
    const pitch = framedPitchRad(input);
    expect(Math.abs(ndc(input, 0, pitch) - CHASE_FRAME.wheelMinNdc)).toBeLessThanOrEqual(EPSILON);
    expect(ndc(input, RIDER_HEIGHT_M, pitch)).toBeLessThanOrEqual(
      CHASE_FRAME.helmetMaxNdc + EPSILON,
    );
  });

  it('puts the helmet exactly on the upper boundary when a steep downward pitch crops it', () => {
    // The current camera raises its boom on descents and does not crop the helmet there.
    // Exercise the pure law with a downward pitch that really violates the upper bound.
    const input = { ...straightRoad(-0.8, 6.5), pitchRad: -1.1 };
    expect(ndc(input, RIDER_HEIGHT_M, input.pitchRad)).toBeGreaterThan(CHASE_FRAME.helmetMaxNdc);
    const pitch = framedPitchRad(input);
    expect(
      Math.abs(ndc(input, RIDER_HEIGHT_M, pitch) - CHASE_FRAME.helmetMaxNdc),
    ).toBeLessThanOrEqual(EPSILON);
    expect(ndc(input, 0, pitch)).toBeGreaterThanOrEqual(CHASE_FRAME.wheelMinNdc - EPSILON);
  });

  it.each([-1.2, 0, 1.2])(
    'uses the exact finite midpoint of incompatible limits, pitch %s',
    (pitchRad) => {
      const input = { ...straightRoad(0, 6.5), aboveWheelM: 1.44, flatDistanceM: 1, pitchRad };
      const { lower, upper } = limits(input);
      expect(lower).toBeGreaterThan(upper);
      const actual = framedPitchRad(input);
      expect(Number.isFinite(actual)).toBe(true);
      expect(actual).toBe((lower + upper) / 2);
    },
  );

  it.each([-1.2, 0, 1.2])('is continuous across the feasibility boundary, pitch %s', (pitchRad) => {
    const input = { ...straightRoad(0, 6.5), aboveWheelM: RIDER_HEIGHT_M / 2, pitchRad };
    const angularBand =
      Math.atan(CHASE_FRAME.helmetMaxNdc * Math.tan(FOV_RAD / 2)) -
      Math.atan(CHASE_FRAME.wheelMinNdc * Math.tan(FOV_RAD / 2));
    // At mid-height the rider subtends 2 atan((height/2)/distance).
    const boundaryM = RIDER_HEIGHT_M / 2 / Math.tan(angularBand / 2);
    const close = { ...input, flatDistanceM: boundaryM - 1e-7 };
    const far = { ...input, flatDistanceM: boundaryM + 1e-7 };
    expect(limits(close).lower).toBeGreaterThan(limits(close).upper);
    expect(limits(far).lower).toBeLessThan(limits(far).upper);
    const boundary = { ...input, flatDistanceM: boundaryM };
    const { lower, upper } = limits(boundary);
    const expected = (lower + upper) / 2;
    const at = framedPitchRad(boundary);
    expect(Number.isFinite(at)).toBe(true);
    expect(Math.abs(at - expected)).toBeLessThanOrEqual(EPSILON);
    expect(Math.abs(framedPitchRad(close) - at)).toBeLessThan(1e-7);
    expect(Math.abs(framedPitchRad(far) - at)).toBeLessThan(1e-7);
  });

  it.each([
    { name: 'ascent', input: straightRoad(0.6, 6.5) },
    { name: 'descent', input: { ...straightRoad(-0.8, 6.5), pitchRad: -1.1 } },
    { name: 'infeasible', input: { ...straightRoad(0, 6.5), aboveWheelM: 1.44, flatDistanceM: 1 } },
  ])('preserves pitch exactly at weight 0 for $name', ({ input }) => {
    expect(framedPitchRad({ ...input, weight: 0 })).toBe(input.pitchRad);
  });

  it.each([
    { name: 'ascent', input: straightRoad(0.6, 6.5) },
    { name: 'descent', input: { ...straightRoad(-0.8, 6.5), pitchRad: -1.1 } },
    { name: 'infeasible', input: { ...straightRoad(0, 6.5), aboveWheelM: 1.44, flatDistanceM: 1 } },
  ])('applies exactly half of the independently calculated correction for $name', ({ input }) => {
    const { lower, upper } = limits(input);
    const full =
      lower > upper ? (lower + upper) / 2 : Math.max(lower, Math.min(upper, input.pitchRad));
    const expected = input.pitchRad + (full - input.pitchRad) * 0.5;
    expect(Math.abs(framedPitchRad({ ...input, weight: 0.5 }) - expected)).toBeLessThanOrEqual(
      EPSILON,
    );
  });
});

// @phuot/web has no fast-check dependency. Include endpoints as well as seeded interior samples.
function propertyInputs() {
  let seed = 0x5eed_cafe;
  const random = () => {
    const draw = nextRandom(seed);
    seed = draw.seed;
    return draw.value;
  };
  const inputs: ChaseFraming[] = [];
  for (const aboveWheelM of [0.5, 12])
    for (const flatDistanceM of [1, 10])
      for (const pitchRad of [-1.2, 1.2])
        inputs.push({ ...straightRoad(0, flatDistanceM), aboveWheelM, pitchRad });
  for (let i = 0; i < 1000; i++)
    inputs.push({
      ...straightRoad(0, 1 + random() * 9),
      aboveWheelM: 0.5 + random() * 11.5,
      pitchRad: -1.2 + random() * 2.4,
    });
  return inputs;
}

describe('framedPitchRad seeded properties (seed 0x5eedcafe)', () => {
  it('keeps both points in the band whenever the limits are compatible', () => {
    const inputs = propertyInputs();
    let feasible = 0;
    let infeasible = 0;
    for (const input of inputs) {
      const { lower, upper } = limits(input);
      if (lower > upper) {
        infeasible++;
        continue;
      }
      feasible++;
      const pitch = framedPitchRad(input);
      expect(Number.isFinite(pitch), JSON.stringify(input)).toBe(true);
      expect(ndc(input, 0, pitch), JSON.stringify(input)).toBeGreaterThanOrEqual(
        CHASE_FRAME.wheelMinNdc - EPSILON,
      );
      expect(ndc(input, RIDER_HEIGHT_M, pitch), JSON.stringify(input)).toBeLessThanOrEqual(
        CHASE_FRAME.helmetMaxNdc + EPSILON,
      );
    }
    expect(feasible).toBeGreaterThan(0);
    expect(infeasible).toBeGreaterThan(0);
  });

  it('never amplifies a small change of input pitch, including incompatible limits', () => {
    for (const input of propertyInputs()) {
      const pitch = framedPitchRad(input);
      for (const delta of [-1e-6, 1e-6]) {
        const shifted = framedPitchRad({ ...input, pitchRad: input.pitchRad + delta });
        expect(Math.abs(shifted - pitch), JSON.stringify(input)).toBeLessThanOrEqual(
          Math.abs(delta) + Number.EPSILON * 8,
        );
      }
    }
  });

  it('is idempotent at full weight, including incompatible limits', () => {
    for (const input of propertyInputs()) {
      const pitch = framedPitchRad(input);
      expect(Number.isFinite(pitch), JSON.stringify(input)).toBe(true);
      expect(framedPitchRad({ ...input, pitchRad: pitch }), JSON.stringify(input)).toBe(pitch);
    }
  });
});
