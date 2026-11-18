import { placeScenery, TERRAIN_TILE_SIZE_M } from '@phuot/shared';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
} from 'three';
import { expect, it, vi } from 'vitest';
import { SceneryLayer } from './SceneryLayer';
import { expandScenerySpawn } from './scenery-models';

it('releases old seed resources and streams new placement, but preserves an unchanged seed', () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 0.01));
  const size = TERRAIN_TILE_SIZE_M;
  // Two separate blocks ensure a reset clears every block, not just current work.
  const tiles = [3, 4].map((ix) => ({
    coord: { ix, iy: 0 },
    heightsDm: new Int16Array(33 * 33).fill(1000),
  }));
  const terrainMeshes = tiles.map((tile) => {
    const mesh = new Mesh(
      new PlaneGeometry(size, size, 32, 32).rotateX(-Math.PI / 2),
      new MeshLambertMaterial(),
    );
    mesh.position.set((tile.coord.ix + 0.5) * size, 100, -size / 2);
    return mesh;
  });
  const terrain = {
    tiles: new Map(tiles.map((tile) => [`${tile.coord.ix}:0`, tile])),
    meshes: new Map(tiles.map((tile, i) => [`${tile.coord.ix}:0`, terrainMeshes[i]!])),
  };
  const camera = new OrthographicCamera(-2000, 2000, 2000, -2000, 0.1, 3000);
  camera.position.set(4 * size, 600, -size / 2);
  camera.lookAt(4 * size, 100, -size / 2);
  const layer = new SceneryLayer({ points: [] }, 1);
  const drain = () => {
    for (let frame = 0; frame < 100; frame++) layer.update(terrain, camera);
  };
  const instances = () => {
    const result: number[][] = [];
    for (const block of layer.group.children)
      for (const mesh of block.children) {
        if (!(mesh instanceof InstancedMesh)) throw new Error('Expected scenery mesh');
        for (let i = 0; i < mesh.count; i++) {
          const matrix = new Matrix4();
          mesh.getMatrixAt(i, matrix);
          result.push([
            matrix.elements[12]! + block.position.x,
            matrix.elements[14]! + block.position.z,
          ]);
        }
      }
    return result.sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
  };
  try {
    drain();
    expect(layer.group.children).toHaveLength(2);
    const before = instances();
    expect(before.length).toBeGreaterThan(0);
    const blocks = [...layer.group.children];
    const disposals = blocks.flatMap((block) =>
      block.children.flatMap((mesh) => {
        if (!(mesh instanceof InstancedMesh)) throw new Error('Expected scenery mesh');
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        return [
          vi.spyOn(mesh, 'dispose'),
          vi.spyOn(mesh.geometry, 'dispose'),
          ...materials.map((material) => vi.spyOn(material, 'dispose')),
        ];
      }),
    );
    layer.setSeed(1);
    layer.update(terrain, camera);
    expect(layer.group.children).toEqual(blocks);
    expect(instances()).toEqual(before);
    for (const dispose of disposals) expect(dispose).not.toHaveBeenCalled();

    layer.setSeed(42);
    expect(layer.group.children).toHaveLength(0);
    expect(layer.count).toBe(0);
    expect(Object.values(layer.counts).every((count) => count === 0)).toBe(true);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
    layer.update(terrain, camera);
    expect(layer.group.children.length).toBeGreaterThan(0);
    drain();
    const expected = tiles
      .flatMap((tile) =>
        placeScenery({ tile, road: [], seed: 42 })
          .flatMap(expandScenerySpawn)
          .filter(
            (piece) =>
              piece.x >= tile.coord.ix * size &&
              piece.x <= (tile.coord.ix + 1) * size &&
              piece.z >= 0 &&
              piece.z <= size,
          )
          .map((piece) => [piece.x, -piece.z]),
      )
      .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
    const actual = instances();
    expect(actual).not.toEqual(before);
    expect(actual).toHaveLength(expected.length);
    expect(expected.length).toBeGreaterThan(0);
    for (const [i, position] of expected.entries()) {
      expect(actual[i]![0]).toBeCloseTo(position[0]!, 3);
      expect(actual[i]![1]).toBeCloseTo(position[1]!, 3);
    }
  } finally {
    layer.dispose();
    for (const mesh of terrainMeshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    vi.restoreAllMocks();
    clock.mockRestore();
  }
});
