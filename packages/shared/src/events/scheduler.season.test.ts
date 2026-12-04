import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SEASON_IDS, type SeasonId } from '../season/season.ts';
import type { EventDef } from './schema.ts';
import { initEventState, nextEvent } from './scheduler.ts';

// Structural fixtures keep these tests typecheckable before EventDef gains seasons.
type SeasonalEvent = EventDef & { seasons?: SeasonId[] };
type Context = Parameters<typeof nextEvent>[1];

function event(
  id: string,
  seasons?: SeasonId[],
  trigger: EventDef['trigger'] = { kind: 'random' },
  weight = 1,
): SeasonalEvent {
  return {
    id,
    trigger,
    weight,
    maxPerTrip: 1,
    choices: [
      { id: 'join', effects: [] },
      { id: 'pass', effects: [] },
    ],
    ...(seasons === undefined ? {} : { seasons }),
  };
}

function context(overrides: Partial<Context> = {}): Context {
  return {
    prevDistM: 5000,
    nextDistM: 6000,
    weather: { raining: false, fog: false },
    prevWeather: { raining: false, fog: false },
    simEvents: [],
    fogZone: false,
    ...overrides,
  };
}

function emitted(result: ReturnType<typeof nextEvent>): EventDef {
  if (result.event === undefined) throw new Error('Expected an eligible event');
  return result.event;
}

const seedArb = fc.integer({ min: 0, max: 0xffffffff });
const seasonArb = fc.constantFrom(...SEASON_IDS);
const propertyOptions = { seed: 20261204, numRuns: 100 };

