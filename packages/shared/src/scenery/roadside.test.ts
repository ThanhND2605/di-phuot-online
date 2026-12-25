import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { createRoadside, PLANT_BAND_M, ROADSIDE_CHUNK_M, stoneText } from './roadside.ts';
import type { Roadside, RoadsideInput } from './roadside.ts';

const segment = (
  id: string,
  corners: readonly (readonly [number, number])[],
  stepM = 25,
): NetworkSegment => {
  const points = [{ x: corners[0]![0], y: corners[0]![1], elevM: 100, distM: 0, lat: 0, lon: 0 }];
  let distM = 0;
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1]!;
    const [bx, by] = corners[i]!;
    const lengthM = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(lengthM / stepM);
    for (let j = 1; j <= steps; j++)
      points.push({
        x: ax + ((bx - ax) * j) / steps,
        y: ay + ((by - ay) * j) / steps,
        elevM: 100,
        distM: distM + (lengthM * j) / steps,
        lat: 0,
        lon: 0,
      });
    distM += lengthM;
  }
  return { id, name: id, points, stops: [], lengthM: distM };
};
const network = (segments: NetworkSegment[], junctions: RoadNetwork['junctions'] = []) =>
  ({ origin: { lat: 0, lon: 0 }, segments, junctions }) as RoadNetwork;
const roadside = (net: RoadNetwork, rest: Partial<RoadsideInput> = {}): Roadside =>
  createRoadside({ network: net, signs: [], hasRail: () => false, keepOut: [], ...rest });
const all = <T>(net: RoadNetwork, id: string, read: (index: number) => readonly T[]): T[] =>
  Array.from(
    { length: Math.ceil(net.segments.find((s) => s.id === id)!.lengthM / ROADSIDE_CHUNK_M) },
    (_, index) => read(index),
  ).flat();

/** Straight north, then a quarter turn to the right of radius 40 m, then straight east. */
const bend: [number, number][] = [
  [0, 0],
  [0, 200],
];
for (let i = 1; i <= 9; i++) {
  const a = (i * Math.PI) / 18;
  bend.push([40 - 40 * Math.cos(a), 200 + 40 * Math.sin(a)]);
}
bend.push([240, 240]);

describe('stoneText', () => {
  const towns = [
    { name: 'Hà Giang', atM: 0 },
    { name: 'Yên Minh', atM: 97_245 },
    { name: 'Đồng Văn', atM: 143_075 },
  ];

  it('names the next town each way with whole kilometres', () => {
    expect(stoneText(towns, 97_000 - 50_000)).toEqual({
      ahead: { name: 'Yên Minh', km: 50 },
      behind: { name: 'Hà Giang', km: 47 },
    });
  });

  it('skips the town it stands in', () => {
    expect(stoneText(towns, 97_000)).toEqual({
      ahead: { name: 'Đồng Văn', km: 46 },
      behind: { name: 'Hà Giang', km: 97 },
    });
  });

  it('keeps naming the last town past the end of the list', () => {
    expect(stoneText(towns, 150_000)).toEqual({
      ahead: { name: 'Đồng Văn', km: 7 },
      behind: { name: 'Đồng Văn', km: 7 },
    });
  });

  it('has nothing to say without towns', () => {
    expect(stoneText([], 1000)).toBeUndefined();
  });
});

describe('kilometre stones', () => {
  const net = network([
    segment('a', [
      [0, 0],
      [0, 5050],
    ]),
  ]);
  const signs = [
    {
      segmentId: 'a',
      road: 'QL4C',
      towns: [
        { name: 'Nam', atM: 0 },
        { name: 'Bắc', atM: 5050 },
      ],
    },
  ];

  it('stand at every kilometre on the right-hand verge, turned along the road', () => {
    const { stones } = roadside(net, { signs });
    expect(stones.map((stone) => stone.distM)).toEqual([1000, 2000, 3000, 4000]);
    for (const stone of stones) {
      expect(stone.x).toBeCloseTo(5.3, 6);
      expect(stone.y).toBeCloseTo(stone.distM, 6);
      expect(stone.headingRad).toBeCloseTo(0, 9);
      expect(stone.elevM).toBe(100);
    }
    expect(stones[1]).toMatchObject({
      road: 'QL4C',
      ahead: { name: 'Bắc', km: 3 },
      behind: { name: 'Nam', km: 2 },
    });
  });

  it('move along or across the road where the place is taken', () => {
    const { stones } = roadside(net, {
      signs,
      hasRail: (_, distM, side) => side === 1 && distM > 1900 && distM < 2100,
      keepOut: [{ x: 6, y: 3000, radiusM: 6 }],
    });
    expect(stones.map(({ side, distM }) => [side, distM])).toEqual([
      [1, 1000],
      [-1, 2000],
      [1, 3009],
      [1, 4000],
    ]);
  });

  it('are left out rather than put on a junction', () => {
    const { stones } = roadside(
      network(
        [
          segment('a', [
            [0, 0],
            [0, 5050],
          ]),
          segment('b', [
            [0, 2000],
            [900, 2000],
          ]),
        ],
        [
          {
            id: 'j',
            attachments: [
              { segmentId: 'a', distM: 2000 },
              { segmentId: 'b', distM: 0 },
            ],
          },
        ],
      ),
      { signs },
    );
    expect(stones.map((stone) => stone.distM)).toEqual([1000, 3000, 4000]);
  });

  it('change the road number where the sign says so', () => {
    const { stones } = roadside(net, {
      signs: [
        { ...signs[0]!, toM: 2500 },
        { ...signs[0]!, road: 'QL34', fromM: 2500 },
      ],
    });
    expect(stones.map((stone) => stone.road)).toEqual(['QL4C', 'QL4C', 'QL34', 'QL34']);
  });

  it('refuse a sign for an unknown road', () => {
    expect(() => roadside(net, { signs: [{ segmentId: 'x', road: '', towns: [] }] })).toThrow(
      RangeError,
    );
  });
});

