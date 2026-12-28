import type { RoadNetwork, NetworkSegment } from '../network/schema.ts';
import { buildRoadRibbon, type MeshData } from './road-ribbon.ts';
import { sampleRouteAt, chunkRange, chunkCount } from './route-sampling.ts';
import { createRoadCentreline, RoadSurfaceBuilder } from './road-surface.ts';
import type { RoadCentreline, RoadSurfaceData } from './road-surface.ts';

export interface NetworkChunk {
  key: string;
  segmentId: string;
  index: number;
  fromDistM: number;
  toDistM: number;
  lines: number[];
  distance: number;
  priority: number;
  aheadDistance: number;
}
interface Cut {
  from: number;
  to: number;
}
interface Vertex {
  x: number;
  y: number;
  z: number;
}
interface Patch {
  owner: string;
  mesh: MeshData;
  gates: { segment: NetworkSegment; distM: number }[];
}
const cross = (a: Vertex, b: Vertex, c: Vertex) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);

// Ear clipping preserves each gate edge, including its independently sampled elevation.
function polygonMesh(vertices: Vertex[]): MeshData {
  const anchor = vertices[0]!;
  let area = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    area += a.x * b.z - b.x * a.z;
  }
  if (area < 0) vertices.reverse();
  const remaining = vertices.map((_, i) => i);
  const indices: number[] = [];
  while (remaining.length > 2) {
    let found = false;
    for (let i = 0; i < remaining.length; i++) {
      const a = remaining[(i + remaining.length - 1) % remaining.length]!;
      const b = remaining[i]!;
      const c = remaining[(i + 1) % remaining.length]!;
      if (cross(vertices[a]!, vertices[b]!, vertices[c]!) <= 1e-9) continue;
      if (
        remaining.some(
          (j) =>
            j !== a &&
            j !== b &&
            j !== c &&
            cross(vertices[a]!, vertices[b]!, vertices[j]!) >= -1e-9 &&
            cross(vertices[b]!, vertices[c]!, vertices[j]!) >= -1e-9 &&
            cross(vertices[c]!, vertices[a]!, vertices[j]!) >= -1e-9,
        )
      )
        continue;
      indices.push(a, c, b);
      remaining.splice(i, 1);
      found = true;
      break;
    }
    if (!found) throw new Error('Junction boundary cannot be triangulated');
  }
  const positions = new Float32Array(vertices.length * 3);
  const normals = new Float32Array(positions.length);
  vertices.forEach((v, i) => {
    positions.set([v.x - anchor.x, v.y - anchor.y, v.z - anchor.z], i * 3);
    normals[i * 3 + 1] = 1;
  });
  return {
    anchor,
    positions,
    normals,
    uvs: new Float32Array(vertices.length * 2),
    indices: new Uint32Array(indices),
  };
}

function mergeMeshes(parts: MeshData[]): MeshData {
  const anchor = parts[0]?.anchor ?? { x: 0, y: 0, z: 0 };
  const count = parts.reduce((n, p) => n + p.positions.length, 0);
  const positions = new Float32Array(count);
  const normals = new Float32Array(count);
  const uvs = new Float32Array((count / 3) * 2);
  const indices = new Uint32Array(parts.reduce((n, p) => n + p.indices.length, 0));
  let offset = 0;
  let indexOffset = 0;
  for (const part of parts) {
    if (part.anchor === anchor) positions.set(part.positions, offset);
    else
      for (let i = 0; i < part.positions.length; i += 3)
        positions.set(
          [
            part.positions[i]! + part.anchor.x - anchor.x,
            part.positions[i + 1]! + part.anchor.y - anchor.y,
            part.positions[i + 2]! + part.anchor.z - anchor.z,
          ],
          offset + i,
        );
    normals.set(part.normals, offset);
    uvs.set(part.uvs, (offset / 3) * 2);
    for (const index of part.indices) indices[indexOffset++] = index + offset / 3;
    offset += part.positions.length;
  }
  return { anchor, positions, normals, uvs, indices };
}

function lineDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** Desired junction cut, before endpoint and neighbouring-junction limits. */
export function junctionCutReach(
  network: RoadNetwork,
  junction: RoadNetwork['junctions'][number],
  halfWidthM = 3.5,
): number {
  const directions: { x: number; y: number }[] = [];
  for (const attachment of junction.attachments) {
    const segment = network.segments.find((s) => s.id === attachment.segmentId)!;
    const center = sampleRouteAt(segment.points, attachment.distM);
    // Interior attachments have two outgoing arms; endpoints have only one.
    for (const step of [-1, 1]) {
      for (
        let i = step === 1 ? 0 : segment.points.length - 1;
        i >= 0 && i < segment.points.length;
        i += step
      ) {
        const point = segment.points[i]!;
        if (step * (point.distM - attachment.distM) <= 0) continue;
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        const length = Math.hypot(dx, dy);
        if (length === 0) continue;
        directions.push({ x: dx / length, y: dy / length });
        break;
      }
    }
  }
  let minAngle = Math.PI / 2;
  for (let i = 0; i < directions.length; i++)
    for (let j = i + 1; j < directions.length; j++) {
      const a = directions[i]!;
      const b = directions[j]!;
      minAngle = Math.min(
        minAngle,
        Math.atan2(Math.abs(a.x * b.y - a.y * b.x), a.x * b.x + a.y * b.y),
      );
    }
  // Two ribbons separate when d*sin(theta) >= 2*halfWidth. Add 25 cm for
  // attachment XY tolerance and Float32 gates; obtuse arms already diverge.
  // Keep legacy 20 m cuts where sufficient. Cap at 50 m so near-parallel
  // V junctions cannot consume a chunk, even when theta approaches zero.
  return Math.min(50, Math.max(20, (2 * halfWidthM) / Math.sin(minAngle) + 0.25));
}

