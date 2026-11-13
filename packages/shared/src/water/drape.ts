import type { Vec2 } from '../geo/projection.ts';
import { clamp } from '../math/clamp.ts';
import type { MeshData } from '../world/road-ribbon.ts';
import type { WaterPoint } from './schema.ts';

export const WATER_STEP_M = 16;
export const WATER_MIN_DEPTH_M = 1.5;
export const WATER_MAX_DEPTH_M = 20;
export const WATER_SMOOTH_SAMPLES = 4;
export type HeightAt = (point: Vec2) => number | undefined;

function checkWidth(widthM: number): void {
  if (!Number.isFinite(widthM) || widthM <= 0) throw new RangeError('Invalid water width');
}

function tangent(points: readonly Vec2[], i: number, fallback: Vec2): Vec2 {
  const a = points[Math.max(0, i - 1)]!;
  const b = points[Math.min(points.length - 1, i + 1)]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  // A retraced bend has no neighbour chord; retain the containing segment direction.
  return length > 0 ? { x: dx / length, y: dy / length } : fallback;
}

export function drapeRiver(
  centerline: readonly Vec2[],
  widthM: number,
  heightAt: HeightAt,
  ceilingAt?: HeightAt,
): WaterPoint[][] {
  checkWidth(widthM);
  const line = centerline.filter(
    (p, i) => i === 0 || p.x !== centerline[i - 1]!.x || p.y !== centerline[i - 1]!.y,
  );
  if (line.length < 2) return [];
  const distances = [0];
  for (let i = 1; i < line.length; i++)
    distances.push(
      distances[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y),
    );
  const length = distances.at(-1)!;
  const count = Math.ceil(length / WATER_STEP_M);
  const samples: Vec2[] = [];
  const directions: Vec2[] = [];
  let segment = 0;
  for (let i = 0; i <= count; i++) {
    const s = (i * length) / count;
    while (segment < line.length - 2 && distances[segment + 1]! < s) segment++;
    const a = line[segment]!;
    const b = line[segment + 1]!;
    const span = distances[segment + 1]! - distances[segment]!;
    const t = (s - distances[segment]!) / span;
    samples.push(
      i === 0
        ? { ...line[0]! }
        : i === count
          ? { ...line.at(-1)! }
          : { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) },
    );
    directions.push({ x: (b.x - a.x) / span, y: (b.y - a.y) / span });
  }
  const runs: WaterPoint[][] = [];
  let run: { point: Vec2; floor: number; raw: number; ceiling: number | undefined }[] = [];
  const flush = () => {
    if (run.length >= 2)
      runs.push(
        run.map(({ point, floor, ceiling }, i) => {
          const window = run.slice(
            Math.max(0, i - WATER_SMOOTH_SAMPLES),
            i + WATER_SMOOTH_SAMPLES + 1,
          );
          const average = window.reduce((sum, p) => sum + p.raw, 0) / window.length;
          const level = Math.max(average, floor + WATER_MIN_DEPTH_M);
          return { ...point, levelM: ceiling === undefined ? level : Math.min(level, ceiling) };
        }),
      );
    run = [];
  };
  samples.forEach((point, i) => {
    const t = tangent(samples, i, directions[i]!);
    const heights = [-0.5, -0.25, 0, 0.25, 0.5].map((offset) =>
      heightAt({ x: point.x - t.y * widthM * offset, y: point.y + t.x * widthM * offset }),
    );
    const centre = heights[2];
    if (centre === undefined) {
      flush();
      return;
    }
    const floor = Math.min(...heights.filter((h): h is number => h !== undefined));
    const ceiling = ceilingAt?.(point);
    if (ceiling !== undefined && ceiling < floor + WATER_MIN_DEPTH_M) {
      flush();
      return;
    }
    // The lower bank is the spill level; using the higher bank floods the low side.
    const bank = Math.min(heights[0] ?? centre, heights[4] ?? centre);
    // Coarse terrain can put banks on cliff walls; cap inferred depth at 20 m.
    const raw = floor + clamp(bank - floor, WATER_MIN_DEPTH_M, WATER_MAX_DEPTH_M);
    run.push({
      point,
      floor,
      ceiling,
      raw: ceiling === undefined ? raw : Math.min(raw, ceiling),
    });
  });
  flush();
  return runs;
}

export function buildWaterRibbon(points: readonly WaterPoint[], widthM: number): MeshData {
  if (points.length < 2) throw new RangeError('Water ribbon needs at least two points');
  checkWidth(widthM);
  const first = points[0]!;
  const anchor = { x: first.x || 0, y: first.levelM || 0, z: -first.y || 0 };
  const positions = new Float32Array(points.length * 6);
  const normals = new Float32Array(points.length * 6);
  const uvs = new Float32Array(points.length * 4);
  const indices = new Uint32Array((points.length - 1) * 6);
  let distance = 0;
  points.forEach((p, i) => {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - p.x || p.x - prev.x;
    const dy = next.y - p.y || p.y - prev.y;
    const span = Math.hypot(dx, dy);
    const t = tangent(points, i, span > 0 ? { x: dx / span, y: dy / span } : { x: 1, y: 0 });
    distance += Math.hypot(p.x - prev.x, p.y - prev.y);
    for (let side = 0; side < 2; side++) {
      const offset = ((side === 0 ? 1 : -1) * widthM) / 2;
      const index = i * 6 + side * 3;
      positions.set(
        [
          p.x - anchor.x - t.y * offset || 0,
          p.levelM - anchor.y || 0,
          -p.y - anchor.z - t.x * offset || 0,
        ],
        index,
      );
      normals.set([0, 1, 0], index);
      uvs.set([side, distance / widthM], i * 4 + side * 2);
    }
    if (i < points.length - 1) {
      const a = i * 2;
      indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
    }
  });
  return { anchor, positions, normals, uvs, indices };
}
