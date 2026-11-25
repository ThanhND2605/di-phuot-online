import { describe, expect, it } from 'vitest';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { NetworkRender, type NetworkChunk } from './network-render.ts';
import { buildRoadRibbon, type MeshData } from './road-ribbon.ts';
import { chunksInRange } from './route-sampling.ts';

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
const keys = (chunks: NetworkChunk[]) => chunks.map((c) => c.key);
it('covers every segment exactly, with unique keys and exact final distances', () => {
  const render = new NetworkRender(
    network([segment('a', 0, 0, 1, 0, 1251), segment('b', 0, 0, 0, 1, 730)]),
  );
  expect(render.chunks.map((c) => [c.key, c.fromDistM, c.toDistM])).toEqual([
    ['a:0', 0, 500],
    ['a:1', 500, 1000],
    ['a:2', 1000, 1251],
    ['b:0', 0, 500],
    ['b:1', 500, 730],
  ]);
  expect(new Set(keys(render.chunks)).size).toBe(5);
});
it('queries actual polylines in every nearby segment, excludes distant chunks, and is deterministic', () => {
  const render = new NetworkRender(
    network([
      segment('a', 0, 0, 1, 0, 2000),
      segment('b', 200, 0, 0, 1, 2000),
      segment('far', 0, 700, 1, 0, 1000),
    ]),
  );
  const output: NetworkChunk[] = [];
  render.query(0, 0, 550, output);
  expect(keys(output)).toEqual(['a:0', 'b:0', 'a:1', 'b:1']);
  render.query(0, 0, 550, output);
  expect(keys(output)).toEqual(['a:0', 'b:0', 'a:1', 'b:1']);
});
it('matches legacy selection far from junctions including exact chunk boundaries', () => {
  const render = new NetworkRender(network([segment('main', 0, 0, 1, 0, 10000)]));
  const output: NetworkChunk[] = [];
  const failures: unknown[] = [];
  for (const dist of [4000, 4123, 4500, 5555, 7000]) {
    render.query(dist, 0, 1500, output, 'main', dist, 1);
    const actual = output.map((c) => c.index).sort((a, b) => a - b);
    const expected = chunksInRange(dist, 1500, 10000);
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      failures.push({ dist, actual, expected });
  }
  expect(failures).toEqual([]);
});
it('prioritizes decreasing distances when travelling backwards', () => {
  const render = new NetworkRender(network([segment('a', 0, 0, 1, 0, 4000)]));
  const output: NetworkChunk[] = [];
  render.query(2000, 0, 1500, output, 'a', 2000, -1);
  expect(output[0]?.key).toBe('a:3');
  render.query(2000, 0, 1500, output, 'a', 2000, 1);
  expect(output[0]?.key).toBe('a:4');
});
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
describe.each([90, 40])('junction angle %d degrees', (angle) => {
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
  const render = new NetworkRender(
    network(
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
    ),
  );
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
      [main, 80],
      [main, 120],
      [branch, 20],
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
  it('preserves legacy vertices outside the junction chunk byte for byte', () => {
    const actual = render.build(render.chunks[1]!);
    const old = buildRoadRibbon(main.points, 500, 1000, { halfWidthM: 3.5, liftM: 0.15 });
    expect(actual).toEqual(old);
  });
});

it('queries a lookahead capsule including crossing branches, excluding bounding-circle false positives', () => {
  const render = new NetworkRender(
    network([
      segment('crossing', 400, -100, 0, 1, 200),
      segment('near', 100, 20, 1, 0, 200),
      segment('outside', 100, 70, 1, 0, 200),
    ]),
  );
  const output: NetworkChunk[] = [];
  render.queryLookahead(0, 0, 800, 0, 25, output);
  expect(keys(output)).toEqual(['crossing:0', 'near:0']);
});

it('keeps every original vertex beyond 50 m identical even in a trimmed chunk', () => {
  const main = segment('main', 0, 0, 1, 0, 500);
  main.points = Array.from({ length: 51 }, (_, i) => ({
    x: i * 10,
    y: Math.sin(i / 5),
    elevM: 10 + i * 0.11,
    distM: i * 10,
    lat: 0,
    lon: 0,
  }));
  const branch = segment('branch', 100, Math.sin(2), 0, 1, 100);
  const render = new NetworkRender(
    network(
      [main, branch],
      [
        {
          id: 'j',
          attachments: [
            { segmentId: 'main', distM: 100 },
            { segmentId: 'branch', distM: 0 },
          ],
        },
      ],
    ),
  );
  const mesh = render.build(render.chunks[0]!);
  const old = buildRoadRibbon(main.points, 0, 500, { halfWidthM: 3.5, liftM: 0.15 });
  expect(mesh.anchor).toEqual(old.anchor);
  const actual = new Set<string>();
  for (let i = 0; i < mesh.positions.length; i += 3)
    actual.add(Array.from(mesh.positions.slice(i, i + 3)).join(','));
  const missing: number[] = [];
  for (let station = 0; station < main.points.length; station++) {
    if (Math.abs(main.points[station]!.distM - 100) <= 50) continue;
    for (let side = 0; side < 2; side++) {
      const i = station * 6 + side * 3;
      if (!actual.has(Array.from(old.positions.slice(i, i + 3)).join(','))) missing.push(i);
    }
  }
  expect(missing).toEqual([]);
});
