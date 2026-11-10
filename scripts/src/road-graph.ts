import { haversineDistance, type LatLon } from '@phuot/shared';
import type { OsmWay } from './overpass.ts';

interface Edge {
  to: number;
  lengthM: number;
  cost: number;
  preferred: boolean;
}

export interface RoadGraph {
  nodes: Map<number, LatLon>;
  adjacency: Map<number, Edge[]>;
}

interface GraphOptions {
  preferredRef: RegExp;
  nonPreferredCostFactor: number;
}

export function buildRoadGraph(ways: OsmWay[], options: GraphOptions): RoadGraph {
  if (!Number.isFinite(options.nonPreferredCostFactor) || options.nonPreferredCostFactor <= 0) {
    throw new Error('nonPreferredCostFactor must be positive and finite');
  }
  const graph: RoadGraph = { nodes: new Map(), adjacency: new Map() };
  for (const way of ways) {
    options.preferredRef.lastIndex = 0;
    const preferred = options.preferredRef.test(way.tags.ref ?? '');
    for (let i = 0; i < way.nodes.length; i++) {
      const id = way.nodes[i];
      const position = way.geometry[i];
      if (id === undefined || position === undefined) continue;
      if (!graph.nodes.has(id)) graph.nodes.set(id, position);
      if (!graph.adjacency.has(id)) graph.adjacency.set(id, []);
      if (i === 0) continue;
      const previousId = way.nodes[i - 1];
      const previousPosition = way.geometry[i - 1];
      if (previousId === undefined || previousPosition === undefined) continue;
      const lengthM = haversineDistance(previousPosition, position);
      const cost = lengthM * (preferred ? 1 : options.nonPreferredCostFactor);
      // Mountain road routing here is geographic; treat one-way tags as bidirectional.
      graph.adjacency.get(previousId)?.push({ to: id, lengthM, cost, preferred });
      graph.adjacency.get(id)?.push({ to: previousId, lengthM, cost, preferred });
    }
  }
  return graph;
}

export function nearestNode(graph: RoadGraph, p: LatLon): { nodeId: number; distanceM: number } {
  let nearest: { nodeId: number; distanceM: number } | undefined;
  for (const [nodeId, position] of graph.nodes) {
    const distanceM = haversineDistance(position, p);
    if (nearest === undefined || distanceM < nearest.distanceM) nearest = { nodeId, distanceM };
  }
  if (nearest === undefined) throw new Error('Road graph is empty');
  return nearest;
}

interface HeapItem {
  nodeId: number;
  cost: number;
}

class MinHeap {
  private items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      const parentItem = this.items[parent];
      if (parentItem === undefined || parentItem.cost <= item.cost) break;
      this.items[index] = parentItem;
      index = parent;
    }
    this.items[index] = item;
  }

  pop(): HeapItem | undefined {
    const first = this.items[0];
    const last = this.items.pop();
    if (first === undefined || last === undefined) return first;
    if (this.items.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= this.items.length) break;
      const right = left + 1;
      const leftItem = this.items[left];
      const rightItem = this.items[right];
      const child =
        rightItem !== undefined && leftItem !== undefined && rightItem.cost < leftItem.cost
          ? right
          : left;
      const childItem = this.items[child];
      if (childItem === undefined || last.cost <= childItem.cost) break;
      this.items[index] = childItem;
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}

export function shortestPath(graph: RoadGraph, from: number, to: number): number[] | null {
  if (from === to) return [from];
  if (!graph.nodes.has(from) || !graph.nodes.has(to)) return null;
  const distances = new Map<number, number>([[from, 0]]);
  const previous = new Map<number, number>();
  const heap = new MinHeap();
  heap.push({ nodeId: from, cost: 0 });
  while (heap.size > 0) {
    const current = heap.pop();
    if (current === undefined) break;
    if (current.cost !== distances.get(current.nodeId)) continue;
    if (current.nodeId === to) {
      const path = [to];
      while (path[0] !== from) {
        const parent = previous.get(path[0] ?? to);
        if (parent === undefined) return null;
        path.unshift(parent);
      }
      return path;
    }
    for (const edge of graph.adjacency.get(current.nodeId) ?? []) {
      const candidate = current.cost + edge.cost;
      if (candidate < (distances.get(edge.to) ?? Infinity)) {
        distances.set(edge.to, candidate);
        previous.set(edge.to, current.nodeId);
        heap.push({ nodeId: edge.to, cost: candidate });
      }
    }
  }
  return null;
}

