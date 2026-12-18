import { sampleRouteAt } from '../world/route-sampling.ts';
import type { Junction, NetworkSegment, RoadNetwork } from './schema.ts';

export type Dir = 1 | -1;
export interface NetPos {
  segmentId: string;
  distM: number;
  dir: Dir;
}
export interface JunctionExit extends NetPos {
  junctionId: string;
  turn: 'straight' | 'left' | 'right';
  headingDeltaRad: number;
}
export interface AdvanceResult {
  pos: NetPos;
  travelledM: number;
  crossedJunctionIds: string[];
  blocked: boolean;
}
export interface JunctionAhead {
  junctionId: string;
  distanceM: number;
  exits: JunctionExit[];
}
export type ChooseExit = (exits: JunctionExit[]) => JunctionExit | undefined;

interface Attachment {
  junctionId: string;
  distM: number;
}
interface SegmentIndex {
  segment: NetworkSegment;
  attachments: Attachment[];
}
interface NetworkIndex {
  segments: Map<string, SegmentIndex>;
  junctions: Map<string, Junction>;
}

// Networks are immutable snapshots: identity caching avoids rebuilding lookup tables per frame.
const indices = new WeakMap<RoadNetwork, NetworkIndex>();
function indexFor(network: RoadNetwork): NetworkIndex {
  const cached = indices.get(network);
  if (cached) return cached;
  const segments = new Map<string, SegmentIndex>(
    network.segments.map((segment) => [segment.id, { segment, attachments: [] }]),
  );
  const junctions = new Map(network.junctions.map((junction) => [junction.id, junction]));
  for (const junction of network.junctions) {
    for (const attachment of junction.attachments) {
      segments.get(attachment.segmentId)!.attachments.push({
        junctionId: junction.id,
        distM: attachment.distM,
      });
    }
  }
  for (const entry of segments.values()) entry.attachments.sort((a, b) => a.distM - b.distM);
  const index = { segments, junctions };
  indices.set(network, index);
  return index;
}

function validatePosition(index: NetworkIndex, pos: NetPos): SegmentIndex {
  const entry = index.segments.get(pos.segmentId);
  if (!entry) throw new Error(`Unknown segment: ${pos.segmentId}`);
  if (!Number.isFinite(pos.distM) || pos.distM < 0 || pos.distM > entry.segment.lengthM) {
    throw new RangeError('Position distance must be within the segment');
  }
  return entry;
}

function validateDistance(distanceM: number): void {
  if (!Number.isFinite(distanceM) || distanceM < 0) {
    throw new RangeError('Travel distance must be finite and nonnegative');
  }
}

function nextAttachment(
  entry: SegmentIndex,
  pos: NetPos,
  strictlyAhead = false,
): Attachment | undefined {
  const { attachments, segment } = entry;
  const outward =
    !strictlyAhead && (pos.dir === 1 ? pos.distM === segment.lengthM : pos.distM === 0);
  let low = 0;
  let high = attachments.length;
  // Choose the open start interval except when an outward endpoint must transfer segments.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const distance = attachments[mid]!.distM;
    const skipEqual = pos.dir === 1 ? !outward : outward;
    if (distance < pos.distM || (distance === pos.distM && skipEqual)) low = mid + 1;
    else high = mid;
  }
  return attachments[pos.dir === 1 ? low : low - 1];
}

// Routing must leave the current junction before it can turn again, even at an endpoint.
export function nextAttachmentAhead(network: RoadNetwork, pos: NetPos): Attachment | undefined {
  const entry = validatePosition(indexFor(network), pos);
  const next = nextAttachment(entry, pos, true);
  return next ? { ...next } : undefined;
}

function heading(segment: NetworkSegment, fromM: number, toM: number): number {
  const from = sampleRouteAt(segment.points, Math.max(0, Math.min(segment.lengthM, fromM)));
  const to = sampleRouteAt(segment.points, Math.max(0, Math.min(segment.lengthM, toM)));
  // Local y points north, so positive angular change means a left turn.
  return Math.atan2(to.y - from.y, to.x - from.x);
}

export function junctionExits(
  network: RoadNetwork,
  junctionId: string,
  incoming: NetPos,
): JunctionExit[] {
  const index = indexFor(network);
  const { segment } = validatePosition(index, incoming);
  const junction = index.junctions.get(junctionId);
  if (!junction) throw new Error(`Unknown junction: ${junctionId}`);
  const arrival = junction.attachments.find((a) => a.segmentId === incoming.segmentId);
  if (!arrival) throw new Error('Incoming segment is not attached to the junction');
  const incomingHeading = heading(segment, arrival.distM - incoming.dir * 25, arrival.distM);
  const exits: JunctionExit[] = [];
  for (const attachment of junction.attachments) {
    const road = index.segments.get(attachment.segmentId)!.segment;
    for (const dir of [1, -1] as const) {
      if (dir === 1 ? attachment.distM >= road.lengthM : attachment.distM <= 0) continue;
      if (road.id === incoming.segmentId && dir === -incoming.dir) continue;
      let delta = heading(road, attachment.distM, attachment.distM + dir * 25) - incomingHeading;
      // atan2 gives headings in [-pi, pi]; their difference needs at most one wrap.
      if (delta <= -Math.PI) delta += 2 * Math.PI;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      exits.push({
        junctionId,
        segmentId: road.id,
        distM: attachment.distM,
        dir,
        turn: Math.abs(delta) < Math.PI / 6 ? 'straight' : delta > 0 ? 'left' : 'right',
        headingDeltaRad: delta,
      });
    }
  }
  return exits.sort((a, b) => Math.abs(a.headingDeltaRad) - Math.abs(b.headingDeltaRad));
}

