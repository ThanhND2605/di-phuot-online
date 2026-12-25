import { describe, expect, it } from 'vitest';
import {
  LIFE_CHUNK_M,
  LIFE_ROAD_CLEAR_M,
  createRoadsideLife,
  isLifeActive,
  lifePoseAt,
  obstacleDistanceM,
} from '../index.ts';
import type { LifeSpawn, Obstacle, RoadNetwork, RoadsideLifeInput } from '../index.ts';
import { fork, hairpin, lifeRules, profileOf, straight } from './fixtures.ts';

const input = (over: Partial<RoadsideLifeInput> = {}): RoadsideLifeInput => ({
  network: straight,
  rules: lifeRules,
  seed: 7,
  villageAt: () => 0.5,
  obstacles: [],
  stalls: [],
  hasRail: () => false,
  ...over,
});

function all(options: RoadsideLifeInput): LifeSpawn[] {
  const life = createRoadsideLife(options);
  return options.network.segments.flatMap((segment) =>
    Array.from({ length: Math.ceil(segment.lengthM / LIFE_CHUNK_M) }, (_, i) => [
      ...life.chunk(segment.id, i),
    ]).flat(),
  );
}
const segmentOf = (network: RoadNetwork, id: string) => {
  const found = network.segments.find((segment) => segment.id === id);
  if (!found) throw new Error(`Missing segment ${id}`);
  return found;
};
/** Samples the whole stroll, not just the rest position; each place once, for slow CI machines. */
function track(network: RoadNetwork, spawn: LifeSpawn): { x: number; y: number }[] {
  const points = segmentOf(network, spawn.segmentId).points;
  const places = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < 121; i++) {
    const { x, y } = lifePoseAt(points, spawn, i * 0.5);
    places.set(`${x} ${y}`, { x, y });
  }
  return [...places.values()];
}
function edgeDistance(network: RoadNetwork, p: { x: number; y: number }): number {
  let best = Infinity;
  for (const { points } of network.segments) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)),
      );
      best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
    }
  }
  return best;
}
function expectSeparate(network: RoadNetwork, spawns: readonly LifeSpawn[]): void {
  const tracks = spawns.map((spawn) => track(network, spawn));
  for (let i = 0; i < spawns.length; i++) {
    for (let j = i + 1; j < spawns.length; j++) {
      const a = spawns[i]!;
      const b = spawns[j]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) > 40) continue;
      let gap = Infinity;
      for (const p of tracks[i]!) {
        for (const q of tracks[j]!) gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y));
      }
      expect(gap, `${a.id} / ${b.id}`).toBeGreaterThanOrEqual(a.radiusM + b.radiusM);
    }
  }
}

