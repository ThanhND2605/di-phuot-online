import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseRoadNetwork, type NetworkSegment } from '../network/schema.ts';
import type { NetPos } from '../network/position.ts';
import { networkLagWarnings, type NetLagInput } from './lag.ts';

function segment(id: string, lengthM: number, startX: number, vertical: boolean): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: [0, lengthM].map((distM) => ({
      lat: (vertical ? distM : 0) / 111320,
      lon: (startX + (vertical ? 0 : distM)) / 111320,
      x: startX + (vertical ? 0 : distM),
      y: vertical ? distM : 0,
      elevM: 100,
      distM,
    })),
  };
}
const network = parseRoadNetwork({
  schemaVersion: 1,
  id: 'lag-network',
  name: 'Lag fixture',
  attribution: ['Synthetic test data'],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments: [segment('main', 10000, 0, false), segment('branch', 3000, 5000, true)],
  junctions: [
    {
      id: 'fork',
      attachments: [
        { segmentId: 'main', distM: 5000 },
        { segmentId: 'branch', distM: 0 },
      ],
    },
  ],
});
const origin: NetPos = { segmentId: 'main', distM: 0, dir: 1 };
function rider(userId: string, segmentId: string, distM: number, dir: 1 | -1 = 1): NetLagInput {
  return { userId, pos: { segmentId, distM, dir } };
}
const empty = new Set<string>();

describe('E5 network lag acceptance', () => {
  it('branch gap = (9000 - 5000) + 2500 = 6500 m, rather than progress gap 1500', () => {
    const result = networkLagWarnings(
      network,
      origin,
      rider('me', 'main', 9000),
      [rider('friend', 'branch', 2500)],
      empty,
    );
    expect([...result.keys()]).toEqual(['friend']);
    expect(result.get('friend')).toBeCloseTo(6500, 0);
  });
  it('reverse rider gap = 9000 - 7500 = 1500 m, no warning', () => {
    expect(
      networkLagWarnings(
        network,
        origin,
        rider('me', 'main', 9000),
        [rider('friend', 'main', 7500, -1)],
        empty,
      ),
    ).toEqual(new Map());
  });
  it('branch leader progress = 5000 + 2500 = 7500; me gap = 5000 - 4000 + 2500 = 3500', () => {
    const result = networkLagWarnings(
      network,
      origin,
      rider('me', 'main', 4000),
      [rider('friend', 'branch', 2500)],
      empty,
    );
    expect([...result.keys()]).toEqual(['me']);
    expect(result.get('me')).toBeCloseTo(3500, 0);
  });
  it.each([
    [1900, false, false],
    [1900, true, true],
    [1799, true, false],
    [1800, true, true],
    [2000, false, false],
    [2001, false, true],
  ] as const)(
    'hysteresis at 9000 - (9000 - %s) m with previous=%s gives warning=%s',
    (gap, existed, warned) => {
      for (const previous of [
        new Set(existed ? ['friend'] : []),
        new Map<string, number>(existed ? [['friend', 2100]] : []),
      ]) {
        const result = networkLagWarnings(
          network,
          origin,
          rider('me', 'main', 9000),
          [rider('friend', 'main', 9000 - gap)],
          previous,
        );
        expect(result).toEqual(warned ? new Map([['friend', gap]]) : new Map());
      }
    },
  );
  it('empty friends returns empty Map, even with previous warnings', () => {
    expect(
      networkLagWarnings(network, origin, rider('me', 'main', 9000), [], new Map([['me', 3000]])),
    ).toEqual(new Map());
  });
  it.each([false, true])(
    'duplicate user keeps maximum progress regardless of order: reversed=%s',
    (reversed) => {
      const friends = [rider('friend', 'main', 1000), rider('friend', 'main', 8500)];
      expect(
        networkLagWarnings(
          network,
          origin,
          rider('me', 'main', 9000),
          reversed ? friends.reverse() : friends,
          empty,
        ),
      ).toEqual(new Map());
    },
  );
  it('duplicate me keeps furthest entry: 9000 - 8500 = 500, no false warning', () => {
    expect(
      networkLagWarnings(
        network,
        origin,
        rider('me', 'main', 1000),
        [rider('me', 'main', 9000), rider('friend', 'main', 8500)],
        empty,
      ),
    ).toEqual(new Map());
  });
  it('duplicate branch progress 5000 + 2500 > main progress 6000 determines leader', () => {
    const result = networkLagWarnings(
      network,
      origin,
      rider('me', 'main', 4000),
      [rider('friend', 'branch', 2500), rider('friend', 'main', 6000)],
      empty,
    );
    expect(result).toEqual(new Map([['me', 3500]]));
  });
  it('ignores an unknown friend segment without throwing and preserves valid friends', () => {
    expect(
      networkLagWarnings(
        network,
        origin,
        rider('me', 'main', 9000),
        [rider('invalid', 'unknown', 0), rider('friend', 'branch', 2500)],
        empty,
      ),
    ).toEqual(new Map([['friend', 6500]]));
  });
  it('unknown me segment throws RangeError', () => {
    expect(() =>
      networkLagWarnings(
        network,
        origin,
        rider('me', 'unknown', 0),
        [rider('friend', 'main', 9000)],
        empty,
      ),
    ).toThrow(RangeError);
  });
  it('random main/branch positions have nonnegative gaps and never warn a leader', () => {
    const posArb: fc.Arbitrary<NetPos> = fc.constantFrom('main', 'branch').chain((segmentId) =>
      fc.record({
        segmentId: fc.constant(segmentId),
        distM: fc.integer({ min: 0, max: segmentId === 'main' ? 10000 : 3000 }),
        dir: fc.constantFrom<1 | -1>(1, -1),
      }),
    );
    fc.assert(
      fc.property(fc.array(posArb, { minLength: 2, maxLength: 8 }), (positions) => {
        const riders = positions.map((pos, i) => ({ userId: `rider-${i}`, pos }));
        const me = riders[0]!;
        // Independent tree oracle: branch progress is the main attachment plus branch distance.
        const progress = (r: NetLagInput) =>
          r.pos.distM + (r.pos.segmentId === 'branch' ? 5000 : 0);
        const leader = riders.reduce((a, b) => (progress(b) > progress(a) ? b : a));
        const previous = new Set(riders.map((r) => r.userId));
        const result = networkLagWarnings(network, origin, me, riders.slice(1), previous);
        expect(result.has(leader.userId)).toBe(false);
        for (const behindM of result.values()) {
          expect(Number.isFinite(behindM)).toBe(true);
          expect(behindM).toBeGreaterThanOrEqual(0);
        }
      }),
      { seed: 20261127, numRuns: 200 },
    );
  });
});
