import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { junctionCutReach, NetworkRender } from './network-render.ts';
import { buildRoadRibbon, type MeshData } from './road-ribbon.ts';

function segment(
  id: string,
  x: number,
  y: number,
  dx: number,
  dy: number,
  lengthM: number,
  elevM = 0,
): NetworkSegment {
  return {
    id,
    name: id,
    lengthM,
    stops: [],
    points: [0, lengthM].map((distM) => ({
      x: x + dx * distM,
      y: y + dy * distM,
      elevM: elevM + distM * 0.01,
      distM,
      lat: 0,
      lon: 0,
    })),
  };
}
function network(
  segments: NetworkSegment[],
  junctions: RoadNetwork['junctions'] = [],
): RoadNetwork {
  return {
    schemaVersion: 1,
    id: 'test',
    name: 'Test',
    origin: { lat: 0, lon: 0 },
    generatedAt: '2026-01-01T00:00:00Z',
    attribution: ['test'],
    segments,
    junctions,
  };
}
type P = { x: number; y: number; z: number };
function triangles(mesh: MeshData): P[][] {
  const vertex = (i: number): P => ({
    x: mesh.anchor.x + mesh.positions[i * 3]!,
    y: mesh.anchor.y + mesh.positions[i * 3 + 1]!,
    z: mesh.anchor.z + mesh.positions[i * 3 + 2]!,
  });
  const result: P[][] = [];
  for (let i = 0; i < mesh.indices.length; i += 3)
    result.push([
      vertex(mesh.indices[i]!),
      vertex(mesh.indices[i + 1]!),
      vertex(mesh.indices[i + 2]!),
    ]);
  return result;
}
const cross = (a: P, b: P, c: P) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
function overlap(a: P[], b: P[]) {
  let polygon = a;
  const sign = Math.sign(cross(b[0]!, b[1]!, b[2]!));
  for (let i = 0; i < 3; i++) {
    const start = b[i]!;
    const end = b[(i + 1) % 3]!;
    const output: P[] = [];
    for (let j = 0; j < polygon.length; j++) {
      const p = polygon[j]!;
      const q = polygon[(j + 1) % polygon.length]!;
      const dp = sign * cross(start, end, p);
      const dq = sign * cross(start, end, q);
      if (dp >= 0) output.push(p);
      if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
        const t = dp / (dp - dq);
        output.push({ x: p.x + t * (q.x - p.x), y: 0, z: p.z + t * (q.z - p.z) });
      }
    }
    polygon = output;
  }
  return (
    Math.abs(
      polygon.reduce((sum, p, i) => {
        const q = polygon[(i + 1) % polygon.length]!;
        return sum + p.x * q.z - q.x * p.z;
      }, 0),
    ) / 2
  );
}
describe.each([10, 15, 20, 25, 40, 90])('junction angle %d degrees', (angle) => {
  const main = segment('main', -100, 0, 1, 0, 1000, 10);
  // Exercise the schema's XY tolerance and unrestricted elevation mismatch.
  const branch = segment(
    'branch',
    0.06,
    0,
    Math.cos((angle * Math.PI) / 180),
    Math.sin((angle * Math.PI) / 180),
    200,
    30,
  );
  const roads = network(
    [main, branch],
    [
      {
        id: 'junction',
        attachments: [
          { segmentId: 'main', distM: 100 },
          { segmentId: 'branch', distM: 0 },
        ],
      },
    ],
  );
  const reach = junctionCutReach(roads, roads.junctions[0]!);
  const render = new NetworkRender(roads);
  it('has no triangle overlap and shares each trimmed gate in XYZ', () => {
    const ts = render.chunks.flatMap((c) => triangles(render.build(c)));
    const violations: unknown[] = [];
    for (let i = 0; i < ts.length; i++)
      for (let j = i + 1; j < ts.length; j++) {
        const area = overlap(ts[i]!, ts[j]!);
        if (area > 1e-3) violations.push({ i, j, area });
      }
    expect(violations).toEqual([]);
    const vertices = ts.flat();
    const gaps: number[] = [];
    const heights: number[] = [];
    const edgeCounts: number[] = [];
    for (const [s, d] of [
      [main, 100 - reach],
      [main, 100 + reach],
      [branch, reach],
    ] as const) {
      const gate = buildRoadRibbon(s.points, d, d + 0.01, { halfWidthM: 3.5, liftM: 0.15 });
      const gateEnds = [0, 1].map((side) => ({
        x: gate.anchor.x + gate.positions[side * 3]!,
        z: gate.anchor.z + gate.positions[side * 3 + 2]!,
      }));
      edgeCounts.push(
        ts.filter((triangle) =>
          gateEnds.every((end) =>
            triangle.some((v) => Math.hypot(v.x - end.x, v.z - end.z) <= 0.05),
          ),
        ).length,
      );
      for (let side = 0; side < 2; side++) {
        const x = gate.anchor.x + gate.positions[side * 3]!;
        const z = gate.anchor.z + gate.positions[side * 3 + 2]!;
        const y = gate.anchor.y + gate.positions[side * 3 + 1]!;
        const matches = vertices.filter((v) => Math.hypot(v.x - x, v.z - z) <= 0.05);
        gaps.push(matches.length);
        heights.push(...matches.map((v) => Math.abs(v.y - y)));
      }
    }
    expect(gaps.every((n) => n >= 2)).toBe(true);
    expect(edgeCounts).toEqual([2, 2, 2]);
    expect(Math.max(...heights)).toBeLessThanOrEqual(0.05);
  });
  it('uses the width and angle while retaining the legacy 20 m cut', () => {
    if (angle >= 25) expect(reach).toBe(20);
    else {
      expect(reach).toBeGreaterThanOrEqual(7 / Math.sin((angle * Math.PI) / 180));
      expect(reach).toBeLessThanOrEqual(50);
    }
  });
  it('preserves legacy vertices outside the junction chunk byte for byte', () => {
    const actual = render.build(render.chunks[1]!);
    const old = buildRoadRibbon(main.points, 500, 1000, { halfWidthM: 3.5, liftM: 0.15 });
    expect(actual).toEqual(old);
  });
});

