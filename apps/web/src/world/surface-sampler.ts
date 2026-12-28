import type { BufferGeometry, Mesh, Object3D } from 'three';

const SURFACE_CELL_M = 16;
const SURFACE_CELLS_MAX = 256;

// Terrain meshes are translated local geometry. Bucket their actual triangles once,
// so grounding thousands of cluster pieces does not raycast the full mesh each time.
// Two passes over flat arrays: a tile arrives in the middle of a ride, and an array per
// triangle was enough to drop a frame.
export function createSurfaceSampler(mesh: Mesh) {
  const positions = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const corners = index?.count ?? positions.count;
  const vertexOf = (corner: number) => (index ? index.getX(corner) : corner);
  let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cellM = Math.max(
    SURFACE_CELL_M,
    (maxX - minX) / SURFACE_CELLS_MAX,
    (maxZ - minZ) / SURFACE_CELLS_MAX,
  );
  const columns = corners ? Math.floor((maxX - minX) / cellM) + 1 : 0;
  const rows = corners ? Math.floor((maxZ - minZ) / cellM) + 1 : 0;
  const eachCell = (corner: number, visit: (cell: number) => void) => {
    const [a, b, c] = [vertexOf(corner), vertexOf(corner + 1), vertexOf(corner + 2)];
    const [ax, bx, cx] = [positions.getX(a), positions.getX(b), positions.getX(c)];
    const [az, bz, cz] = [positions.getZ(a), positions.getZ(b), positions.getZ(c)];
    const lastX = Math.floor((Math.max(ax, bx, cx) - minX) / cellM);
    const lastZ = Math.floor((Math.max(az, bz, cz) - minZ) / cellM);
    for (let z = Math.floor((Math.min(az, bz, cz) - minZ) / cellM); z <= lastZ; z++)
      for (let x = Math.floor((Math.min(ax, bx, cx) - minX) / cellM); x <= lastX; x++)
        visit(z * columns + x);
  };
  // starts[cell] .. starts[cell + 1] is the cell's slice of `triangles`, in mesh order.
  const starts = new Uint32Array(columns * rows + 1);
  for (let i = 0; i < corners; i += 3) eachCell(i, (cell) => starts[cell + 1]!++);
  for (let i = 1; i < starts.length; i++) starts[i]! += starts[i - 1]!;
  const triangles = new Uint32Array(starts.at(-1)!);
  const filled = starts.slice();
  for (let i = 0; i < corners; i += 3)
    eachCell(i, (cell) => {
      triangles[filled[cell]!++] = i;
    });
  return (worldX: number, worldZ: number): number | undefined => {
    const x = worldX - mesh.position.x,
      z = worldZ - mesh.position.z;
    const column = Math.floor((x - minX) / cellM);
    const row = Math.floor((z - minZ) / cellM);
    if (column < 0 || column >= columns || row < 0 || row >= rows) return undefined;
    const cell = row * columns + column;
    for (let i = starts[cell]!; i < starts[cell + 1]!; i++) {
      const corner = triangles[i]!;
      const va = vertexOf(corner),
        vb = vertexOf(corner + 1),
        vc = vertexOf(corner + 2);
      const ax = positions.getX(va),
        az = positions.getZ(va),
        bx = positions.getX(vb),
        bz = positions.getZ(vb),
        cx = positions.getX(vc),
        cz = positions.getZ(vc);
      const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denominator) < 1e-12) continue;
      const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
      const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
      if (a >= -1e-7 && b >= -1e-7 && a + b <= 1 + 1e-7)
        return (
          a * positions.getY(va) +
          b * positions.getY(vb) +
          (1 - a - b) * positions.getY(vc) +
          mesh.position.y
        );
    }
    return undefined;
  };
}

const samplers = new WeakMap<BufferGeometry, ReturnType<typeof createSurfaceSampler>>();
/** One sampler per terrain mesh, shared by every layer that stands things on the ground. */
export function surfaceSamplerOf(mesh: Mesh): ReturnType<typeof createSurfaceSampler> {
  let sample = samplers.get(mesh.geometry);
  if (!sample) samplers.set(mesh.geometry, (sample = createSurfaceSampler(mesh)));
  return sample;
}
export const hasSurfaceSampler = (mesh: Mesh): boolean => samplers.has(mesh.geometry);

/** Bounds of a mesh on the ground, in world metres. */
function boundsOf(mesh: Mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  const { x, z } = mesh.position;
  return { minX: min.x + x, maxX: max.x + x, minZ: min.z + z, maxZ: max.z + z };
}

/** The tiles that reach into a square around a place. */
export function tilesUnder(terrain: Object3D, x: number, z: number, reachM = 0): Mesh[] {
  return (terrain.children as Mesh[]).filter((mesh) => {
    const { minX, maxX, minZ, maxZ } = boundsOf(mesh);
    return x + reachM >= minX && x - reachM <= maxX && z + reachM >= minZ && z - reachM <= maxZ;
  });
}

/**
 * Height of the drawn ground, or undefined where no tile is loaded. A raycast tests every triangle
 * of a tile; asked for each building whenever a tile arrived, it froze the ride for half a second.
 */
export function groundHeightAt(
  terrain: Object3D | readonly Mesh[],
  x: number,
  z: number,
): number | undefined {
  let height: number | undefined;
  for (const mesh of 'children' in terrain ? tilesUnder(terrain, x, z) : terrain) {
    const hit = surfaceSamplerOf(mesh)(x, z);
    if (hit !== undefined && (height === undefined || hit > height)) height = hit;
  }
  return height;
}
