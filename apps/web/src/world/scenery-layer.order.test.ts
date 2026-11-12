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
import { createSceneryModel, expandScenerySpawn, sceneryModels } from './scenery-models';
import type { SceneryModel } from './scenery-models';

type Instance = { model: SceneryModel; matrix: number[]; heights: number[] };
const size = TERRAIN_TILE_SIZE_M;
// Opposite sides of a block boundary expose ownership through the public group.
const coords = [
  { ix: 3, iy: 1 },
  { ix: 4, iy: 1 },
];

function runScenario(lateNeighbour: boolean) {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 0.01));
  const telemetry = { dataset: { sceneryPending: '' } };
  vi.stubGlobal('document', { querySelector: () => telemetry });
  const modelByGeometry = new Map<string, SceneryModel>();
  for (const model of sceneryModels) {
    const asset = createSceneryModel(model);
    modelByGeometry.set(JSON.stringify([...asset.geometry.getAttribute('position').array]), model);
    asset.geometry.dispose();
    asset.material.dispose();
  }
  const height = (x: number, y: number) => 100 + 0.2 * x + 0.1 * y;
  const tiles = coords.map((coord) => ({
    coord,
    heightsDm: Int16Array.from({ length: 33 * 33 }, (_, i) =>
      Math.round(
        height(coord.ix * size + (i % 33) * 16, coord.iy * size + Math.floor(i / 33) * 16) * 10,
      ),
    ),
  }));
  const meshes = coords.map((coord) => {
    const geometry = new PlaneGeometry(size, size, 32, 32).rotateX(-Math.PI / 2);
    const positions = geometry.getAttribute('position');
    const x = (coord.ix + 0.5) * size;
    const y = (coord.iy + 0.5) * size;
    for (let i = 0; i < positions.count; i++)
      positions.setY(i, height(x + positions.getX(i), y - positions.getZ(i)));
    const mesh = new Mesh(geometry, new MeshLambertMaterial());
    mesh.position.set(x, 0, -y);
    return mesh;
  });
  const keys = coords.map(({ ix, iy }) => `${ix}:${iy}`);
  const terrain = {
    tiles: new Map(tiles.map((tile, i) => [keys[i]!, tile])),
    meshes: new Map([[keys[0]!, meshes[0]!]]),
  };
  if (!lateNeighbour) terrain.meshes.set(keys[1]!, meshes[1]!);
  const road = [3 * size, 5 * size].map((x, i) => ({
    x,
    y: 1.5 * size,
    elevM: height(x, 1.5 * size),
    distM: i * 2 * size,
    lat: 0,
    lon: 0,
  }));
  const camera = new OrthographicCamera(-800, 800, 800, -800, 0.1, 2500);
  camera.position.set(4 * size, 1200, -1.5 * size);
  camera.lookAt(4 * size, 0, -1.5 * size);
  const layer = new SceneryLayer({ points: road }, 1);
  const drain = (pending: string) => {
    for (let frame = 0; frame < 200; frame++) {
      layer.update(terrain, camera);
      if (telemetry.dataset.sceneryPending === pending) return;
    }
    throw new Error(`Scenery did not drain to ${pending}: ${telemetry.dataset.sceneryPending}`);
  };
  try {
    if (!lateNeighbour) {
      const crossing = tiles.map((tile, i) => {
        const neighbour = coords[1 - i]!;
        return placeScenery({ tile, road, seed: 1 })
          .flatMap(expandScenerySpawn)
          .filter(
            (piece) =>
              piece.x >= neighbour.ix * size &&
              piece.x <= (neighbour.ix + 1) * size &&
              piece.z >= neighbour.iy * size &&
              piece.z <= (neighbour.iy + 1) * size,
          ).length;
      });
      expect(crossing[0]!).toBeGreaterThan(0);
      console.log('Pieces rejected across the shared edge', crossing);
    }
    if (lateNeighbour) {
      drain('1'); // Tile 3:1 has finished grounding before its neighbour gets a mesh.
      terrain.meshes.set(keys[1]!, meshes[1]!);
    }
    drain('0');
    now += 1000; // Refresh normal visibility after all work has finished.
    layer.update(terrain, camera);
    expect(telemetry.dataset.sceneryPending).toBe('0');
    expect(layer.detail.level).toBe(1);
    return coords.map((coord) => {
      const originX = Math.floor(coord.ix / 4) * 4 * size;
      const block = layer.group.children.find((child) => child.position.x === originX);
      if (!block) throw new Error('Missing scenery block');
      const instances: Instance[] = [];
      for (const mesh of block.children) {
        if (!(mesh instanceof InstancedMesh)) throw new Error('Expected instanced scenery');
        const model = modelByGeometry.get(
          JSON.stringify([...mesh.geometry.getAttribute('position').array]),
        );
        if (!model) throw new Error('Unknown scenery model');
        for (let i = 0; i < mesh.count; i++) {
          const matrix = new Matrix4();
          mesh.getMatrixAt(i, matrix);
          matrix.elements[12]! += block.position.x;
          matrix.elements[14]! += block.position.z;
          const heights: number[] = [];
          if (model === 'terrace')
            for (let row = 0; row < 3; row++) {
              const attribute = mesh.geometry.getAttribute(`terrain${row}`);
              heights.push(attribute.getX(i), attribute.getY(i), attribute.getZ(i));
            }
          instances.push({ model, matrix: [...matrix.elements], heights });
        }
      }
      return instances.sort(
        (a, b) =>
          a.model.localeCompare(b.model) ||
          a.matrix[12]! - b.matrix[12]! ||
          a.matrix[14]! - b.matrix[14]!,
      );
    });
  } finally {
    layer.dispose();
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    clock.mockRestore();
    vi.unstubAllGlobals();
  }
}

it('grounds each tile identically regardless of when the neighbour mesh arrives', () => {
  const together = runScenario(false);
  const delayed = runScenario(true);
  console.log('Scenery order fixture counts', {
    together: together.map((v) => v.length),
    delayed: delayed.map((v) => v.length),
  });
  for (const [i, coord] of coords.entries()) {
    const expected = together[i]!;
    const actual = delayed[i]!;
    expect(actual).toHaveLength(expected.length);
    expect(expected.some((piece) => piece.model === 'karst')).toBe(true);
    expect(expected.some((piece) => piece.model === 'terrace')).toBe(true);
    for (const [j, piece] of expected.entries()) {
      const other = actual[j]!;
      expect(other.model).toBe(piece.model);
      // Full matrices compare position, rotation and scale without Euler ambiguity.
      for (const [k, value] of piece.matrix.entries())
        expect(Math.abs(other.matrix[k]! - value)).toBeLessThanOrEqual(1e-6);
      expect(other.heights).toHaveLength(piece.heights.length);
      for (const [k, value] of piece.heights.entries())
        expect(Math.abs(other.heights[k]! - value)).toBeLessThanOrEqual(1e-6);
    }
    for (const pieces of [expected, actual])
      for (const piece of pieces) {
        expect(piece.matrix[12]!).toBeGreaterThanOrEqual(coord.ix * size);
        expect(piece.matrix[12]!).toBeLessThanOrEqual((coord.ix + 1) * size);
        expect(-piece.matrix[14]!).toBeGreaterThanOrEqual(coord.iy * size);
        expect(-piece.matrix[14]!).toBeLessThanOrEqual((coord.iy + 1) * size);
      }
  }
});
