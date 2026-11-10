import { projectOntoPolyline } from '@phuot/shared';
import type { MeshData, RoutePointLike } from '@phuot/shared';
import { BufferAttribute, BufferGeometry } from 'three';

type Vertex = [number, number, number];

// Refine only the road corridor: a 16 m triangle can bridge over a 7 m ribbon
// even when its original vertices were carved correctly by shared.
export function refineTerrain(data: MeshData, points: readonly RoutePointLike[]): MeshData {
  const segments: [RoutePointLike, RoutePointLike][] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    if (
      Math.max(a.x, b.x) < data.anchor.x - 48 ||
      Math.min(a.x, b.x) > data.anchor.x + 560 ||
      Math.max(a.y, b.y) < -data.anchor.z - 48 ||
      Math.min(a.y, b.y) > -data.anchor.z + 560
    )
      continue;
    segments.push([a, b]);
  }
  if (!segments.length) return data;
  const nearest = (v: Vertex) => {
    let offset = Infinity;
    let height = 0;
    for (const segment of segments) {
      const projection = projectOntoPolyline(segment, {
        x: v[0] + data.anchor.x,
        y: -v[2] - data.anchor.z,
      });
      if (projection.offset < offset) {
        offset = projection.offset;
        height = segment[0].elevM + projection.t * (segment[1].elevM - segment[0].elevM);
      }
    }
    return { offset, height };
  };
  const positions: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<string, number>();
  const emit = (v: Vertex) => {
    const key = `${v[0]}:${v[2]}`;
    const existing = vertices.get(key);
    if (existing !== undefined) return existing;
    const road = nearest(v);
    const t = Math.max(0, Math.min(1, (road.offset - 7.5) / 24));
    const weight = t * t * (3 - 2 * t);
    const height = road.offset < 31.5 ? (road.height - 0.3) * (1 - weight) + v[1] * weight : v[1];
    const index = positions.length / 3;
    positions.push(v[0], height, v[2]);
    vertices.set(key, index);
    return index;
  };
  const midpoint = (a: Vertex, b: Vertex): Vertex => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
  ];
  const triangle = (a: Vertex, b: Vertex, c: Vertex, depth: number) => {
    const center: Vertex = [(a[0] + b[0] + c[0]) / 3, 0, (a[2] + b[2] + c[2]) / 3];
    // The margin includes the entire coarse cell, so refined carving ends before a T-junction.
    if (depth < 2 && nearest(center).offset < 64) {
      const ab = midpoint(a, b),
        bc = midpoint(b, c),
        ca = midpoint(c, a);
      triangle(a, ab, ca, depth + 1);
      triangle(ab, b, bc, depth + 1);
      triangle(ca, bc, c, depth + 1);
      triangle(ab, bc, ca, depth + 1);
    } else indices.push(emit(a), emit(b), emit(c));
  };
  const vertex = (index: number): Vertex => [
    data.positions[index * 3] ?? 0,
    data.positions[index * 3 + 1] ?? 0,
    data.positions[index * 3 + 2] ?? 0,
  ];
  for (let i = 0; i < data.indices.length; i += 3) {
    triangle(
      vertex(data.indices[i] ?? 0),
      vertex(data.indices[i + 1] ?? 0),
      vertex(data.indices[i + 2] ?? 0),
      0,
    );
  }
  const geometry = new BufferGeometry();
  const result = new Float32Array(positions);
  geometry.setAttribute('position', new BufferAttribute(result, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = new Float32Array(geometry.getAttribute('normal').array);
  geometry.dispose();
  return {
    anchor: data.anchor,
    positions: result,
    normals,
    indices: new Uint32Array(indices),
    uvs: new Float32Array(0),
  };
}
