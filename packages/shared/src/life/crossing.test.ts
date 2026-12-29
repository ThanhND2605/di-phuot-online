import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CROSSING_NOTICE_M,
  CROSSING_ROAD_HALF_M,
  createCrossing,
  createRoadsideLife,
  crossingAnimals,
  crossingBlocks,
  stepCrossing,
} from '../index.ts';
import type { CrossingState, HerdSpawn } from '../index.ts';
import { fork, lifeRules, straight } from './fixtures.ts';

const herd: HerdSpawn = {
  id: 'dan-1',
  kind: 'goat',
  count: 5,
  segmentId: 'thang',
  distM: 1000,
  side: -1,
  rarity: 0.1,
};
const run = (
  state: CrossingState,
  seconds: number,
  riderAheadM: number,
  options: { horn?: boolean; dtS?: number } = {},
): CrossingState => {
  const dtS = options.dtS ?? 0.1;
  let next = state;
  for (let i = 0; i < Math.round(seconds / dtS); i++) {
    next = stepCrossing(next, { dtS, riderAheadM, horn: options.horn === true && i === 0 });
  }
  return next;
};
/** Seconds until the herd has cleared the road, with the rider waiting 20 m away. */
const secondsToClear = (hornEveryS?: number): number => {
  let state = createCrossing(herd);
  for (let i = 0; i < 1200; i++) {
    const horn = hornEveryS !== undefined && i % Math.round(hornEveryS * 10) === 0;
    state = stepCrossing(state, { dtS: 0.1, riderAheadM: 20, horn });
    if (state.phase === 'done') return i / 10;
  }
  return Infinity;
};

describe('herd placement', () => {
  const life = (network = straight, hasRail = () => false) =>
    createRoadsideLife({
      network,
      rules: lifeRules,
      seed: 3,
      villageAt: () => 0,
      obstacles: [],
      stalls: [],
      hasRail,
    });

  it('offers at most one goat or buffalo herd per chunk, the same for the whole group', () => {
    const spawns = Array.from({ length: 6 }, (_, i) => life().herds('thang', i));
    expect(spawns.flat().length).toBeGreaterThan(0);
    for (const [i, list] of spawns.entries()) {
      expect(list.length).toBeLessThanOrEqual(1);
      expect(life().herds('thang', i)).toEqual(list);
      for (const spawn of list) {
        expect(['goat', 'buffalo']).toContain(spawn.kind);
        expect(spawn.count).toBeGreaterThanOrEqual(3);
        expect(spawn.count).toBeLessThanOrEqual(8);
        expect(spawn.distM).toBeGreaterThanOrEqual(i * 500);
        expect(spawn.distM).toBeLessThan((i + 1) * 500);
      }
    }
  });

  it('never crosses at a rail, within 40 m of a junction, or through a standing person', () => {
    expect(
      Array.from({ length: 6 }, (_, i) => life(straight, () => true).herds('thang', i)).flat(),
    ).toEqual([]);
    for (let seed = 1; seed <= 40; seed++) {
      const source = createRoadsideLife({
        network: fork,
        rules: lifeRules,
        seed,
        villageAt: () => 0,
        obstacles: [],
        stalls: [],
        hasRail: () => false,
      });
      for (let i = 0; i < 4; i++) {
        for (const spawn of source.herds('chinh', i)) {
          expect(Math.abs(spawn.distM - 1000)).toBeGreaterThanOrEqual(40);
          for (const person of source.chunk('chinh', i)) {
            expect(Math.abs(person.distM - spawn.distM)).toBeGreaterThanOrEqual(
              4 + person.radiusM + person.strollM,
            );
          }
        }
      }
    }
  });
});