// Include terminal attachments and several arms: use the closest outgoing pair,
// not the segment travel direction or the first two attachments.
describe.each([1.75, 3.5, 5])('half width %d m', (halfWidthM) => {
  it('scales reach with width for a reversed terminal arm among multiple arms', () => {
    const angle = (15 * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const roads = network(
      [
        segment('north', 0, 0, 0, 1, 200),
        segment('east', 0, 0, 1, 0, 200),
        segment('terminal', dx * 200, dy * 200, -dx, -dy, 200),
      ],
      [
        {
          id: 'junction',
          attachments: [
            { segmentId: 'north', distM: 0 },
            { segmentId: 'east', distM: 0 },
            { segmentId: 'terminal', distM: 200 },
          ],
        },
      ],
    );
    expect(junctionCutReach(roads, roads.junctions[0]!, halfWidthM)).toBeCloseTo(
      Math.max(20, (2 * halfWidthM) / Math.sin(angle) + 0.25),
      10,
    );
  });
});

describe.each([0, 0.001, 1, 5])('very narrow angle %d degrees', (angle) => {
  it('bounds the desired cut at 50 m, including parallel arms', () => {
    const roads = network(
      [
        segment('main', 0, 0, 1, 0, 200),
        segment(
          'branch',
          0,
          0,
          Math.cos((angle * Math.PI) / 180),
          Math.sin((angle * Math.PI) / 180),
          200,
        ),
      ],
      [
        {
          id: 'junction',
          attachments: [
            { segmentId: 'main', distM: 0 },
            { segmentId: 'branch', distM: 0 },
          ],
        },
      ],
    );
    expect(junctionCutReach(roads, roads.junctions[0]!)).toBe(50);
  });
});

it('keeps a straight continuation at 20 m instead of dividing by sin(pi)', () => {
  const roads = network(
    [segment('east', 0, 0, 1, 0, 200), segment('west', 0, 0, -1, 0, 200)],
    [
      {
        id: 'junction',
        attachments: [
          { segmentId: 'east', distM: 0 },
          { segmentId: 'west', distM: 0 },
        ],
      },
    ],
  );
  expect(junctionCutReach(roads, roads.junctions[0]!)).toBe(20);
});