describe('createRoadsideLife', () => {
  it('fills both sides with a mix of people and animals', () => {
    const spawns = all(input());
    expect(spawns.length).toBeGreaterThan(40);
    expect(new Set(spawns.map((s) => s.side))).toEqual(new Set([-1, 1]));
    const kinds = new Set(spawns.map((s) => s.kind));
    for (const kind of [
      'walker',
      'child',
      'farmer',
      'buffalo',
      'goat',
      'pig',
      'dog',
      'chicken',
    ] as const) {
      expect(kinds, kind).toContain(kind);
    }
    expect(new Set(spawns.map((s) => s.id)).size).toBe(spawns.length);
  });

  it('keeps every spawn inside its chunk and its profile ranges', () => {
    const life = createRoadsideLife(input());
    for (let index = 0; index < 6; index++) {
      for (const spawn of life.chunk('thang', index)) {
        const profile = profileOf(spawn.kind);
        expect(spawn.distM).toBeGreaterThanOrEqual(index * LIFE_CHUNK_M);
        expect(spawn.distM).toBeLessThan((index + 1) * LIFE_CHUNK_M);
        expect(Math.sign(spawn.lateralM)).toBe(spawn.side);
        expect(Math.abs(spawn.lateralM)).toBeGreaterThanOrEqual(profile.lateral.minM);
        expect(Math.abs(spawn.lateralM)).toBeLessThanOrEqual(profile.lateral.maxM);
        expect(spawn.count).toBeGreaterThanOrEqual(profile.count.min);
        expect(spawn.count).toBeLessThanOrEqual(profile.count.max);
        expect(Number.isInteger(spawn.count)).toBe(true);
        expect(spawn.radiusM).toBe(profile.radiusM);
        expect(spawn.rarity).toBeGreaterThanOrEqual(0);
        expect(spawn.rarity).toBeLessThan(1);
        expect(spawn.x).toBeCloseTo(spawn.lateralM);
        expect(spawn.y).toBeCloseTo(spawn.distM);
      }
    }
  });

  it('gives everyone in a group the same people, whatever order the chunks load in', () => {
    const forward = createRoadsideLife(input());
    const backward = createRoadsideLife(input());
    const later = [5, 4, 3, 2, 1, 0].map((i) => [i, backward.chunk('thang', i)] as const);
    for (const [i, spawns] of later) expect(forward.chunk('thang', i)).toEqual(spawns);
    expect(all(input({ seed: 8 }))).not.toEqual(all(input()));
  });

  it('stays clear of the asphalt of every leg of a hairpin and of a side road', () => {
    for (const network of [hairpin, fork]) {
      for (let seed = 1; seed <= 12; seed++) {
        for (const spawn of all(input({ network, seed }))) {
          for (const p of track(network, spawn)) {
            expect(edgeDistance(network, p), spawn.id).toBeGreaterThanOrEqual(
              LIFE_ROAD_CLEAR_M + spawn.radiusM - 1e-6,
            );
          }
        }
      }
    }
  });

  it('never lets two spawns touch, even while they stroll', () => {
    for (const network of [straight, hairpin, fork]) {
      for (let seed = 1; seed <= 8; seed++) expectSeparate(network, all(input({ network, seed })));
    }
  });

  it('leaves room around buildings, landmarks and signs', () => {
    const obstacles: Obstacle[] = [
      { shape: 'box', kind: 'house', x: 9, y: 500, halfWidthM: 4, halfLengthM: 4, headingRad: 0.3 },
      { shape: 'circle', kind: 'house', x: -8, y: 900, radiusM: 40 },
      { shape: 'circle', kind: 'house', x: 5.6, y: 1500, radiusM: 0.5 },
    ];
    let near = 0;
    for (let seed = 1; seed <= 30; seed++) {
      for (const spawn of all(input({ obstacles, seed }))) {
        // One assertion per spawn: millions of expect calls would dominate the run time.
        const gap = Math.min(
          ...track(straight, spawn).flatMap((p) =>
            obstacles.map((obstacle) => obstacleDistanceM(obstacle, p.x, p.y)),
          ),
        );
        if (gap < 10) near++;
        expect(gap, spawn.id).toBeGreaterThanOrEqual(spawn.radiusM);
      }
    }
    expect(near).toBeGreaterThan(0);
  });

  it('puts nobody beyond a guard rail', () => {
    const hasRail = (_id: string, distM: number, side: 1 | -1) =>
      side === 1 && distM >= 1000 && distM <= 1400;
    const free = all(input()).filter((s) => s.side === 1 && s.distM > 1000 && s.distM < 1400);
    expect(free.length).toBeGreaterThan(0);
    for (const spawn of all(input({ hasRail }))) {
      for (const p of track(straight, spawn)) {
        expect(hasRail('thang', p.y, spawn.side), spawn.id).toBe(false);
      }
    }
  });

  it('seats people only in front of food stalls, off the asphalt', () => {
    const stalls = [
      { segmentId: 'thang', distM: 480, side: 1 as const, frontM: 7.5 },
      { segmentId: 'thang', distM: 1700, side: -1 as const, frontM: 7.5 },
    ];
    expect(all(input()).filter((s) => s.kind === 'sitter')).toEqual([]);
    const sitters = all(input({ stalls })).filter((s) => s.kind === 'sitter');
    expect(sitters.length).toBeGreaterThanOrEqual(2);
    for (const sitter of sitters) {
      const stall = stalls.find((s) => Math.abs(s.distM - sitter.distM) <= 4);
      if (!stall) throw new Error(`${sitter.id} is not at a stall`);
      expect(sitter.side).toBe(stall.side);
      expect(Math.abs(sitter.lateralM) + sitter.radiusM).toBeLessThanOrEqual(stall.frontM);
      expect(Math.abs(sitter.lateralM) - sitter.radiusM).toBeGreaterThanOrEqual(LIFE_ROAD_CLEAR_M);
    }
    expectSeparate(straight, all(input({ stalls })));
  });

  it('chooses kinds by place', () => {
    const rules = {
      ...lifeRules,
      profiles: lifeRules.profiles.map((p) => ({
        ...p,
        place: p.kind === 'buffalo' ? { village: 0, country: 0.5 } : { village: 0.5, country: 0 },
      })),
    };
    const town = all(input({ rules, villageAt: () => 1 }));
    const open = all(input({ rules, villageAt: () => 0 }));
    expect(town.length).toBeGreaterThan(0);
    expect(open.length).toBeGreaterThan(0);
    expect(town.some((s) => s.kind === 'buffalo')).toBe(false);
    expect(open.every((s) => s.kind === 'buffalo')).toBe(true);
  });

  it('rejects unknown segments, bad chunk indexes and bad seeds', () => {
    const life = createRoadsideLife(input());
    expect(() => life.chunk('khong-co', 0)).toThrow(RangeError);
    for (const index of [-1, 0.5, 6]) expect(() => life.chunk('thang', index)).toThrow(RangeError);
    expect(() => createRoadsideLife(input({ seed: 1.5 }))).toThrow(RangeError);
  });
});

