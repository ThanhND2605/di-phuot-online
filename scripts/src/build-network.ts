import {
  parseRoadNetwork,
  type Junction,
  type NetworkSegment,
  type RoadNetwork,
  type Route,
  type Vec2,
} from '@phuot/shared';

type Point = Vec2 & { distM: number };

export function projectOntoPolyline(
  points: readonly Point[],
  target: Vec2,
): { distM: number; offsetM: number } {
  if (points.length < 2) throw new Error('Polyline needs at least two points');
  let best = { distM: 0, offsetM: Infinity };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const squared = dx * dx + dy * dy;
    const t =
      squared === 0
        ? 0
        : Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / squared));
    const offsetM = Math.hypot(target.x - a.x - t * dx, target.y - a.y - t * dy);
    if (offsetM < best.offsetM) best = { distM: a.distM + t * (b.distM - a.distM), offsetM };
  }
  return best;
}

function pointAt(segment: NetworkSegment, distM: number): Route['points'][number] {
  const end = segment.points.findIndex((point) => point.distM >= distM);
  if (end <= 0) return { ...segment.points[0]! };
  const a = segment.points[end - 1]!;
  const b = segment.points[end]!;
  const t = (distM - a.distM) / (b.distM - a.distM);
  return {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y),
    lat: a.lat + t * (b.lat - a.lat),
    lon: a.lon + t * (b.lon - a.lon),
    elevM: a.elevM + t * (b.elevM - a.elevM),
    distM,
  };
}

export function assembleNetwork(input: {
  id: string;
  name: string;
  attribution: string[];
  generatedAt: string;
  main: Route;
  branches: Route[];
  snapM?: number;
  junctionIds?: { segmentId: string; distM: number | 'end'; id: string }[];
}): RoadNetwork {
  const snapM = input.snapM ?? 5;
  if (!Number.isFinite(snapM) || snapM <= 0) throw new Error('snapM must be positive and finite');
  const routes = [input.main, ...input.branches];
  for (const route of routes) {
    if (route.origin.lat !== input.main.origin.lat || route.origin.lon !== input.main.origin.lon)
      throw new Error(`Different origin: ${route.id}`);
  }
  const segments = routes.map(({ id, name, lengthM, points, stops }) =>
    structuredClone({ id, name, lengthM, points, stops }),
  );
  type Attachment = Junction['attachments'][number];
  const locations = new Map<string, Attachment>();
  const parents = new Map<string, string>();
  const key = (a: Attachment): string => `${a.segmentId}:${a.distM}`;
  const add = (a: Attachment): string => {
    const k = key(a);
    locations.set(k, a);
    if (!parents.has(k)) parents.set(k, k);
    return k;
  };
  const root = (k: string): string => {
    const parent = parents.get(k)!;
    if (parent === k) return k;
    const found = root(parent);
    parents.set(k, found);
    return found;
  };
  for (const branch of segments.slice(1)) {
    for (const endpoint of [branch.points[0]!, branch.points.at(-1)!]) {
      for (const other of segments) {
        if (other.id === branch.id) continue;
        const projected = projectOntoPolyline(other.points, endpoint);
        if (projected.offsetM > snapM) continue;
        // Nearby ends represent one topological location even if the closest projection is interior.
        const nearEnd = [other.points[0]!, other.points.at(-1)!].find(
          (point) => Math.hypot(point.x - endpoint.x, point.y - endpoint.y) <= snapM,
        );
        const a = add({ segmentId: branch.id, distM: endpoint.distM });
        const b = add({ segmentId: other.id, distM: nearEnd?.distM ?? projected.distM });
        parents.set(root(b), root(a));
      }
    }
  }
  const groups = new Map<string, Attachment[]>();
  for (const [k, location] of locations) {
    const group = root(k);
    const entries = groups.get(group) ?? [];
    entries.push(location);
    groups.set(group, entries);
  }
  const junctions: Junction[] = [];
  for (const attachments of groups.values()) {
    const ordered = attachments
      .slice()
      .sort(
        (a, b) =>
          segments.findIndex((s) => s.id === a.segmentId) -
          segments.findIndex((s) => s.id === b.segmentId),
      );
    const anchorAttachment =
      ordered.find((a) => {
        const segment = segments.find((s) => s.id === a.segmentId)!;
        return a.distM > 0 && a.distM < segment.lengthM;
      }) ??
      // At main endpoints, anchor to the preserved main geometry and elevation.
      ordered.find((a) => a.segmentId === input.main.id) ??
      ordered[0]!;
    const anchor = pointAt(
      segments.find((s) => s.id === anchorAttachment.segmentId)!,
      anchorAttachment.distM,
    );
    for (const a of attachments) {
      const segment = segments.find((s) => s.id === a.segmentId)!;
      if (segment.id === input.main.id) continue;
      const index =
        a.distM === 0 ? 0 : a.distM === segment.lengthM ? segment.points.length - 1 : -1;
      if (index < 0) continue;
      const original = segment.points[index]!;
      if (Math.hypot(original.x - anchor.x, original.y - anchor.y) > snapM)
        throw new Error(`Junction exceeds snapM: ${segment.id}`);
      // Preserve chainages for attachments and saves while removing geometry and elevation seams.
      segment.points[index] = { ...anchor, distM: original.distM };
    }
    const configured = input.junctionIds?.find((entry) =>
      attachments.some(
        (a) =>
          a.segmentId === entry.segmentId &&
          // Resolve endpoint aliases against this segment, not the main route.
          a.distM ===
            (entry.distM === 'end'
              ? segments.find((segment) => segment.id === entry.segmentId)?.lengthM
              : entry.distM),
      ),
    );
    junctions.push({ id: configured?.id ?? `junction-${junctions.length + 1}`, attachments });
  }
  for (const branch of input.branches) {
    if (
      !junctions.some((j) => j.attachments.some((a) => a.segmentId === branch.id && a.distM === 0))
    )
      throw new Error(`Disconnected branch start: ${branch.id}`);
  }
  return parseRoadNetwork({
    schemaVersion: 1,
    id: input.id,
    name: input.name,
    attribution: input.attribution,
    generatedAt: input.generatedAt,
    origin: input.main.origin,
    segments,
    junctions,
  });
}
