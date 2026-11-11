import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nextRandom } from '../sim/bike.ts';
import type { SimEvent } from '../sim/types.ts';
import type { EventDef, EventState } from './schema.ts';
import { initEventState, nextEvent } from './scheduler.ts';

function def(id: string, trigger: EventDef['trigger'], weight = 1, maxPerTrip = 2): EventDef {
  return {
    id,
    trigger,
    weight,
    maxPerTrip,
    choices: [
      { id: 'continue', effects: [] },
      { id: 'rest', effects: [{ type: 'wait', minutes: 5, activity: 'resting' }] },
    ],
  };
}

const flat = def('flat', { kind: 'fault', fault: 'flatTyre' });
const chain = def('chain', { kind: 'fault', fault: 'brokenChain' });
const rain = def('rain', { kind: 'rainStart' });
const fog = def('fog', { kind: 'fogZone' });
const light = def('light', { kind: 'random' }, 1);
const heavy = def('heavy', { kind: 'random' }, 3);
const defs: readonly EventDef[] = [light, fog, rain, flat, chain, heavy];

function state(overrides: Partial<EventState> = {}): EventState {
  return { rngSeed: 42, lastEventM: 0, counts: {}, fogSeen: false, ...overrides };
}

function context(overrides: Partial<Parameters<typeof nextEvent>[1]> = {}) {
  return {
    prevDistM: 5000,
    nextDistM: 6000,
    weather: { raining: false, fog: false },
    prevWeather: { raining: false, fog: false },
    simEvents: [] as SimEvent[],
    fogZone: false,
    ...overrides,
  };
}

function expectTriggered(
  result: ReturnType<typeof nextEvent>,
  before: EventState,
  event: EventDef,
  nextDistM: number,
  rngSeed = before.rngSeed,
) {
  if (result.event === undefined) throw new Error(`Expected event ${event.id}`);
  expect(result.event).toEqual(event);
  expect(result.eventState).toEqual({
    ...before,
    rngSeed,
    lastEventM: nextDistM,
    counts: { ...before.counts, [event.id]: (before.counts[event.id] ?? 0) + 1 },
    fogSeen: before.fogSeen || event.trigger.kind === 'fogZone',
  });
}

describe('initEventState', () => {
  it.each([
    { seed: 0, rngSeed: 668265263 },
    { seed: 42, rngSeed: 668265221 },
    { seed: 0xffffffff, rngSeed: 3626702032 },
  ])('mixes seed $seed into a fresh event state', ({ seed, rngSeed }) => {
    // XOR with 0x27d4eb2f, then unsigned uint32; lastEventM=0 means first random at km 5.
    expect(initEventState(seed)).toEqual({ rngSeed, lastEventM: 0, counts: {}, fogSeen: false });
    expect(rngSeed).toBe((seed ^ 0x27d4eb2f) >>> 0);
  });

  it('returns independent counts for repeated initialization', () => {
    const first = initEventState(42);
    first.counts.light = 1;
    expect(initEventState(42).counts).toEqual({});
  });

  it('allows the first random exactly at km 5, but not before', () => {
    const es = initEventState(42);
    const early = nextEvent(es, context({ prevDistM: 0, nextDistM: 4999 }), [light], 1);
    expect(early.event).toBeUndefined();
    expect(early.eventState).toEqual(es);
    const result = nextEvent(es, context({ prevDistM: 4000, nextDistM: 5000 }), [light], 1);
    expectTriggered(result, es, light, 5000, 36429551);
  });
});