describe('lifePoseAt', () => {
  const spawns = all(input());
  const points = straight.segments[0]!.points;

  it('keeps still kinds still, facing the road', () => {
    const still = spawns.find((s) => s.kind === 'child' && s.side === 1);
    if (!still) throw new Error('No child on the right');
    expect(lifePoseAt(points, still, 0)).toEqual(lifePoseAt(points, still, 37.25));
    const pose = lifePoseAt(points, still, 0);
    expect(pose).toMatchObject({ x: still.x, y: still.y, moving: false });
    // The child stands east of a north-bound road, so looking at it means looking west.
    expect(Math.sin(pose.headingRad)).toBeCloseTo(-1);
  });

  it('walks back and forth at walking pace within the stroll, facing where it goes', () => {
    const walker = spawns.find((s) => s.kind === 'walker');
    if (!walker) throw new Error('No walker');
    let reachedAhead = false;
    let reachedBehind = false;
    for (let i = 0; i < 600; i++) {
      const a = lifePoseAt(points, walker, i * 0.1);
      const b = lifePoseAt(points, walker, (i + 1) * 0.1);
      expect(Math.abs(a.distM - walker.distM)).toBeLessThanOrEqual(walker.strollM + 1e-9);
      expect(a.x).toBeCloseTo(walker.lateralM);
      expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(0.15 + 1e-9);
      // Away from the turning points the direction of travel is the facing.
      if (a.moving && b.moving && Math.abs(b.y - a.y) > 0.05) {
        expect(Math.sign(Math.cos(a.headingRad))).toBe(Math.sign(b.y - a.y));
      }
      if (a.distM - walker.distM > walker.strollM * 0.8) reachedAhead = true;
      if (a.distM - walker.distM < -walker.strollM * 0.8) reachedBehind = true;
    }
    expect(reachedAhead && reachedBehind).toBe(true);
  });

  it('rejects a broken clock', () => {
    expect(() => lifePoseAt(points, spawns[0]!, NaN)).toThrow(RangeError);
  });
});

describe('isLifeActive', () => {
  it('only adds spawns as density grows', () => {
    const spawns = all(input());
    const at = (density: number) => spawns.filter((s) => isLifeActive(s, density)).map((s) => s.id);
    expect(at(0)).toEqual([]);
    expect(at(1)).toHaveLength(spawns.length);
    const half = new Set(at(0.5));
    expect(half.size).toBeGreaterThan(spawns.length * 0.3);
    expect(half.size).toBeLessThan(spawns.length * 0.7);
    for (const id of at(0.2)) expect(half).toContain(id);
  });
});
