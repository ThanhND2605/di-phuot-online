import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  applyCrash,
  createInitialState,
  INJURY_MAX_STAMINA,
  restBreak,
  stayOvernight,
  stepSim,
} from '@phuot/shared';
import type { DifficultyParams, SimState } from '@phuot/shared';

const difficulty: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
const operation = fc.oneof(
  fc.record({ kind: fc.constant('crash'), impact: fc.integer({ min: 0, max: 80 }) }),
  fc.record({
    kind: fc.constant('step'),
    moving: fc.boolean(),
    steps: fc.integer({ min: 1, max: 10 }),
    realDtS: fc.integer({ min: 0, max: 1200 }),
  }),
  fc.record({ kind: fc.constant('rest'), minutes: fc.integer({ min: 0, max: 600 }) }),
  fc.record({ kind: fc.constant('overnight') }),
);

function expectCap(state: SimState) {
  expect(state.stamina).toBeGreaterThanOrEqual(0);
  expect(state.stamina).toBeLessThanOrEqual(INJURY_MAX_STAMINA[state.injury ?? 'none']);
}

it('T26 keeps stamina within its injury cap after every operation in random sequences', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      fc.array(operation, { minLength: 1, maxLength: 60 }),
      (seed, operations) => {
        let state = createInitialState(difficulty, seed, 6);
        expectCap(state);
        for (const op of operations) {
          switch (op.kind) {
            case 'crash':
              state = applyCrash(state, op.impact, difficulty).state;
              break;
            case 'step':
              for (let i = 0; i < op.steps; i += 1) {
                state = stepSim(
                  state,
                  {
                    realDtS: op.realDtS,
                    distanceM: op.moving ? op.realDtS * 10 : 0,
                    speedKmh: op.moving ? 36 : 0,
                    grade: 0,
                    brake: 0,
                    roadRoughness: 0,
                    raining: false,
                    hasRaincoat: false,
                    loadKg: 0,
                    activity: op.moving ? 'riding' : 'idle',
                  },
                  difficulty,
                ).state;
                expectCap(state);
              }
              break;
            case 'rest':
              state = restBreak(state, op.minutes, difficulty);
              break;
            case 'overnight': {
              const result = stayOvernight(state, 10_000, difficulty);
              if (!result.ok) throw new Error(result.reason);
              state = result.state;
              break;
            }
          }
          expectCap(state);
        }
      },
    ),
    { seed: 26, numRuns: 250 },
  );
});