describe('nextEvent priority triggers', () => {
  it('handles flatTyre inside cooldown without drawing RNG', () => {
    const es = state({ lastEventM: 5999, counts: { flat: 1, light: 1 } });
    const result = nextEvent(
      es,
      context({ simEvents: [{ type: 'breakdown', fault: 'flatTyre' }] }),
      defs,
      1,
    );
    expectTriggered(result, es, flat, 6000);
  });

  it.each([
    { first: 'brokenChain' as const, second: 'flatTyre' as const, expected: chain },
    { first: 'flatTyre' as const, second: 'brokenChain' as const, expected: flat },
  ])(
    'uses first breakdown $first in simEvents, regardless of defs order',
    ({ first, second, expected }) => {
      const es = state();
      const result = nextEvent(
        es,
        context({
          simEvents: [
            { type: 'outOfFuel' },
            { type: 'breakdown', fault: first },
            { type: 'breakdown', fault: second },
          ],
        }),
        defs,
        1,
      );
      expectTriggered(result, es, expected, 6000);
    },
  );

  it.each([
    { prev: false, current: true, fires: true },
    { prev: true, current: true, fires: false },
    { prev: true, current: false, fires: false },
    { prev: false, current: false, fires: false },
  ])('rain transition $prev -> $current', ({ prev, current, fires }) => {
    const es = state({ lastEventM: 5999 });
    const result = nextEvent(
      es,
      context({
        prevWeather: { raining: prev, fog: false },
        weather: { raining: current, fog: false },
      }),
      defs,
      1,
    );
    if (fires) expectTriggered(result, es, rain, 6000);
    else {
      expect(result.event).toBeUndefined();
      expect(result.eventState).toEqual(es);
    }
  });

  it.each([
    { hasFog: true, fogZone: true, fogSeen: false, fires: true },
    { hasFog: false, fogZone: true, fogSeen: false, fires: false },
    { hasFog: true, fogZone: false, fogSeen: false, fires: false },
    { hasFog: true, fogZone: true, fogSeen: true, fires: false },
  ])(
    'fog requires all guards: $hasFog/$fogZone/$fogSeen',
    ({ hasFog, fogZone, fogSeen, fires }) => {
      const es = state({ lastEventM: 5999, fogSeen });
      const result = nextEvent(
        es,
        context({ weather: { raining: false, fog: hasFog }, fogZone }),
        defs,
        1,
      );
      if (fires) expectTriggered(result, es, fog, 6000);
      else {
        expect(result.event).toBeUndefined();
        expect(result.eventState).toEqual(es);
      }
    },
  );

  it('does not repeat fog after leaving and reentering the zone', () => {
    const es = state();
    const ctx = context({ weather: { raining: false, fog: true }, fogZone: true });
    const first = nextEvent(es, ctx, [fog], 0);
    expectTriggered(first, es, fog, 6000);
    const outside = nextEvent(first.eventState, context({ nextDistM: 6100 }), [fog], 0);
    const again = nextEvent(
      outside.eventState,
      { ...ctx, prevDistM: 6100, nextDistM: 6200 },
      [fog],
      0,
    );
    expect(again.event).toBeUndefined();
    expect(again.eventState).toEqual(first.eventState);
  });

  it.each([
    { fault: true, raining: true, hasFog: true, expected: flat },
    { fault: false, raining: true, hasFog: true, expected: rain },
    { fault: false, raining: false, hasFog: true, expected: fog },
    { fault: false, raining: false, hasFog: false, expected: heavy },
  ])('selects $expected.id over all lower priorities', ({ fault, raining, hasFog, expected }) => {
    const es = state();
    const result = nextEvent(
      es,
      context({
        weather: { raining, fog: hasFog },
        fogZone: true,
        simEvents: fault ? [{ type: 'breakdown', fault: 'flatTyre' }] : [],
      }),
      defs,
      1,
    );
    expectTriggered(result, es, expected, 6000, expected === heavy ? 3663131668 : 42);
  });
});

