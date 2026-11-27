import { describe, expect, it } from 'vitest';
import {
  advance,
  createLocalProjection,
  networkDistanceM,
  parseRoadNetwork,
  type RoadNetwork,
  type Route,
} from '@phuot/shared';
import { assembleNetwork } from './build-network.ts';

const origin = { lat: 23, lon: 105 };
const projection = createLocalProjection(origin);
const generatedAt = '2026-01-01T00:00:00.000Z';

function route(id: string, coordinates: readonly (readonly [number, number, number])[]): Route {
  let distM = 0;
  const points = coordinates.map(([x, y, elevM], index) => {
    const previous = coordinates[index - 1];
    if (previous) distM += Math.hypot(x - previous[0], y - previous[1]);
    return { ...projection.toLatLon({ x, y }), x, y, elevM, distM };
  });
  return {
    schemaVersion: 1,
    id,
    name: id,
    attribution: ['Synthetic loop test data'],
    generatedAt,
    origin,
    lengthM: distM,
    points,
    stops: [],
  };
}

function fixture(): { main: Route; branch: Route } {
  return {
    main: route('main', [
      [0, 0, 100],
      [0, 300, 400],
      [400, 300, 400],
      [400, 0, 400],
    ]),
    branch: route('loop', [
      [400, 0, 400],
      [0, 0, 100],
      [0, 100, 200],
    ]),
  };
}

function assemble(
  main: Route,
  branch: Route,
  junctionIds?: Parameters<typeof assembleNetwork>[0]['junctionIds'],
): RoadNetwork {
  return assembleNetwork({
    id: 'loop-network',
    name: 'Loop network',
    attribution: ['Synthetic loop test data'],
    generatedAt,
    main,
    branches: [branch],
    snapM: 5,
    ...(junctionIds === undefined ? {} : { junctionIds }),
  });
}

function branchSegment(network: RoadNetwork): RoadNetwork['segments'][number] {
  const found = network.segments.find((segment) => segment.id === 'loop');
  if (!found) throw new Error('Missing loop segment');
  return found;
}

describe('build-network loop acceptance', () => {
  it('snaps a branch start sqrt(3² + 4²) = 5 m from main end to main x/y/elevation without changing main', () => {
    const main = route('main', [
      [0, 0, 100],
      [1000, 0, 300],
    ]);
    const branch = route('loop', [
      [1003, 4, 900],
      [1003, 200, 900],
    ]);
    const original = structuredClone(main.points);
    const network = assemble(main, branch);
    expect(network.junctions).toHaveLength(1);
    expect(
      network.junctions[0]!.attachments.slice().sort((a, b) =>
        a.segmentId.localeCompare(b.segmentId),
      ),
    ).toEqual([
      { segmentId: 'loop', distM: 0 },
      { segmentId: 'main', distM: main.lengthM },
    ]);
    expect(network.segments.find((segment) => segment.id === 'main')?.points).toEqual(original);
    expect(main.points).toEqual(original);
    expect(branchSegment(network).points[0]).toMatchObject({ x: 1000, y: 0, elevM: 300 });
  });

  it('snaps a branch end to main interior d = 100; elevation = 100 + (400 - 100) × 100/300 = 200', () => {
    const { main } = fixture();
    const branch = route('loop', [
      [400, 0, 400],
      [100, 50, 900],
      [3, 100, 900],
    ]);
    const network = assemble(main, branch);
    const junction = network.junctions.find((entry) =>
      entry.attachments.some((a) => a.segmentId === 'loop' && a.distM === branch.lengthM),
    );
    if (!junction) throw new Error('Missing branch-end junction');
    expect(
      junction.attachments.slice().sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
    ).toEqual([
      { segmentId: 'loop', distM: branch.lengthM },
      { segmentId: 'main', distM: 100 },
    ]);
    const endpoint = branchSegment(network).points.at(-1)!;
    expect(endpoint.x).toBeCloseTo(0, 8);
    expect(endpoint.y).toBeCloseTo(100, 8);
    expect(endpoint.elevM).toBeCloseTo(200, 8);
    expect(network.segments.find((segment) => segment.id === 'main')?.points).toEqual(main.points);
  });

  it('validates two distinct junctions; advances 30 - (1000 - 990) = 20 m into loop; shortcut 100 + 500 = 600 < 900 - 100 = 800 m', () => {
    const { main, branch } = fixture();
    const network = parseRoadNetwork(assemble(main, branch));
    expect(network.junctions).toHaveLength(2);
    expect(new Set(network.junctions.map((junction) => junction.id)).size).toBe(2);
    expect(
      network.junctions.map((junction) =>
        junction.attachments.slice().sort((a, b) => a.segmentId.localeCompare(b.segmentId)),
      ),
    ).toEqual([
      [
        { segmentId: 'loop', distM: 0 },
        { segmentId: 'main', distM: 1000 },
      ],
      [
        { segmentId: 'loop', distM: 500 },
        { segmentId: 'main', distM: 100 },
      ],
    ]);
    const result = advance(network, { segmentId: 'main', distM: 990, dir: 1 }, 30);
    expect(result.pos).toEqual({ segmentId: 'loop', distM: 20, dir: 1 });
    expect(result.travelledM).toBe(30);
    expect(result.blocked).toBe(false);
    expect(result.crossedJunctionIds).toEqual([network.junctions[0]!.id]);
    expect(
      networkDistanceM(
        network,
        { segmentId: 'main', distM: 900, dir: 1 },
        { segmentId: 'main', distM: 100, dir: 1 },
      ),
    ).toBe(600);
  });

  it('resolves distM end to branch length = 400 + 100 = 500 m for a configured junction id', () => {
    const { main, branch } = fixture();
    const network = assemble(main, branch, [
      { segmentId: 'loop', distM: 'end', id: 'ten-junction' },
    ]);
    const junction = network.junctions.find((entry) => entry.id === 'ten-junction');
    if (!junction) throw new Error('Missing configured end junction: ten-junction');
    expect(junction.attachments).toContainEqual({ segmentId: 'loop', distM: 500 });
    expect(junction.attachments).toContainEqual({ segmentId: 'main', distM: 100 });
  });

  it('retains numeric junction ids at branch d = 0 and main d = 100', () => {
    const { main, branch } = fixture();
    const network = assemble(main, branch, [
      { segmentId: 'loop', distM: 0, id: 'numeric-start' },
      { segmentId: 'main', distM: 100, id: 'numeric-end' },
    ]);
    expect(network.junctions.map((junction) => junction.id)).toEqual([
      'numeric-start',
      'numeric-end',
    ]);
  });
});