function measurePath(
  graph: RoadGraph,
  nodeIds: number[],
): { lengthM: number; preferredLengthM: number } {
  let lengthM = 0;
  let preferredLengthM = 0;
  for (let i = 1; i < nodeIds.length; i++) {
    const from = nodeIds[i - 1];
    const to = nodeIds[i];
    const edge = graph.adjacency
      .get(from ?? NaN)
      ?.filter((candidate) => candidate.to === to)
      .reduce<Edge | undefined>(
        (best, candidate) => (best === undefined || candidate.cost < best.cost ? candidate : best),
        undefined,
      );
    if (edge === undefined) throw new Error(`Missing edge between ${from} and ${to}`);
    lengthM += edge.lengthM;
    if (edge.preferred) preferredLengthM += edge.lengthM;
  }
  return { lengthM, preferredLengthM };
}

export function routeThroughWaypoints(
  graph: RoadGraph,
  waypoints: Array<LatLon & { name: string }>,
  options: { maxSnapM: number },
): {
  path: LatLon[];
  nodeIds: number[];
  lengthM: number;
  preferredLengthM: number;
  removedNodeCount: number;
  removedLengthM: number;
} {
  if (waypoints.length < 2) throw new Error('At least two waypoints are required');
  const snapped = waypoints.map((point) => {
    const nearest = nearestNode(graph, point);
    if (nearest.distanceM > options.maxSnapM) {
      throw new Error(
        `Waypoint ${point.name} is ${nearest.distanceM.toFixed(0)} m from the road graph`,
      );
    }
    return nearest.nodeId;
  });
  let nodeIds: number[] = [];
  for (let i = 1; i < snapped.length; i++) {
    const from = snapped[i - 1];
    const to = snapped[i];
    if (from === undefined || to === undefined) continue;
    const segment = shortestPath(graph, from, to);
    if (segment === null) {
      throw new Error(`No road path between ${waypoints[i - 1]?.name} and ${waypoints[i]?.name}`);
    }
    nodeIds.push(...(i === 1 ? segment : segment.slice(1)));
  }
  const originalLengthM = measurePath(graph, nodeIds).lengthM;
  const originalNodeCount = nodeIds.length;
  const positions = new Map<number, number>();
  const simpleNodeIds: number[] = [];
  // Waypoints guide the route. Snapping one onto a dead-end spur creates a backtrack.
  // Each node is pushed and removed at most once, so loop removal is O(n).
  for (const nodeId of nodeIds) {
    const position = positions.get(nodeId);
    if (position === undefined) {
      positions.set(nodeId, simpleNodeIds.length);
      simpleNodeIds.push(nodeId);
    } else {
      for (let i = position + 1; i < simpleNodeIds.length; i++) {
        positions.delete(simpleNodeIds[i]!);
      }
      simpleNodeIds.length = position + 1;
    }
  }
  nodeIds = simpleNodeIds;
  const { lengthM, preferredLengthM } = measurePath(graph, nodeIds);
  const removedNodeCount = originalNodeCount - nodeIds.length;
  const removedLengthM = originalLengthM - lengthM;
  const path = nodeIds.map((id) => {
    const position = graph.nodes.get(id);
    if (position === undefined) throw new Error(`Missing node ${id}`);
    return position;
  });
  return { path, nodeIds, lengthM, preferredLengthM, removedNodeCount, removedLengthM };
}