describe('T21-S3 scheduler seasons acceptance', () => {
  it('preserves complete results for legacy pools with every season and identical inputs', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 0, max: 8000 }),
        fc.constantFrom(0, 0.1, 0.5, 1),
        (seed, weights, distance, rate) => {
          const pool = weights.map((weight, i) =>
            event(`legacy-${i}`, undefined, undefined, weight),
          );
          const ctx = context({ prevDistM: 0, nextDistM: distance });
          const state = initEventState(seed);
          const baseline = nextEvent(state, ctx, pool, rate);
          for (const seasonId of SEASON_IDS) {
            expect(nextEvent(state, { ...ctx, seasonId }, pool, rate)).toEqual(baseline);
          }
        },
      ),
      propertyOptions,
    );
  });

  it('never emits a seasonal event outside the current season', () => {
    fc.assert(
      fc.property(seedArb, seasonArb, (seed, seasonId) => {
        const pool = SEASON_IDS.map((id) => event(`season-${id}`, [id]));
        pool.push(event('legacy'));
        const selected = emitted(nextEvent(initEventState(seed), context({ seasonId }), pool, 1));
        const definition = pool.find(({ id }) => id === selected.id);
        if (definition === undefined) throw new Error('Selected event is missing from the pool');
        if (definition.seasons !== undefined) expect(definition.seasons).toContain(seasonId);
      }),
      propertyOptions,
    );
  });

  it('filters before weighted selection, preserving selection and RNG of the eligible pool', () => {
    fc.assert(
      fc.property(seedArb, seasonArb, (seed, seasonId) => {
        const allowed = [
          event('legacy', undefined, undefined, 2),
          event('matching', [seasonId], undefined, 3),
        ];
        const excluded = SEASON_IDS.filter((id) => id !== seasonId).map((id) =>
          event(`excluded-${id}`, [id], undefined, 100),
        );
        const state = initEventState(seed);
        const ctx = context({ seasonId });
        expect(nextEvent(state, ctx, [...excluded, ...allowed], 1)).toEqual(
          nextEvent(state, ctx, allowed, 1),
        );
      }),
      propertyOptions,
    );
  });

  it('selects a lone hoa-dao event across seeds in its season', () => {
    const pool = [event('blossom', ['hoa-dao'])];
    const selected = Array.from({ length: 64 }, (_, seed) =>
      nextEvent(initEventState(seed), context({ seasonId: 'hoa-dao' }), pool, 0.5),
    );
    expect(selected.some((result) => result.event?.id === 'blossom')).toBe(true);
  });

  it.each(['tam-giac-mach', 'hoa-cai'] as const)(
    'allows a multi-season event in each listed season: %s',
    (seasonId) => {
      const pool = [event('flowers', ['tam-giac-mach', 'hoa-cai'])];
      expect(emitted(nextEvent(initEventState(42), context({ seasonId }), pool, 1)).id).toBe(
        'flowers',
      );
    },
  );

  it.each([
    { label: 'another season', ctx: context({ seasonId: 'nuoc-do' }) },
    { label: 'missing season', ctx: context() },
  ])('never selects a lone seasonal event with $label', ({ ctx }) => {
    const pool = [event('blossom', ['hoa-dao'])];
    fc.assert(
      fc.property(seedArb, (seed) => {
        expect(nextEvent(initEventState(seed), ctx, pool, 1).event).toBeUndefined();
      }),
      propertyOptions,
    );
  });

  it('enforces maxPerTrip for matching seasonal events before weighting', () => {
    const blossom = event('blossom', ['hoa-dao']);
    const pool = [blossom, event('legacy')];
    const ctx = context({ seasonId: 'hoa-dao' });
    const first = nextEvent(initEventState(42), ctx, [blossom], 1);
    expect(emitted(first).id).toBe(blossom.id);
    const second = nextEvent(
      first.eventState,
      { ...ctx, prevDistM: 10000, nextDistM: 11000 },
      pool,
      1,
    );
    expect(emitted(second).id).toBe('legacy');
    expect(second.eventState.counts).toEqual({ blossom: 1, legacy: 1 });
    expect(
      nextEvent(second.eventState, { ...ctx, prevDistM: 15000, nextDistM: 16000 }, pool, 1).event,
    ).toBeUndefined();
  });

  it.each([
    { fault: true, rain: true, fog: true, expected: 'fault' },
    { fault: false, rain: true, fog: true, expected: 'rain' },
    { fault: false, rain: false, fog: true, expected: 'fog' },
  ])('keeps fault/rain/fog priority: $expected', ({ fault, rain, fog, expected }) => {
    const pool = [
      event('random', ['hoa-dao']),
      event('fog', ['hoa-dao'], { kind: 'fogZone' }),
      event('rain', ['hoa-dao'], { kind: 'rainStart' }),
      event('fault', ['hoa-dao'], { kind: 'fault', fault: 'flatTyre' }),
    ];
    const state = { ...initEventState(42), lastEventM: 5999 };
    const result = nextEvent(
      state,
      context({
        seasonId: 'hoa-dao',
        simEvents: fault ? [{ type: 'breakdown', fault: 'flatTyre' }] : [],
        weather: { raining: rain, fog },
        fogZone: true,
      }),
      pool,
      1,
    );
    expect(emitted(result).id).toBe(expected);
    expect(result.eventState.rngSeed).toBe(state.rngSeed);
    expect(result.eventState.counts).toEqual({ [expected]: 1 });
    expect(result.eventState.fogSeen).toBe(expected === 'fog');
  });

  it('filters out-of-season priority triggers before falling back to a legacy random event', () => {
    const pool = [
      event('fault', ['hoa-dao'], { kind: 'fault', fault: 'flatTyre' }),
      event('rain', ['hoa-dao'], { kind: 'rainStart' }),
      event('fog', ['hoa-dao'], { kind: 'fogZone' }),
      event('legacy'),
    ];
    const result = nextEvent(
      initEventState(42),
      context({
        seasonId: 'nuoc-do',
        simEvents: [{ type: 'breakdown', fault: 'flatTyre' }],
        weather: { raining: true, fog: true },
        fogZone: true,
      }),
      pool,
      1,
    );
    expect(emitted(result).id).toBe('legacy');
    expect(result.eventState.counts).toEqual({ legacy: 1 });
    expect(result.eventState.fogSeen).toBe(false);
  });
});
