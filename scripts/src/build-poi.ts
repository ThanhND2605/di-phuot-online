import {
  createLocalProjection,
  projectOntoPolyline,
  POI_KINDS,
  type LatLon,
  type Poi,
  type PoiKind,
  type Route,
  type RoadNetwork,
} from '@phuot/shared';

export type OverpassElement =
  | (LatLon & { type: 'node'; id: number; tags: Record<string, string> })
  | { type: 'way'; id: number; center: LatLon; tags: Record<string, string> };

export interface ManualPoi extends LatLon {
  slug: string;
  kind: PoiKind;
  name: string;
}

export function classifyElement(tags: Record<string, string>): PoiKind | undefined {
  if (tags.amenity === 'fuel') return 'fuel';
  if (
    tags.shop === 'motorcycle_repair' ||
    tags.shop === 'motorcycle' ||
    tags.craft === 'motorcycle_repair' ||
    tags['service:vehicle:motorcycle'] === 'yes'
  )
    return 'repair';
  if (['restaurant', 'cafe', 'fast_food'].includes(tags.amenity ?? '')) return 'food';
  if (['guest_house', 'hostel', 'hotel', 'motel'].includes(tags.tourism ?? '')) return 'lodging';
  return undefined;
}

export function buildPois(
  elements: OverpassElement[],
  route: Pick<Route, 'origin' | 'points' | 'lengthM'>,
  supplements?: ManualPoi[],
): { pois: Poi[]; gaps: Record<PoiKind, number> } {
  const projection = createLocalProjection(route.origin);
  const candidates: Poi[] = [];
  const add = (identity: Pick<Poi, 'id' | 'osmId' | 'kind' | 'name'>, position: LatLon): void => {
    const projected = projectOntoPolyline(route.points, projection.toLocal(position));
    if (projected.offset > 300) return;
    // Interpolate recorded route distance: rounded x/y may differ slightly from distM.
    const a = route.points[projected.segmentIndex]!;
    const b = route.points[projected.segmentIndex + 1]!;
    candidates.push({
      ...identity,
      lat: position.lat,
      lon: position.lon,
      distM: a.distM + projected.t * (b.distM - a.distM),
      offsetM: projected.offset,
    });
  };
  for (const element of elements) {
    const kind = classifyElement(element.tags);
    if (kind === undefined) continue;
    add(
      {
        id: `${kind}-${element.type}-${element.id}`,
        osmId: `${element.type}/${element.id}`,
        kind,
        name: element.tags['name:vi'] ?? element.tags.name ?? '',
      },
      element.type === 'node' ? element : element.center,
    );
  }
  for (const manual of supplements ?? []) {
    add(
      {
        id: `${manual.kind}-manual-${manual.slug}`,
        osmId: `manual/${manual.slug}`,
        kind: manual.kind,
        name: manual.name,
      },
      manual,
    );
  }
  const byDistance = (a: Poi, b: Poi): number =>
    a.distM - b.distM || a.id.localeCompare(b.id, 'en');
  const prefer = (a: Poi, b: Poi): number =>
    Number(Boolean(b.name.trim())) - Number(Boolean(a.name.trim())) ||
    a.offsetM - b.offsetM ||
    a.id.localeCompare(b.id, 'en');
  candidates.sort(byDistance);
  const kept = new Map<PoiKind, Poi[]>();
  for (const candidate of candidates) {
    const group = kept.get(candidate.kind) ?? [];
    const previous = group.at(-1);
    // Compare against the retained representative, never a discarded chain member.
    // Allow nanometre-scale projection roundoff at the strict 100 m boundary.
    if (previous && candidate.distM - previous.distM < 100 - 1e-8) {
      if (prefer(candidate, previous) < 0) group[group.length - 1] = candidate;
    } else group.push(candidate);
    kept.set(candidate.kind, group);
  }
  const gaps = { fuel: 0, food: 0, lodging: 0, repair: 0 };
  for (const kind of POI_KINDS) {
    let previous = 0;
    let largest = 0;
    for (const poi of kept.get(kind) ?? []) {
      largest = Math.max(largest, poi.distM - previous);
      previous = poi.distM;
    }
    gaps[kind] = Math.max(largest, route.lengthM - previous) / 1000;
  }
  return { pois: [...kept.values()].flat().sort(byDistance), gaps };
}

export function buildNetworkPois(
  elements: OverpassElement[],
  network: RoadNetwork,
  supplements?: ManualPoi[],
): { pois: Poi[]; gaps: Record<string, Record<PoiKind, number>> } {
  const projection = createLocalProjection(network.origin);
  const assignedElements = network.segments.map(() => [] as OverpassElement[]);
  const assignedSupplements = network.segments.map(() => [] as ManualPoi[]);
  const segmentIndex = (position: LatLon): number | undefined => {
    const local = projection.toLocal(position);
    let nearest: number | undefined;
    let offset = Infinity;
    for (const [index, segment] of network.segments.entries()) {
      const projected = projectOntoPolyline(segment.points, local);
      // Keep the first segment (main) on ties, allowing projection roundoff.
      if (projected.offset <= 300 && projected.offset < offset - 1e-8) {
        nearest = index;
        offset = projected.offset;
      }
    }
    return nearest;
  };
  for (const element of elements) {
    const index = segmentIndex(element.type === 'node' ? element : element.center);
    if (index !== undefined) assignedElements[index]!.push(element);
  }
  for (const manual of supplements ?? []) {
    const index = segmentIndex(manual);
    if (index !== undefined) assignedSupplements[index]!.push(manual);
  }
  const pois: Poi[] = [];
  const gaps: Record<string, Record<PoiKind, number>> = {};
  for (const [index, segment] of network.segments.entries()) {
    // Deduplicate only within the owning segment; nearby junctions must not steal POIs.
    const built = buildPois(
      assignedElements[index]!,
      { ...segment, origin: network.origin },
      assignedSupplements[index]!,
    );
    gaps[segment.id] = built.gaps;
    pois.push(...built.pois.map((poi) => (index === 0 ? poi : { ...poi, segmentId: segment.id })));
  }
  return { pois, gaps };
}