export function advance(
  network: RoadNetwork,
  start: NetPos,
  deltaM: number,
  choose?: ChooseExit,
): AdvanceResult {
  validateDistance(deltaM);
  const index = indexFor(network);
  validatePosition(index, start);
  let pos = { ...start };
  let remainingM = deltaM;
  const crossedJunctionIds: string[] = [];
  let blocked = false;
  while (remainingM > 0) {
    const entry = index.segments.get(pos.segmentId)!;
    const next = nextAttachment(entry, pos);
    const toJunctionM = next ? (next.distM - pos.distM) * pos.dir : Infinity;
    if (next && toJunctionM <= remainingM) {
      remainingM -= toJunctionM;
      pos = { ...pos, distM: next.distM };
      crossedJunctionIds.push(next.junctionId);
      const exits = junctionExits(network, next.junctionId, pos);
      const chosen = choose?.(exits);
      // Resolve to a canonical exit so a chooser cannot supply an invalid distance.
      const exit =
        exits.find(
          (candidate) =>
            candidate.junctionId === chosen?.junctionId &&
            candidate.segmentId === chosen.segmentId &&
            candidate.dir === chosen.dir,
        ) ?? exits[0];
      if (!exit) {
        blocked = true;
        break;
      }
      pos = { segmentId: exit.segmentId, distM: exit.distM, dir: exit.dir };
    } else {
      const endM = pos.dir === 1 ? entry.segment.lengthM : 0;
      const availableM = Math.abs(endM - pos.distM);
      const movedM = Math.min(remainingM, availableM);
      pos = { ...pos, distM: movedM === availableM ? endM : pos.distM + pos.dir * movedM };
      blocked = remainingM > availableM;
      remainingM -= movedM;
      break;
    }
  }
  return { pos, travelledM: deltaM - remainingM, crossedJunctionIds, blocked };
}

export function uTurn(pos: NetPos): NetPos {
  return { ...pos, dir: pos.dir === 1 ? -1 : 1 };
}

export function junctionAhead(
  network: RoadNetwork,
  pos: NetPos,
  withinM: number,
): JunctionAhead | null {
  validateDistance(withinM);
  const entry = validatePosition(indexFor(network), pos);
  const next = nextAttachment(entry, pos);
  if (!next) return null;
  const distanceM = (next.distM - pos.distM) * pos.dir;
  if (distanceM > withinM) return null;
  return {
    junctionId: next.junctionId,
    distanceM,
    exits: junctionExits(network, next.junctionId, { ...pos, distM: next.distM }),
  };
}

interface GraphNode {
  distM: number;
  edges: Map<number, number>;
}

export function networkDistanceM(network: RoadNetwork, a: NetPos, b: NetPos): number {
  const index = indexFor(network);
  validatePosition(index, a);
  validatePosition(index, b);
  const nodes: GraphNode[] = [];
  const bySegment = new Map<string, Map<number, number>>();
  const nodeAt = (segmentId: string, distM: number): number => {
    const distances = bySegment.get(segmentId)!;
    const existing = distances.get(distM);
    if (existing !== undefined) return existing;
    const id = nodes.length;
    nodes.push({ distM, edges: new Map() });
    distances.set(distM, id);
    return id;
  };
  const connect = (from: number, to: number, weight: number): void => {
    nodes[from]!.edges.set(to, weight);
    nodes[to]!.edges.set(from, weight);
  };
  for (const [id, entry] of index.segments) {
    bySegment.set(id, new Map());
    nodeAt(id, 0);
    nodeAt(id, entry.segment.lengthM);
    for (const attachment of entry.attachments) nodeAt(id, attachment.distM);
  }
  const source = nodeAt(a.segmentId, a.distM);
  const target = nodeAt(b.segmentId, b.distM);
  // Inserting queries before linking neighbors preserves the direct same-segment candidate.
  for (const distances of bySegment.values()) {
    const ordered = [...distances.values()].sort((x, y) => nodes[x]!.distM - nodes[y]!.distM);
    for (let i = 1; i < ordered.length; i++) {
      const previous = ordered[i - 1]!;
      const current = ordered[i]!;
      connect(previous, current, nodes[current]!.distM - nodes[previous]!.distM);
    }
  }
  // A junction is a shared road location even when surveyed coordinates differ slightly.
  for (const junction of index.junctions.values()) {
    const ids = junction.attachments.map((attachment) =>
      nodeAt(attachment.segmentId, attachment.distM),
    );
    for (let i = 1; i < ids.length; i++) connect(ids[0]!, ids[i]!, 0);
  }
  const distances = nodes.map(() => Infinity);
  distances[source] = 0;
  const visited = new Set<number>();
  while (true) {
    let nearest = -1;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && distances[i]! < best) {
        nearest = i;
        best = distances[i]!;
      }
    }
    if (nearest === -1) return Infinity;
    if (nearest === target) return best;
    visited.add(nearest);
    for (const [neighbor, weight] of nodes[nearest]!.edges) {
      distances[neighbor] = Math.min(distances[neighbor]!, best + weight);
    }
  }
}
