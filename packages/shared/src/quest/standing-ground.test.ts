import { expect, it } from 'vitest';
import type { RoadNetwork } from '../network/schema.ts';
import { createStandingGround, STANDING } from './standing.ts';

const road = (id: string, from: readonly [number, number], to: readonly [number, number]) => {
  const lengthM = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const point = ([x, y]: readonly [number, number], distM: number) => ({
    x,
    y,
    distM,
    elevM: 100,
    lat: 0,
    lon: 0,
  });
  return { id, name: id, lengthM, stops: [], points: [point(from, 0), point(to, lengthM)] };
};
const network = (...segments: RoadNetwork['segments']): RoadNetwork => ({
  schemaVersion: 1,
  id: 'test',
  name: 'Test',
  attribution: ['test'],
  generatedAt: '2026-12-29T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  segments,
  junctions: [],
});
const north = road('north', [0, 0], [0, 200]);

it('stands on the asked side of the road and looks at it', () => {
  const groundAt = createStandingGround(network(north));
  const right = groundAt('north', 50, 1)!;
  expect(right.x).toBeCloseTo(STANDING.lateralM, 9);
  expect(right.y).toBeCloseTo(50, 9);
  expect(right.headingRad).toBeCloseTo(-Math.PI / 2, 9);
  const left = groundAt('north', 50, -1)!;
  expect(left.x).toBeCloseTo(-STANDING.lateralM, 9);
  expect(left.headingRad).toBeCloseTo(Math.PI / 2, 9);
});

it('finds nowhere on the asphalt of another road, wherever that road runs', () => {
  const alongside = road('alongside', [9, 0], [9, 100]);
  const across = road('across', [-300, 150], [-3, 150]);
  const groundAt = createStandingGround(network(north, alongside, across));
  expect(groundAt('north', 50, 1)).toBeUndefined();
  expect(groundAt('north', 50, -1)?.x).toBeCloseTo(-STANDING.lateralM, 9);
  expect(groundAt('north', 120, 1)?.x).toBeCloseTo(STANDING.lateralM, 9);
  expect(groundAt('north', 150, -1)).toBeUndefined();
  expect(groundAt('north', 150, 1)?.x).toBeCloseTo(STANDING.lateralM, 9);
});

it('refuses a road that is not in the network', () => {
  expect(() => createStandingGround(network(north))('south', 50, 1)).toThrow(RangeError);
});