describe('marker posts', () => {
  const net = network([segment('a', bend)]);

  it('line the outside of a bend and leave straight road alone', () => {
    const posts = all(net, 'a', (index) => roadside(net).posts('a', index));
    expect(posts.length).toBeGreaterThan(6);
    for (const post of posts) {
      // The bend turns around (40, 200): the outside is further from there than the road.
      expect(Math.hypot(post.x - 40, post.y - 200)).toBeGreaterThan(43.5);
      expect(post.y).toBeGreaterThan(170);
      expect(post.x).toBeLessThan(70);
    }
  });

  it('stand closer together in a tight bend', () => {
    const gaps = (radiusM: number) => {
      const corners: [number, number][] = [[0, 0]];
      for (let i = 0; i <= 12; i++) {
        const a = (i * Math.PI) / 12;
        corners.push([radiusM - radiusM * Math.cos(a), 90 + radiusM * Math.sin(a)]);
      }
      corners.push([radiusM * 2, 0]);
      const round = network([segment('a', corners)]);
      const posts = all(round, 'a', (index) => roadside(round).posts('a', index));
      const middle = posts.slice(Math.floor(posts.length / 3), Math.floor((posts.length * 2) / 3));
      return middle
        .slice(1)
        .map((post, i) => Math.hypot(post.x - middle[i]!.x, post.y - middle[i]!.y));
    };
    expect(Math.max(...gaps(22))).toBeLessThan(4.2);
    expect(Math.min(...gaps(50))).toBeGreaterThan(5.5);
  });

  it('are the same in the other riding direction', () => {
    const back = network([segment('a', [...bend].reverse())]);
    const posts = all(back, 'a', (index) => roadside(back).posts('a', index));
    expect(posts.length).toBeGreaterThan(6);
    for (const post of posts) expect(Math.hypot(post.x - 40, post.y - 200)).toBeGreaterThan(43.5);
  });

  it('give way to a guard rail, a junction and a building', () => {
    const count = (rest: Partial<RoadsideInput>, net2 = net) =>
      all(net2, 'a', (index) => roadside(net2, rest).posts('a', index)).length;
    expect(count({ hasRail: (_, __, side) => side === -1 })).toBe(0);
    expect(count({ hasRail: (_, __, side) => side === 1 })).toBe(count({}));
    expect(count({ keepOut: [{ x: 12, y: 228, radiusM: 60 }] })).toBe(0);
    const junction = {
      id: 'j',
      attachments: [
        { segmentId: 'a', distM: 230 },
        { segmentId: 'b', distM: 0 },
      ],
    };
    const crossing = network(
      [
        segment('a', bend),
        segment('b', [
          [12, 228],
          [-300, 500],
        ]),
      ],
      [junction],
    );
    expect(count({}, crossing)).toBeLessThan(count({}));
  });
});

describe('plants', () => {
  const net = network([segment('a', bend)]);
  const plants = all(net, 'a', (index) => roadside(net).plants('a', index));
  const roadM = (x: number, y: number) =>
    Math.min(
      ...net.segments[0]!.points.slice(1).map((b, i) => {
        const a = net.segments[0]!.points[i]!;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy);
        const s = Math.max(0, Math.min(1, t));
        return Math.hypot(x - a.x - s * dx, y - a.y - s * dy);
      }),
    );

  it('grow on both verges and never on the road', () => {
    const kinds = new Set(plants.map((plant) => plant.kind));
    expect(kinds).toEqual(new Set(['grass', 'flower', 'rock']));
    for (const { x, y, kind } of plants) {
      const distance = roadM(x, y);
      expect(distance).toBeGreaterThan(4.1);
      expect(distance).toBeLessThan(PLANT_BAND_M.maxM + 0.6);
      if (kind === 'rock') expect(distance).toBeGreaterThan(5.8);
    }
    const [left, right] = [plants.filter((p) => p.x < 0), plants.filter((p) => p.x > 0)];
    expect(left.length).toBeGreaterThan(300);
    expect(right.length).toBeGreaterThan(300);
  });

  it('are the same for everybody and in any order', () => {
    const [first, second] = [roadside(net), roadside(net)];
    second.plants('a', 9);
    expect(second.plants('a', 3)).toEqual(first.plants('a', 3));
    expect(first.plants('a', 3)).not.toEqual(first.plants('a', 4));
  });

  it('stay outside guard rails, buildings and the lane of another road', () => {
    const rail = all(net, 'a', (index) =>
      roadside(net, { hasRail: () => true }).plants('a', index),
    );
    for (const { x, y } of rail) expect(roadM(x, y)).toBeGreaterThan(5.1);
    const house = { x: 9, y: 60, radiusM: 5 };
    const around = all(net, 'a', (index) => roadside(net, { keepOut: [house] }).plants('a', index));
    expect(around.length).toBeLessThan(plants.length);
    expect(Math.min(...around.map((p) => Math.hypot(p.x - 9, p.y - 60)))).toBeGreaterThanOrEqual(5);

    const beside = network([
      segment('a', [
        [0, 0],
        [0, 240],
      ]),
      segment('b', [
        [9, 0],
        [9, 240],
      ]),
    ]);
    for (const { x } of all(beside, 'a', (index) => roadside(beside).plants('a', index)))
      expect(Math.abs(x - 9)).toBeGreaterThanOrEqual(4.2);
  });

  it('refuse an unknown road', () => {
    expect(() => roadside(net).plants('x', 0)).toThrow(RangeError);
    expect(() => roadside(net).posts('x', 0)).toThrow(RangeError);
  });
});
