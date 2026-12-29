import { beforeAll, describe, expect, it } from 'vitest';
import {
  LIFE_CHUNK_M,
  LIFE_ROAD_CLEAR_M,
  advance,
  createGuardRailLookup,
  createLocalProjection,
  createRoadsideLife,
  createTraffic,
  lifeDensity,
  lifePoseAt,
  obstacleDistanceM,
  stepTraffic,
  vehiclePose,
  zoneWeights,
} from '@phuot/shared';
import type { LifeSpawn, NetPos } from '@phuot/shared';
import { haGiangGuardRails } from './guardrails.ts';
import { branchLandmarks, landmarks } from './landmarks.ts';
import { haGiangLifeInput, haGiangLifeRules, haGiangMarketDays } from './life.ts';
import { haGiangNetwork } from './network.ts';
import { haGiangSoundZones } from './sound-zones.ts';
import { stopLandmarks } from './stop-landmarks.ts';

const input = haGiangLifeInput(20261225);
const life = createRoadsideLife(input);
const projection = createLocalProjection(haGiangNetwork.origin);
const rail = createGuardRailLookup(haGiangGuardRails);
const spawns: LifeSpawn[] = [];
const herds: ReturnType<typeof life.herds>[number][] = [];
const strollOf = (spawn: LifeSpawn) => {
  const { points } = segmentById(spawn.segmentId);
  return (spawn.strollM === 0 ? [0] : Array.from({ length: 30 }, (_, i) => i)).map((t) =>
    lifePoseAt(points, spawn, t),
  );
};
function segmentById(id: string) {
  const segment = haGiangNetwork.segments.find((entry) => entry.id === id);
  if (!segment) throw new Error(`Unknown segment ${id}`);
  return segment;
}
function grid<T extends { x: number; y: number }>(items: readonly T[], cellM: number) {
  const cells = new Map<string, T[]>();
  const key = (x: number, y: number) => `${Math.floor(x / cellM)},${Math.floor(y / cellM)}`;
  for (const item of items) {
    const k = key(item.x, item.y);
    cells.set(k, [...(cells.get(k) ?? []), item]);
  }
  return (x: number, y: number): T[] =>
    [-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1].flatMap((dy) => cells.get(key(x + dx * cellM, y + dy * cellM)) ?? []),
    );
}

beforeAll(() => {
  for (const segment of haGiangNetwork.segments) {
    for (let i = 0; i < Math.ceil(segment.lengthM / LIFE_CHUNK_M); i++) {
      spawns.push(...life.chunk(segment.id, i));
      herds.push(...life.herds(segment.id, i));
    }
  }
  // One second at home, but ten on a slow CI machine; hooks do not share the longer test limit.
}, 30_000);

