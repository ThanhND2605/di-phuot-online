import { describe, expect, it } from 'vitest';
import {
  createLocalProjection,
  parseRoadNetwork,
  type RoadNetwork,
  type Route,
} from '@phuot/shared';
import { assembleNetwork, projectOntoPolyline } from './build-network.ts';

const origin = { lat: 23, lon: 105 };
const projection = createLocalProjection(origin);
const generatedAt = '2026-01-01T00:00:00.000Z';

function route(id: string, coordinates: readonly (readonly [number, number])[]): Route {
  let distM = 0;
  const points = coordinates.map(([x, y], index) => {
    const previous = coordinates[index - 1];
    if (previous) distM += Math.hypot(x - previous[0], y - previous[1]);
    return { ...projection.toLatLon({ x, y }), x, y, elevM: 100, distM };
  });
  return {
    schemaVersion: 1,
    id,
    name: `Route ${id}`,
    attribution: ['Synthetic test data'],
    generatedAt,
    origin: { ...origin },
    lengthM: distM,
    points,
    stops: [],
  };
}

function fixture(): { main: Route; branches: Route[] } {
  const main = route('main', [
    [0, 0],
    [1000, 0],
  ]);
  main.stops = [
    {
      id: 'main-view',
      name: 'Main view',
      kind: 'scenic',
      ...projection.toLatLon({ x: 500, y: 0 }),
      distM: 500,
      offsetM: 0,
    },
  ];
  return {
    main,
    branches: [
      route('west', [
        [200, 0],
        [400, 300],
      ]),
      route('east', [
        [800, 0],
        [402, 300],
      ]),
      route('summit', [
        [401, 302],
        [400, 600],
      ]),
    ],
  };
}

function assemble(main: Route, branches: Route[], snapM?: number): RoadNetwork {
  return assembleNetwork({
    id: 'test-network',
    name: 'Test network',
    attribution: ['Synthetic test data'],
    generatedAt,
    main,
    branches,
    ...(snapM === undefined ? {} : { snapM }),
  });
}

const attachmentKeys = (network: RoadNetwork): string[] =>
  network.junctions.flatMap((junction) =>
    junction.attachments.map(({ segmentId, distM }) => `${segmentId}:${distM}`),
  );

describe('build-network acceptance', () => {
  it('1. projects onto the closest polyline segment, interpolates distM and clamps both ends', () => {
    // Different geometric and distM lengths expose implementations that return geometric distance.
    const points = [
      { x: 0, y: 0, distM: 0 },
      { x: 100, y: 0, distM: 200 },
      { x: 100, y: 100, distM: 500 },
    ];
    expect(projectOntoPolyline(points, { x: 40, y: 12 })).toEqual({ distM: 80, offsetM: 12 });
    expect(projectOntoPolyline(points, { x: 110, y: 50 })).toEqual({ distM: 350, offsetM: 10 });
    expect(projectOntoPolyline(points, { x: 100, y: 0 })).toEqual({ distM: 200, offsetM: 0 });
    expect(projectOntoPolyline(points, { x: -3, y: -4 })).toEqual({ distM: 0, offsetM: 5 });
    expect(projectOntoPolyline(points, { x: 103, y: 104 })).toEqual({ distM: 500, offsetM: 5 });
  });

  it('2. attaches a branch start to the middle of main at its projected distance', () => {
    const main = route('main', [
      [0, 0],
      [1000, 0],
    ]);
    const branch = route('spur', [
      [325, 3],
      [325, 200],
    ]);
    const network = assemble(main, [branch]);
    expect(network.junctions.length).toBe(1);
    const attachments = network.junctions[0]!.attachments;
    expect(attachments.length).toBe(2);
    expect(attachments.find((a) => a.segmentId === 'spur')).toEqual({
      segmentId: 'spur',
      distM: 0,
    });
    const mainAttachment = attachments.find((a) => a.segmentId === 'main');
    expect(Math.abs((mainAttachment?.distM ?? Infinity) - 325)).toBeLessThanOrEqual(0.5);
    expect(assemble(main, [branch], 4).junctions).toEqual(network.junctions);
    expect(() => assemble(main, [branch], 2)).toThrow('spur');
  });

  it('3. merges two branch ends and a third branch start into exactly one three-way junction', () => {
    const { main, branches } = fixture();
    const network = assemble(main, branches);
    expect(network.junctions.length).toBe(3);
    const common = network.junctions.filter((junction) =>
      junction.attachments.some((a) => a.segmentId === 'summit' && a.distM === 0),
    );
    expect(common.length).toBe(1);
    expect(
      common[0]!.attachments.slice().sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
    ).toEqual([
      { segmentId: 'east', distM: branches[1]!.lengthM },
      { segmentId: 'summit', distM: 0 },
      { segmentId: 'west', distM: branches[0]!.lengthM },
    ]);
  });

  it('4. leaves a distant branch end as a dead end without a terminal attachment', () => {
    const { main, branches } = fixture();
    const summit = branches[2]!;
    const network = assemble(main, branches);
    expect(
      network.junctions
        .flatMap((j) => j.attachments)
        .filter((a) => a.segmentId === summit.id && a.distM === summit.lengthM),
    ).toEqual([]);
  });

  it('5. rejects a disconnected start by branch id and rejects a different origin', () => {
    const { main } = fixture();
    const disconnected = route('lost-branch', [
      [500, 100],
      [500, 300],
    ]);
    expect(() => assemble(main, [disconnected])).toThrow('lost-branch');
    const foreign = route('foreign-origin', [
      [500, 0],
      [500, 300],
    ]);
    foreign.origin = { ...origin, lon: origin.lon + 0.01 };
    expect(() => assemble(main, [foreign])).toThrow();
  });

  it('6. preserves the main segment exactly and retains input segment order', () => {
    const { main, branches } = fixture();
    const expectedMain = structuredClone({
      id: main.id,
      name: main.name,
      lengthM: main.lengthM,
      points: main.points,
      stops: main.stops,
    });
    const expectedIds = [main.id, ...branches.map((branch) => branch.id)];
    const network = assemble(main, branches);
    expect(network.segments[0]).toEqual(expectedMain);
    expect(network.segments.map((segment) => segment.id)).toEqual(expectedIds);
  });

  it('7. validates the result and uses unique slug junction ids and unique attachment locations', () => {
    const { main, branches } = fixture();
    const network = assemble(main, branches);
    expect(() => parseRoadNetwork(network)).not.toThrow();
    expect(parseRoadNetwork(network)).toEqual(network);
    const ids = network.junctions.map((junction) => junction.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.filter((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))).toEqual([]);
    const keys = attachmentKeys(network);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