describe('nextEvent random', () => {
  it.each([0, 4999, 4999.999])('does not draw RNG at cooldown distance %s m', (distance) => {
    const es = state({ lastEventM: 1000 });
    const result = nextEvent(es, context({ prevDistM: 1000, nextDistM: 1000 + distance }), defs, 1);
    expect(result.event).toBeUndefined();
    expect(result.eventState).toEqual(es);
  });

  it('draws only the hit/miss number at rate zero and never fires', () => {
    const es = state();
    const result = nextEvent(es, context(), defs, 0);
    expect(result.event).toBeUndefined();
    expect(result.eventState).toEqual({ ...es, rngSeed: 1831565855 });
  });

  it.each([1000, 2000])('always hits at rate one over %s m and selects by weight', (distance) => {
    const es = state({ counts: { heavy: 1, unrelated: 4 } });
    const result = nextEvent(es, context({ prevDistM: 6000 - distance }), defs, 1);
    // mulberry32 from 42: seed += 0x6d2b79f5 per draw, output uint32 / 2^32.
    // r1=.6011037519201636 < p=1; r2=.44829055899754167.
    // Weights [1,3], total=4: r2*4=1.7931622359901667 falls in heavy's [1,4).
    const r1 = nextRandom(42);
    const r2 = nextRandom(r1.seed);
    expect(r1).toEqual({ seed: 1831565855, value: 0.6011037519201636 });
    expect(r2).toEqual({ seed: 3663131668, value: 0.44829055899754167 });
    expectTriggered(result, es, heavy, 6000, 3663131668);
  });

  it.each([
    { distance: 500, rate: 0.75, p: 0.5, hits: false },
    { distance: 500, rate: 0.9, p: 0.6837722339831621, hits: true },
    { distance: 2000, rate: 0.4, p: 0.64, hits: true },
    { distance: 0, rate: 1, p: 0, hits: false },
  ])('uses km probability for distance $distance and rate $rate', ({ distance, rate, p, hits }) => {
    const es = state();
    const result = nextEvent(es, context({ prevDistM: 6000 - distance }), [light], rate);
    // p=1-(1-rate)^(distance/1000), compared to pinned r1=.6011037519201636.
    expect(1 - (1 - rate) ** (distance / 1000)).toBeCloseTo(p, 15);
    if (hits) expectTriggered(result, es, light, 6000, 3663131668);
    else {
      expect(result.event).toBeUndefined();
      expect(result.eventState).toEqual({ ...es, rngSeed: 1831565855 });
    }
  });

  it('filters exhausted and zero-limit random events before weighting', () => {
    const zero = def('zero', { kind: 'random' }, 1000, 0);
    const es = state({ counts: { heavy: 2 } });
    const result = nextEvent(es, context(), [heavy, zero, light], 1);
    expectTriggered(result, es, light, 6000, 3663131668);
  });

  it('does not select a zero-weight event', () => {
    const zero = def('zero', { kind: 'random' }, 0);
    const es = state();
    expectTriggered(nextEvent(es, context(), [zero, light], 1), es, light, 6000, 3663131668);
  });

  it.each([
    { name: 'empty defs', pool: [] },
    { name: 'only nonrandom defs', pool: [flat, rain, fog] },
    { name: 'all random exhausted', pool: [light, heavy] },
  ])('consumes only hit/miss RNG with $name even on a hit', ({ pool }) => {
    const es = state({ counts: { light: 2, heavy: 2 } });
    const result = nextEvent(es, context(), pool, 1);
    expect(result.event).toBeUndefined();
    expect(result.eventState).toEqual({ ...es, rngSeed: 1831565855 });
  });

  it.each(['hit', 'miss', 'fault'] as const)(
    'is deterministic and does not mutate inputs on %s',
    (path) => {
      const es = state({ counts: { unrelated: 3 } });
      const ctx = context({
        simEvents: path === 'fault' ? [{ type: 'breakdown', fault: 'flatTyre' }] : [],
      });
      const localDefs = defs.map((event) =>
        def(event.id, { ...event.trigger }, event.weight, event.maxPerTrip),
      );
      const snapshot = JSON.stringify({ es, ctx, defs: localDefs });
      const rate = path === 'miss' ? 0 : 1;
      const first = nextEvent(es, ctx, localDefs, rate);
      expect(JSON.stringify({ es, ctx, defs: localDefs })).toBe(snapshot);
      expect(nextEvent(es, ctx, localDefs, rate)).toEqual(first);
      // Mutating the returned counts must not affect the original state either.
      first.eventState.counts.unrelated = 99;
      expect(es.counts).toEqual({ unrelated: 3 });
    },
  );
});

describe('nextEvent properties', () => {
  const trip = fc.record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    distances: fc.array(fc.integer({ min: 0, max: 8000 }), { minLength: 20, maxLength: 80 }),
    rate: fc.constantFrom(0.1, 0.5, 1),
  });

  it('keeps consecutive random events at least 5000 m apart', () => {
    fc.assert(
      fc.property(trip, ({ seed, distances, rate }) => {
        const unlimited = def('random', { kind: 'random' }, 1, 1000);
        let es = state({ rngSeed: seed });
        let distM = 0;
        let lastRandomM = 0;
        for (const distance of distances) {
          const nextDistM = distM + distance;
          const result = nextEvent(es, context({ prevDistM: distM, nextDistM }), [unlimited], rate);
          if (result.event !== undefined) {
            expect(result.event.id).toBe('random');
            expect(nextDistM - lastRandomM).toBeGreaterThanOrEqual(5000);
            expect(result.eventState.lastEventM).toBe(nextDistM);
            lastRandomM = nextDistM;
          }
          es = result.eventState;
          distM = nextDistM;
        }
      }),
      { seed: 20261111, numRuns: 100 },
    );
  });

  it('never exceeds maxPerTrip and counts exactly the emitted events', () => {
    fc.assert(
      fc.property(trip, fc.integer({ min: 0, max: 4 }), ({ seed, distances, rate }, max) => {
        const pool = [
          def('a', { kind: 'random' }, 1, max),
          def('b', { kind: 'random' }, 3, max + 1),
        ];
        let es = state({ rngSeed: seed });
        let distM = 0;
        const emitted: Record<string, number> = {};
        for (const distance of distances) {
          const nextDistM = distM + distance;
          const result = nextEvent(es, context({ prevDistM: distM, nextDistM }), pool, rate);
          if (result.event !== undefined) {
            const selected = pool.find((entry) => entry.id === result.event?.id);
            if (selected === undefined) throw new Error('Unexpected event');
            expect(emitted[selected.id] ?? 0).toBeLessThan(selected.maxPerTrip);
            emitted[selected.id] = (emitted[selected.id] ?? 0) + 1;
          }
          expect(result.eventState.counts).toEqual(emitted);
          for (const event of pool) {
            expect(result.eventState.counts[event.id] ?? 0).toBeLessThanOrEqual(event.maxPerTrip);
          }
          es = result.eventState;
          distM = nextDistM;
        }
      }),
      { seed: 20261111, numRuns: 100 },
    );
  });
});
