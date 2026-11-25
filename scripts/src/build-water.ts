import {
  createLocalProjection,
  drapeRiver,
  polylineLength,
  type HeightAt,
  type LatLon,
  type River,
  type Vec2,
  type WaterPoint,
} from '@phuot/shared';
import type { OsmWay } from './overpass.ts';

export interface WaterConfig {
  widths: Readonly<Record<string, number>>;
  defaultWidthM: number;
}

// Round up the road grading radius: 3.5 m half-road + 4 m shoulder + 24 m blend.
export const ROAD_MARGIN_M = 32;
// Keep the water surface 1.5 m below the road surface near that graded corridor.
export const ROAD_FREEBOARD_M = 1.5;
// Branch terrain must not expand the rivers retained along the original route.
export const WATER_CORRIDOR_M = 2200;

interface RoadPoint {
  x: number;
  y: number;
  elevM: number;
}

function roadSegments<T extends Vec2>(points: readonly T[]) {
  return points.slice(1).map((b, i) => {
    const a = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return {
      a,
      b,
      dx,
      dy,
      lengthSquared: dx * dx + dy * dy,
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxY: Math.max(a.y, b.y),
    };
  });
}

type Segment = ReturnType<typeof roadSegments<Vec2>>[number];

function nearbyFraction(s: Segment, point: Vec2, radiusSquared: number): number | undefined {
  // The box lower bound rejects distant segments before doing a projection.
  const boxDx = Math.max(s.minX - point.x, 0, point.x - s.maxX);
  const boxDy = Math.max(s.minY - point.y, 0, point.y - s.maxY);
  if (boxDx * boxDx + boxDy * boxDy > radiusSquared) return undefined;
  const t =
    s.lengthSquared === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((point.x - s.a.x) * s.dx + (point.y - s.a.y) * s.dy) / s.lengthSquared),
        );
  const dx = point.x - (s.a.x + t * s.dx);
  const dy = point.y - (s.a.y + t * s.dy);
  return dx * dx + dy * dy <= radiusSquared ? t : undefined;
}

function segmentLookup<T extends Segment>(segments: readonly T[], radius: number) {
  const cellSize = Math.max(256, radius);
  const cells = new Map<string, T[]>();
  // Expanded boxes put every potentially reachable edge in the point's cell, avoiding
  // a full scan of the smoothed network for each water sample and corridor check.
  for (const s of segments) {
    const minX = Math.floor((s.minX - radius) / cellSize);
    const maxX = Math.floor((s.maxX + radius) / cellSize);
    const minY = Math.floor((s.minY - radius) / cellSize);
    const maxY = Math.floor((s.maxY + radius) / cellSize);
    for (let iy = minY; iy <= maxY; iy++) {
      for (let ix = minX; ix <= maxX; ix++) {
        const key = `${ix}:${iy}`;
        const candidates = cells.get(key);
        if (candidates === undefined) cells.set(key, [s]);
        else candidates.push(s);
      }
    }
  }
  return (point: Vec2): readonly T[] =>
    cells.get(`${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}`) ?? [];
}

function roadCeiling(roads: readonly (readonly RoadPoint[])[]): (widthM: number) => HeightAt {
  // Build edges per road to avoid a fictitious ceiling between disconnected roads.
  const segments = roads.flatMap((points) => roadSegments(points));
  const byWidth = new Map<number, HeightAt>();
  return (widthM) => {
    const cached = byWidth.get(widthM);
    if (cached !== undefined) return cached;
    const radius = widthM / 2 + ROAD_MARGIN_M;
    const radiusSquared = radius * radius;
    const candidatesAt = segmentLookup(segments, radius);
    const ceiling: HeightAt = (point) => {
      // Lowest road within reach, not the nearest: a hairpin puts two levels beside one river.
      let elevation: number | undefined;
      for (const s of candidatesAt(point)) {
        const t = nearbyFraction(s, point, radiusSquared);
        if (t === undefined) continue;
        const here = s.a.elevM + t * (s.b.elevM - s.a.elevM);
        elevation = elevation === undefined ? here : Math.min(elevation, here);
      }
      return elevation === undefined ? undefined : elevation - ROAD_FREEBOARD_M;
    };
    byWidth.set(widthM, ceiling);
    return ceiling;
  };
}

export function buildWater(
  ways: readonly OsmWay[],
  route: {
    origin: LatLon;
    points?: readonly RoadPoint[];
    extraRoads?: readonly (readonly RoadPoint[])[];
  },
  heightAt: HeightAt,
  config: WaterConfig,
): River[] {
  const sorted = ways.filter((way) => way.tags.waterway === 'river').sort((a, b) => a.id - b.id);
  const nameOf = (way: OsmWay) => way.tags.name ?? '';
  const successors = new Map<string, OsmWay[]>();
  const key = (name: string, node: number | undefined) => JSON.stringify([name, node]);
  const ends = new Set(sorted.map((way) => key(nameOf(way), way.nodes.at(-1))));
  for (const way of sorted) {
    const start = key(nameOf(way), way.nodes[0]);
    const candidates = successors.get(start) ?? [];
    candidates.push(way);
    successors.set(start, candidates);
  }
  const starts = sorted.filter((way) => !ends.has(key(nameOf(way), way.nodes[0])));
  const used = new Set<number>();
  const projection = createLocalProjection(route.origin);
  const ceilingForWidth = roadCeiling([route.points ?? [], ...(route.extraRoads ?? [])]);
  const mainSegments = roadSegments(route.points ?? []);
  const corridorCandidatesAt = segmentLookup(mainSegments, WATER_CORRIDOR_M);
  const splitCorridor = (run: WaterPoint[]): WaterPoint[][] => {
    if (mainSegments.length === 0) return [run];
    const runs: WaterPoint[][] = [];
    let kept: WaterPoint[] = [];
    for (const point of run) {
      if (
        corridorCandidatesAt(point).some(
          (s) => nearbyFraction(s, point, WATER_CORRIDOR_M ** 2) !== undefined,
        )
      ) {
        kept.push(point);
      } else if (kept.length > 0) {
        runs.push(kept);
        kept = [];
      }
    }
    if (kept.length > 0) runs.push(kept);
    return runs;
  };
  const chains: { id: number; rivers: River[] }[] = [];
  // Sources get first claim at confluences; leftovers and cycles start by numeric ID.
  for (const first of [...starts, ...sorted]) {
    if (used.has(first.id)) continue;
    const geometry: LatLon[] = [];
    let current: OsmWay | undefined = first;
    while (current !== undefined) {
      used.add(current.id);
      geometry.push(...(geometry.length ? current.geometry.slice(1) : current.geometry));
      current = successors
        .get(key(nameOf(first), current.nodes.at(-1)))
        ?.find((way) => !used.has(way.id));
    }
    const name = nameOf(first);
    const widthM = config.widths[name] ?? config.defaultWidthM;
    const round = (value: number) => Math.round(value * 10) / 10;
    const rivers = drapeRiver(
      geometry.map(projection.toLocal),
      widthM,
      heightAt,
      ceilingForWidth(widthM),
    )
      // Split before length filtering and numbering, just as for gaps at road crossings.
      .flatMap(splitCorridor)
      .filter((run) => polylineLength(run) >= 100)
      .map((points, i) => ({
        id: `way/${first.id}#${i}`,
        name,
        widthM: round(widthM),
        points: points.map((p) => ({ x: round(p.x), y: round(p.y), levelM: round(p.levelM) })),
      }));
    chains.push({ id: first.id, rivers });
  }
  return chains.sort((a, b) => a.id - b.id).flatMap((chain) => chain.rivers);
}