describe('stepCrossing', () => {
  it('waits on its own verge until a rider comes near', () => {
    const start = createCrossing(herd);
    expect(start.phase).toBe('waiting');
    expect(crossingBlocks(start)).toBe(false);
    const animals = crossingAnimals(start);
    expect(animals).toHaveLength(5);
    for (const animal of animals) expect(animal.lateralM).toBeLessThan(-CROSSING_ROAD_HALF_M);
    expect(run(start, 60, CROSSING_NOTICE_M + 1).phase).toBe('waiting');
    // Already ridden past: nobody is left to watch the crossing.
    expect(run(start, 60, -5).phase).toBe('waiting');
    expect(run(start, 1, CROSSING_NOTICE_M - 1).phase).toBe('crossing');
  });

  it('blocks the road while crossing, then leaves it for good on the other side', () => {
    let state = createCrossing(herd);
    let blocked = 0;
    for (let i = 0; i < 400 && state.phase !== 'done'; i++) {
      state = stepCrossing(state, { dtS: 0.1, riderAheadM: 30, horn: false });
      if (crossingBlocks(state)) blocked++;
    }
    expect(state.phase).toBe('done');
    expect(blocked).toBeGreaterThan(50);
    expect(crossingBlocks(state)).toBe(false);
    for (const animal of crossingAnimals(state)) {
      expect(animal.lateralM).toBeGreaterThan(CROSSING_ROAD_HALF_M);
    }
    expect(run(state, 30, 30, { horn: true })).toEqual(state);
  });

  it('keeps going when the rider backs off, so the herd never freezes on the road', () => {
    const started = run(createCrossing(herd), 3, 50);
    expect(started.phase).toBe('crossing');
    expect(run(started, 40, 900).phase).toBe('done');
  });

  it('clears within 25 s on its own and clearly faster with the horn', () => {
    const calm = secondsToClear();
    expect(calm).toBeGreaterThan(8);
    expect(calm).toBeLessThan(25);
    expect(secondsToClear(3)).toBeLessThan(calm * 0.75);
  });

  it('a horn does not start a herd that has no rider near', () => {
    expect(run(createCrossing(herd), 5, 400, { horn: true }).phase).toBe('waiting');
  });

  it('crosses the same way from either verge', () => {
    const left = run(createCrossing(herd), 6, 30);
    const right = run(createCrossing({ ...herd, side: 1 }), 6, 30);
    expect(crossingAnimals(right).map((a) => -a.lateralM)).toEqual(
      crossingAnimals(left).map((a) => a.lateralM),
    );
  });

  it('keeps animals apart and never turns back, at any frame rate', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(0.016, 0.1, 0.5, 1),
        fc.integer({ min: 3, max: 8 }),
        fc.boolean(),
        (dtS, count, horn) => {
          let state = createCrossing({ ...herd, count });
          let before = crossingAnimals(state);
          let furthestBackM = 0;
          let closestM = Infinity;
          for (let t = 0; t < 40; t += dtS) {
            state = stepCrossing(state, { dtS, riderAheadM: 25, horn });
            const now = crossingAnimals(state);
            // Only remembered here: millions of single expects made this take up to 43 s on CI.
            for (const [i, animal] of now.entries()) {
              furthestBackM = Math.max(furthestBackM, before[i]!.lateralM - animal.lateralM);
              for (const other of now.slice(i + 1)) {
                closestM = Math.min(
                  closestM,
                  Math.hypot(animal.lateralM - other.lateralM, animal.alongM - other.alongM),
                );
              }
            }
            before = now;
          }
          expect(furthestBackM).toBe(0);
          expect(closestM).toBeGreaterThanOrEqual(0.8);
          expect(state.phase).toBe('done');
        },
      ),
      { numRuns: 40 },
    );
  });

  it('rejects a broken step', () => {
    const state = createCrossing(herd);
    for (const dtS of [-0.1, NaN, Infinity]) {
      expect(() => stepCrossing(state, { dtS, riderAheadM: 10, horn: false })).toThrow(RangeError);
    }
    expect(() => stepCrossing(state, { dtS: 0.1, riderAheadM: NaN, horn: false })).toThrow(
      RangeError,
    );
  });
});
