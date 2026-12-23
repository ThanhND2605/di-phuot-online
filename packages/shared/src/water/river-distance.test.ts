import { describe, expect, it } from 'vitest';
import { createRiverLookup as publicLookup, nextRandom } from '../index.ts';
import type { River, WaterPoint } from './schema.ts';
import { createRiverLookup } from './river-distance.ts';

const point = (x: number, y: number): WaterPoint => ({ x, y, levelM: 300 });
const river = (points: WaterPoint[], widthM = 20, id = 'way/1#0'): River => ({
  id,
  name: '',
  widthM,
  points,
});
const horizontal = river([point(-1000, 0), point(1000, 0)]);

// Independent exhaustive reference: scan every segment, project onto its finite span,
// then subtract that river's own half width before choosing the nearest bank.
function brute(rivers: readonly River[], maxM: number, x: number, y: number): number | null {
  let nearest = Infinity;
  for (const r of rivers) {
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1];
      const b = r.points[i];
      if (a === undefined || b === undefined) throw new Error('Missing segment fixture');
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const projection =
        lengthSquared === 0 ? 0 : ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared;
      const t = Math.min(1, Math.max(0, projection));
      const centerDistance = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
      nearest = Math.min(nearest, Math.max(0, centerDistance - r.widthM / 2));
    }
  }
  return nearest <= maxM ? nearest : null;
}

function compare(actual: number | null, expected: number | null): void {
  if (expected === null) expect(actual).toBeNull();
  else {
    expect(actual).not.toBeNull();
    if (actual === null) throw new Error('Lookup missed a bank within maxM');
    expect(actual).toBeCloseTo(expected, 8);
  }
}

describe('river distance acceptance (SPEC §8.1)', () => {
  it('exports createRiverLookup through the public shared API', () => {
    expect(publicLookup).toBe(createRiverLookup);
  });

  it('returns null with no rivers', () => {
    expect(createRiverLookup([], 100)(0, 0)).toBeNull();
  });

  it.each([
    [0, 0, 0],
    [0, 9, 0],
    [0, 10, 0],
    [0, 11, 1],
    [400, 30, 20],
    [-400, -30, 20],
    [0, 110, 100],
    [0, 110.001, null],
    [1000, 0, 0],
    [1030, 40, 40],
    [-1030, -40, 40],
    [1110, 0, 100],
    [1110.001, 0, null],
  ] as const)('measures finite segments and bank width at (%s, %s) = %s', (x, y, expected) => {
    compare(createRiverLookup([horizontal], 100)(x, y), expected);
  });

  it('projects onto diagonal segments and clamps beyond their ends', () => {
    const lookup = createRiverLookup([river([point(-300, -400), point(300, 400)])], 200);
    // Direction (3/5,4/5): perpendicular offset (-40,30) has length 50.
    compare(lookup(-40, 30), 40);
    // Beyond endpoint by (30,40): distance 50, minus half width 10.
    compare(lookup(330, 440), 40);
  });

  it('visits every polyline segment and chooses banks rather than closest centerline', () => {
    const bent = river([point(-500, -500), point(-500, 500), point(500, 500)]);
    const lookup = createRiverLookup([bent], 100);
    compare(lookup(-470, -300), 20);
    compare(lookup(300, 470), 20);
    expect(lookup(0, 0)).toBeNull();
    const narrow = river([point(-100, 30), point(100, 30)], 10);
    const wide = river([point(-100, 100), point(100, 100)], 180, 'way/2#0');
    for (const rivers of [
      [narrow, wide],
      [wide, narrow],
    ]) {
      compare(createRiverLookup(rivers, 50)(0, 0), 10);
    }
  });

  it('finds long segments across many cells, including negative coordinates and wide banks', () => {
    const rivers = [river([point(-10000, -200), point(10000, -200)], 300)];
    const lookup = createRiverLookup(rivers, 25);
    for (const x of [-9999, -5025, -25, 0, 25, 5025, 9999]) {
      compare(lookup(x, -40), 10);
      compare(lookup(x, -25), 25);
      expect(lookup(x, -24.999)).toBeNull();
    }
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    'rejects maxM=%s with RangeError and field name',
    (maxM) => {
      const run = () => createRiverLookup([], maxM);
      expect(run).toThrow(RangeError);
      expect(run).toThrow('maxM');
    },
  );

  it.each(['x', 'y'] as const)('rejects nonfinite %s even with no rivers', (field) => {
    for (const rivers of [[], [horizontal]]) {
      const lookup = createRiverLookup(rivers, 100);
      for (const invalid of [NaN, Infinity, -Infinity]) {
        const run = () => lookup(field === 'x' ? invalid : 0, field === 'y' ? invalid : 0);
        expect(run).toThrow(RangeError);
        expect(run).toThrow(field);
      }
    }
  });

  it('matches exhaustive bank distances on 800 seeded queries over many rivers', () => {
    let seed = 20261223;
    const random = () => {
      const draw = nextRandom(seed);
      seed = draw.seed;
      return draw.value;
    };
    const rivers = Array.from({ length: 24 }, (_, i) =>
      river(
        Array.from({ length: 7 }, () => point(random() * 8000 - 4000, random() * 8000 - 4000)),
        5 + random() * 295,
        `way/${i + 1}#0`,
      ),
    );
    let hits = 0;
    let misses = 0;
    for (const maxM of [15, 75, 250, 1000]) {
      const lookup = createRiverLookup(rivers, maxM);
      for (let i = 0; i < 200; i++) {
        const x = random() * 12000 - 6000;
        const y = random() * 12000 - 6000;
        const expected = brute(rivers, maxM, x, y);
        if (expected === null) misses++;
        else hits++;
        compare(lookup(x, y), expected);
      }
    }
    expect(hits).toBeGreaterThan(0);
    expect(misses).toBeGreaterThan(0);
  });
});
