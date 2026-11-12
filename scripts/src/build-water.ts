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

export function buildWater(
  ways: readonly OsmWay[],
  route: { origin: LatLon },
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
    const rivers = drapeRiver(geometry.map(projection.toLocal), widthM, heightAt)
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
