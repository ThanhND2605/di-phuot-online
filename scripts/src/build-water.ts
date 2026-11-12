import {
  createLocalProjection,
  drapeRiver,
  polylineLength,
  type HeightAt,
  type LatLon,
  type River,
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

interface RoadPoint {
  x: number;
  y: number;
  elevM: number;
}

function roadCeiling(points: readonly RoadPoint[]): (widthM: number) => HeightAt {
  const segments = points.slice(1).map((b, i) => {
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
  return (widthM) => (point) => {
    const radius = widthM / 2 + ROAD_MARGIN_M;
    let nearestSquared = radius * radius;
    let elevation: number | undefined;
    for (const s of segments) {
      // The box lower bound rejects distant segments before doing a projection.
      const boxDx = Math.max(s.minX - point.x, 0, point.x - s.maxX);
      const boxDy = Math.max(s.minY - point.y, 0, point.y - s.maxY);
      if (boxDx * boxDx + boxDy * boxDy > nearestSquared) continue;
      const t =
        s.lengthSquared === 0
          ? 0
          : Math.min(
              1,
              Math.max(0, ((point.x - s.a.x) * s.dx + (point.y - s.a.y) * s.dy) / s.lengthSquared),
            );
      const dx = point.x - (s.a.x + t * s.dx);
      const dy = point.y - (s.a.y + t * s.dy);
      const distanceSquared = dx * dx + dy * dy;
      if (
        distanceSquared < nearestSquared ||
        (elevation === undefined && distanceSquared === nearestSquared)
      ) {
        nearestSquared = distanceSquared;
        elevation = s.a.elevM + t * (s.b.elevM - s.a.elevM);
      }
    }
    return elevation === undefined ? undefined : elevation - ROAD_FREEBOARD_M;
  };
}

export function buildWater(
  ways: readonly OsmWay[],
  route: { origin: LatLon; points?: readonly RoadPoint[] },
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
  const ceilingForWidth =
    route.points !== undefined && route.points.length >= 2 ? roadCeiling(route.points) : undefined;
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
      ceilingForWidth?.(widthM),
    )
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
