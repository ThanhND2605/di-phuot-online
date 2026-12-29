import fc from 'fast-check';
import { expect, it } from 'vitest';
import type { SimEvent } from '../sim/types.ts';
import type { EventDef } from './schema.ts';
import { initEventState, nextEvent } from './scheduler.ts';

const choices: EventDef['choices'] = [
  { id: 'visit', effects: [{ type: 'hydration', delta: 5 }] },
  { id: 'pass', effects: [] },
];
const random = { kind: 'random' } as const;
const defs: EventDef[] = [
  { id: 'corn', trigger: random, weight: 3, maxPerTrip: 2, roadside: true, choices },
  { id: 'tea', trigger: random, weight: 2, maxPerTrip: 2, roadside: true, choices },
  { id: 'goats', trigger: random, weight: 2, maxPerTrip: 2, choices },
  { id: 'lost', trigger: random, weight: 1, maxPerTrip: 1, choices },
  { id: 'flat', trigger: { kind: 'fault', fault: 'flatTyre' }, weight: 1, maxPerTrip: 1, choices },
  { id: 'rain', trigger: { kind: 'rainStart' }, weight: 1, maxPerTrip: 1, choices },
  { id: 'fog', trigger: { kind: 'fogZone' }, weight: 1, maxPerTrip: 1, choices },
];
const allPopUp = defs.map((def) => ({ ...def, roadside: undefined }));

it('never pops up what stands by the road, and brings the rest neither more nor less often', () => {
  let silent = 0;
  let shown = 0;
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      fc.array(
        fc.record({
          stepM: fc.integer({ min: 0, max: 9000 }),
          raining: fc.boolean(),
          fogZone: fc.boolean(),
          flat: fc.boolean(),
        }),
        { minLength: 1, maxLength: 40 },
      ),
      (seed, steps) => {
        let now = initEventState(seed);
        let before = initEventState(seed);
        let distM = 0;
        let prevWeather = { raining: false, fog: true };
        for (const { stepM, raining, fogZone, flat } of steps) {
          const weather = { raining, fog: true };
          const context = {
            prevDistM: distM,
            nextDistM: distM + stepM,
            weather,
            prevWeather,
            simEvents: (flat ? [{ type: 'breakdown', fault: 'flatTyre' }] : []) as SimEvent[],
            fogZone,
          };
          const result = nextEvent(now, context, defs, 1 / 8);
          const old = nextEvent(before, context, allPopUp, 1 / 8);
          expect(result.eventState).toEqual(old.eventState);
          if (old.event?.id === 'corn' || old.event?.id === 'tea') {
            expect(result.event).toBeUndefined();
            silent++;
          } else {
            expect(result.event?.id).toBe(old.event?.id);
            if (old.event) shown++;
          }
          now = result.eventState;
          before = old.eventState;
          prevWeather = weather;
          distM += stepM;
        }
      },
    ),
    { numRuns: 300 },
  );
  expect(silent).toBeGreaterThan(100);
  expect(shown).toBeGreaterThan(100);
});