export class NetworkRender {
  readonly chunks: NetworkChunk[] = [];
  readonly segments = new Map<string, NetworkSegment>();
  private grid = new Map<number, Map<number, NetworkChunk[]>>();
  private cuts = new Map<string, Cut[]>();
  private patches: Patch[] = [];
  private centrelines = new Map<string, RoadCentreline>();
  private seen = new Set<NetworkChunk>();
  private halfWidthM: number;
  constructor(network: RoadNetwork, halfWidthM = 3.5) {
    this.halfWidthM = halfWidthM;
    for (const segment of network.segments) {
      this.segments.set(segment.id, segment);
      for (let index = 0; index < chunkCount(segment.lengthM); index++) {
        const range = chunkRange(index, segment.lengthM);
        const points = [
          sampleRouteAt(segment.points, range.fromDistM),
          ...segment.points.filter((p) => p.distM > range.fromDistM && p.distM < range.toDistM),
          sampleRouteAt(segment.points, range.toDistM),
        ];
        const chunk: NetworkChunk = {
          key: `${segment.id}:${index}`,
          segmentId: segment.id,
          index,
          ...range,
          lines: [],
          distance: 0,
          priority: 0,
          aheadDistance: 0,
        };
        this.chunks.push(chunk);
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1]!;
          const b = points[i]!;
          chunk.lines.push(a.x, a.y, b.x, b.y);
          for (
            let ix = Math.floor(Math.min(a.x, b.x) / 500);
            ix <= Math.floor(Math.max(a.x, b.x) / 500);
            ix++
          ) {
            let column = this.grid.get(ix);
            if (!column) {
              column = new Map();
              this.grid.set(ix, column);
            }
            for (
              let iy = Math.floor(Math.min(a.y, b.y) / 500);
              iy <= Math.floor(Math.max(a.y, b.y) / 500);
              iy++
            ) {
              let cell = column.get(iy);
              if (!cell) {
                cell = [];
                column.set(iy, cell);
              }
              if (!cell.includes(chunk)) cell.push(chunk);
            }
          }
        }
      }
    }
    for (const junction of network.junctions) {
      const vertices: Vertex[] = [];
      const gates: Patch['gates'] = [];
      const junctionReach = junctionCutReach(network, junction, halfWidthM);
      for (const attachment of junction.attachments) {
        const segment = this.segments.get(attachment.segmentId)!;
        // Avoid neighbouring cuts even if the desired geometric reach is longer.
        let reach = junctionReach;
        for (const other of network.junctions)
          for (const a of other.attachments)
            if (other !== junction && a.segmentId === segment.id)
              reach = Math.min(reach, Math.abs(a.distM - attachment.distM) / 3);
        const from = Math.max(0, attachment.distM - reach);
        const to = Math.min(segment.lengthM, attachment.distM + reach);
        const cuts = this.cuts.get(segment.id) ?? [];
        cuts.push({ from, to });
        this.cuts.set(segment.id, cuts);
        for (const d of [from, to]) {
          if (
            (d === 0 && attachment.distM === 0) ||
            (d === segment.lengthM && attachment.distM === segment.lengthM)
          )
            continue;
          gates.push({ segment, distM: d });
          const mesh = buildRoadRibbon(
            segment.points,
            d === from ? d : Math.max(0, d - 0.01),
            d === from ? Math.min(segment.lengthM, d + 0.01) : d,
            { halfWidthM, liftM: 0.15 },
          );
          const offset = d === from ? 0 : mesh.positions.length - 6;
          for (let side = 0; side < 2; side++) {
            const i = offset + side * 3;
            vertices.push({
              x: mesh.anchor.x + mesh.positions[i]!,
              y: mesh.anchor.y + mesh.positions[i + 1]!,
              z: mesh.anchor.z + mesh.positions[i + 2]!,
            });
          }
        }
      }
      if (vertices.length < 3) continue;
      const cx = vertices.reduce((n, v) => n + v.x, 0) / vertices.length;
      const cz = vertices.reduce((n, v) => n + v.z, 0) / vertices.length;
      vertices.sort((a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx));
      const owner = junction.attachments[0]!;
      const segment = this.segments.get(owner.segmentId)!;
      this.patches.push({
        owner: `${owner.segmentId}:${Math.min(chunkCount(segment.lengthM) - 1, Math.floor(owner.distM / 500))}`,
        mesh: polygonMesh(vertices),
        gates,
      });
    }
    for (const cuts of this.cuts.values()) cuts.sort((a, b) => a.from - b.from);
  }

  // Caller owns the output; grid, scratch set and output capacity survive updates.
  query(
    x: number,
    y: number,
    radius: number,
    output: NetworkChunk[],
    segmentId = '',
    distM = 0,
    dir = 1,
  ) {
    output.length = 0;
    this.seen.clear();
    for (let ix = Math.floor((x - radius) / 500); ix <= Math.floor((x + radius) / 500); ix++) {
      const column = this.grid.get(ix);
      if (!column) continue;
      for (let iy = Math.floor((y - radius) / 500); iy <= Math.floor((y + radius) / 500); iy++) {
        const cell = column.get(iy);
        if (!cell) continue;
        for (const chunk of cell) {
          if (this.seen.has(chunk)) continue;
          this.seen.add(chunk);
          let distance = Infinity;
          for (let i = 0; i < chunk.lines.length; i += 4)
            distance = Math.min(
              distance,
              lineDistance(
                x,
                y,
                chunk.lines[i]!,
                chunk.lines[i + 1]!,
                chunk.lines[i + 2]!,
                chunk.lines[i + 3]!,
              ),
            );
          if (distance > radius) continue;
          chunk.distance = distance;
          const low = distM + (dir === 1 ? -400 : -800);
          const high = distM + (dir === 1 ? 800 : 400);
          chunk.priority =
            chunk.segmentId === segmentId && chunk.toDistM >= low && chunk.fromDistM <= high
              ? 0
              : 1;
          chunk.aheadDistance = Math.abs(
            (chunk.fromDistM + chunk.toDistM) / 2 - (distM + dir * 200),
          );
          output.push(chunk);
        }
      }
    }
    output.sort(compareChunks);
  }

  /** Exact capsule query for a world-space lookahead, using the same reusable output. */
  queryLookahead(
    x: number,
    y: number,
    endX: number,
    endY: number,
    radius: number,
    output: NetworkChunk[],
  ) {
    this.query((x + endX) / 2, (y + endY) / 2, radius + Math.hypot(endX - x, endY - y) / 2, output);
    let count = 0;
    for (const chunk of output) {
      let distance = Infinity;
      for (let i = 0; i < chunk.lines.length; i += 4) {
        const ax = chunk.lines[i]!;
        const ay = chunk.lines[i + 1]!;
        const bx = chunk.lines[i + 2]!;
        const by = chunk.lines[i + 3]!;
        const dx = endX - x;
        const dy = endY - y;
        const ex = bx - ax;
        const ey = by - ay;
        const denominator = dx * ey - dy * ex;
        const t = ((ax - x) * ey - (ay - y) * ex) / denominator;
        const u = ((ax - x) * dy - (ay - y) * dx) / denominator;
        const intersects = denominator !== 0 && t >= 0 && t <= 1 && u >= 0 && u <= 1;
        distance = Math.min(
          distance,
          intersects
            ? 0
            : Math.min(
                lineDistance(x, y, ax, ay, bx, by),
                lineDistance(endX, endY, ax, ay, bx, by),
                lineDistance(ax, ay, x, y, endX, endY),
                lineDistance(bx, by, x, y, endX, endY),
              ),
        );
      }
      if (distance <= radius) {
        chunk.distance = distance;
        output[count++] = chunk;
      }
    }
    output.length = count;
    output.sort(compareChunks);
  }

  /** Drawn height of the flat patches that replace the ribbons in junctions; undefined outside. */
  junctionHeightAt(x: number, y: number): number | undefined {
    for (const { mesh } of this.patches) {
      const { anchor, positions, indices } = mesh;
      const px = x - anchor.x;
      const pz = -y - anchor.z;
      // No patch reaches further than its 50 m cuts on both sides.
      if (Math.abs(px) > 110 || Math.abs(pz) > 110) continue;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i]! * 3;
        const b = indices[i + 1]! * 3;
        const c = indices[i + 2]! * 3;
        const cx = positions[c]!;
        const cz = positions[c + 2]!;
        const ax = positions[a]! - cx;
        const az = positions[a + 2]! - cz;
        const bx = positions[b]! - cx;
        const bz = positions[b + 2]! - cz;
        const area = ax * bz - bx * az;
        const u = ((px - cx) * bz - bx * (pz - cz)) / area;
        const v = (ax * (pz - cz) - (px - cx) * az) / area;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const cy = positions[c + 1]!;
        return anchor.y + cy + u * (positions[a + 1]! - cy) + v * (positions[b + 1]! - cy);
      }
    }
    return undefined;
  }

  /** What a player sees of a chunk: painted lanes with rounded bends, and banks to the ground. */
  buildSurface(chunk: NetworkChunk): RoadSurfaceData {
    const segment = this.segments.get(chunk.segmentId)!;
    const line = this.centrelineOf(segment);
    const first = sampleRouteAt(segment.points, chunk.fromDistM);
    const surface = new RoadSurfaceBuilder(
      { x: first.x, y: first.elevM + 0.15, z: -first.y },
      this.halfWidthM,
    );
    const cuts = this.cuts.get(segment.id) ?? [];
    let from = chunk.fromDistM;
    for (const cut of cuts) {
      if (cut.to <= from || cut.from >= chunk.toDistM) continue;
      if (cut.from > from) surface.road(line, from, cut.from);
      from = Math.max(from, cut.to);
    }
    if (from < chunk.toDistM) surface.road(line, from, chunk.toDistM);
    if (chunk.fromDistM === 0 && !cuts.some((cut) => cut.from === 0)) surface.end(line, 0, -1);
    if (chunk.toDistM === segment.lengthM && !cuts.some((cut) => cut.to === segment.lengthM))
      surface.end(line, segment.lengthM, 1);
    for (const patch of this.patches)
      if (patch.owner === chunk.key)
        surface.junction(
          patch.gates.map((gate) => this.centrelineOf(gate.segment).at(gate.distM)),
          (outline) => [...polygonMesh(outline).indices],
        );
    return surface.finish();
  }

  private centrelineOf(segment: NetworkSegment): RoadCentreline {
    let line = this.centrelines.get(segment.id);
    if (!line) {
      line = createRoadCentreline(segment.points);
      this.centrelines.set(segment.id, line);
    }
    return line;
  }

  build(chunk: NetworkChunk): MeshData {
    const segment = this.segments.get(chunk.segmentId)!;
    const first = sampleRouteAt(segment.points, chunk.fromDistM);
    const anchor = { x: first.x, y: first.elevM + 0.15, z: -first.y };
    const parts: MeshData[] = [];
    let from = chunk.fromDistM;
    const ribbon = (a: number, b: number) =>
      buildRoadRibbon(segment.points, a, b, { halfWidthM: this.halfWidthM, liftM: 0.15, anchor });
    for (const cut of this.cuts.get(segment.id) ?? []) {
      if (cut.to <= from || cut.from >= chunk.toDistM) continue;
      if (cut.from > from) parts.push(ribbon(from, cut.from));
      from = Math.max(from, cut.to);
    }
    if (from < chunk.toDistM) parts.push(ribbon(from, chunk.toDistM));
    for (const patch of this.patches) if (patch.owner === chunk.key) parts.push(patch.mesh);
    return parts.length === 1 ? parts[0]! : mergeMeshes(parts);
  }
}
function compareChunks(a: NetworkChunk, b: NetworkChunk) {
  return (
    a.priority - b.priority ||
    (a.priority === 0 ? a.aheadDistance - b.aheadDistance : 0) ||
    a.distance - b.distance ||
    a.key.localeCompare(b.key)
  );
}