describe('life on the real Hà Giang roads', () => {
  it('spreads people, animals and herds along every segment', () => {
    for (const segment of haGiangNetwork.segments) {
      const here = spawns.filter((s) => s.segmentId === segment.id);
      expect(here.length / (segment.lengthM / 1000), segment.id).toBeGreaterThan(5);
    }
    expect(herds.length).toBeGreaterThan(50);
    expect(spawns.filter((s) => s.kind === 'sitter').length).toBeGreaterThan(40);
  });

  it('keeps everyone off every road, including nearby hairpin legs', () => {
    // Dense road samples: at 1 m steps the true distance is at most a few centimetres shorter.
    const samples = haGiangNetwork.segments.flatMap(({ points }) =>
      points.slice(1).flatMap((b, i) => {
        const a = points[i]!;
        const steps = Math.max(1, Math.ceil(b.distM - a.distM));
        return Array.from({ length: steps }, (_, k) => ({
          x: a.x + ((b.x - a.x) * k) / steps,
          y: a.y + ((b.y - a.y) * k) / steps,
        }));
      }),
    );
    const near = grid(samples, 16);
    for (const spawn of spawns) {
      for (const p of strollOf(spawn)) {
        const gap = Math.min(...near(p.x, p.y).map((s) => Math.hypot(s.x - p.x, s.y - p.y)));
        expect(gap, spawn.id).toBeGreaterThanOrEqual(LIFE_ROAD_CLEAR_M + spawn.radiusM - 0.01);
      }
    }
  });

  it('never overlaps buildings, landmarks, signs or cliff rails', () => {
    expect(input.obstacles.length).toBeGreaterThan(200);
    const boxes = grid(input.obstacles, 32);
    const sites = [...landmarks, ...branchLandmarks, ...stopLandmarks].map((def) => ({
      ...projection.toLocal(def),
      id: def.id,
    }));
    for (const site of sites) {
      expect(
        input.obstacles.some((o) => Math.hypot(o.x - site.x, o.y - site.y) < 60),
        site.id,
      ).toBe(true);
    }
    for (const spawn of spawns) {
      for (const p of strollOf(spawn)) {
        expect(rail(spawn.segmentId, p.distM, spawn.side), spawn.id).toBe(false);
        for (const obstacle of boxes(p.x, p.y)) {
          expect(obstacleDistanceM(obstacle, p.x, p.y), spawn.id).toBeGreaterThanOrEqual(
            spawn.radiusM,
          );
        }
      }
    }
  });

  it('never stacks two of them, even across neighbouring roads', () => {
    const near = grid(spawns, 24);
    const tracks = new Map(spawns.map((spawn) => [spawn.id, strollOf(spawn)]));
    const trackOf = (spawn: LifeSpawn) => {
      const track = tracks.get(spawn.id);
      if (!track) throw new Error(`Missing track ${spawn.id}`);
      return track;
    };
    for (const a of spawns) {
      for (const b of near(a.x, a.y)) {
        if (a.id >= b.id) continue;
        const gap = Math.min(
          ...trackOf(a).flatMap((p) => trackOf(b).map((q) => Math.hypot(p.x - q.x, p.y - q.y))),
        );
        expect(gap, `${a.id} / ${b.id}`).toBeGreaterThanOrEqual(a.radiusM + b.radiusM);
      }
    }
  });

  it('is much livelier in town in the morning than on the pass, at night or in rain', () => {
    const visible = (
      fromTo: (spawn: LifeSpawn) => boolean,
      clockMin: number,
      raining = false,
    ): number =>
      spawns.filter((spawn) => {
        if (!fromTo(spawn)) return false;
        const profile = haGiangLifeRules.profiles.find((p) => p.kind === spawn.kind)!;
        const { village } = zoneWeights(haGiangSoundZones, spawn.segmentId, spawn.distM);
        return (
          spawn.rarity <
          lifeDensity(profile, { village, clockMin, raining, season: 'lua-chin', market: false })
        );
      }).length;
    const inTown = (s: LifeSpawn) =>
      s.segmentId === 'ha-giang' && Math.abs(s.distM - 142_500) < 1000;
    const onPass = (s: LifeSpawn) =>
      s.segmentId === 'ha-giang' && Math.abs(s.distM - 153_000) < 1000;
    const morning = 7 * 60;
    expect(visible(inTown, morning)).toBeGreaterThanOrEqual(12);
    expect(visible(inTown, morning)).toBeGreaterThan(3 * visible(onPass, morning));
    expect(visible(inTown, morning)).toBeGreaterThan(2 * visible(inTown, morning, true));
    expect(visible(inTown, morning)).toBeGreaterThan(5 * visible(inTown, 23 * 60));
  });

  it('holds its markets in real towns, one of them within a three-day trip', () => {
    for (const market of haGiangLifeRules.markets) {
      expect(haGiangSoundZones.find((zone) => zone.id === market.zoneId)?.kind).toBe('village');
    }
    expect([0, 1, 2].flatMap((day) => haGiangMarketDays(day)).length).toBeGreaterThan(0);
  });

  it('builds a chunk fast enough to stream while riding', () => {
    const fresh = createRoadsideLife(input);
    const started = Date.now();
    for (let i = 0; i < 100; i++) fresh.chunk('ha-giang', i);
    expect((Date.now() - started) / 100).toBeLessThan(20);
  });

  it('runs traffic across real junctions without collisions', () => {
    let rider: NetPos = { segmentId: 'ha-giang', distM: 125_000, dir: 1 };
    let state = createTraffic(11);
    let met = 0;
    for (let i = 0; i < 12_000; i++) {
      rider = advance(haGiangNetwork, rider, 1.5).pos;
      state = stepTraffic(state, {
        network: haGiangNetwork,
        rider,
        dtS: 0.1,
        density: 1,
        vehicles: haGiangLifeRules.vehicles,
        holds: [],
      });
      const poses = state.vehicles.map((vehicle) => {
        const profile = haGiangLifeRules.vehicles.find((v) => v.kind === vehicle.kind)!;
        return { profile, pose: vehiclePose(haGiangNetwork, vehicle, profile) };
      });
      met = Math.max(met, state.nextId);
      for (const [n, a] of poses.entries()) {
        for (const b of poses.slice(n + 1)) {
          const oncoming = Math.cos(a.pose.headingRad - b.pose.headingRad) < 0;
          const need = oncoming
            ? a.profile.halfWidthM + b.profile.halfWidthM
            : a.profile.halfLengthM + b.profile.halfLengthM;
          expect(Math.hypot(a.pose.x - b.pose.x, a.pose.y - b.pose.y)).toBeGreaterThanOrEqual(need);
        }
      }
    }
    expect(met).toBeGreaterThan(10);
  });
});
