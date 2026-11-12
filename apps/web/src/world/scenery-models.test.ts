import { placeScenery } from '@phuot/shared';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
} from 'three';
import { SceneryLayer } from './SceneryLayer';
import { describe, expect, it, vi } from 'vitest';
import { createSceneryModel, sceneryKinds } from './scenery-models';

describe('merged scenery assets', () => {
  for (const kind of sceneryKinds) {
    it(`${kind} fits one draw and 400 triangles with a buried foundation`, () => {
      const { geometry, material } = createSceneryModel(kind);
      try {
        const positions = geometry.getAttribute('position');
        expect(positions.count / 3).toBeLessThanOrEqual(400);
        expect(positions.count / 3).toBeGreaterThan(12);
        expect(geometry.groups).toHaveLength(0);
        expect(geometry.getAttribute('color').count).toBe(positions.count);
        expect(material.vertexColors).toBe(true);
        expect(material.flatShading).toBe(true);
        geometry.computeBoundingBox();
        expect(geometry.boundingBox!.min.y).toBeLessThan(0);
        expect(geometry.boundingBox!.max.y).toBeGreaterThan(1);
        // Even at maximum spawn scale, footprints leave room inside 14 m clearance.
        const box = geometry.boundingBox!;
        expect(
          Math.hypot(
            Math.max(Math.abs(box.min.x), box.max.x),
            Math.max(Math.abs(box.min.z), box.max.z),
          ) * 1.3,
        ).toBeLessThan(14 - 3.5);
        expect([...positions.array].every(Number.isFinite)).toBe(true);
      } finally {
        geometry.dispose();
        material.dispose();
      }
    });
  }
});

it('retains seeded tiles, grounds on rendered terrain and releases block GPU resources', () => {
  const tile = { coord: { ix: 0, iy: 0 }, heightsDm: new Int16Array(33 * 33).fill(900) };
  const road = [
    { x: 0, y: 256, elevM: 0, distM: 0, lat: 0, lon: 0 },
    { x: 512, y: 256, elevM: 0, distM: 512, lat: 0, lon: 0 },
  ];
  // A carved surface deliberately differs from raw height samples.
  const mesh = new Mesh(
    new PlaneGeometry(512, 512).rotateX(-Math.PI / 2),
    new MeshLambertMaterial(),
  );
  mesh.position.set(256, 12, -256);
  const terrain = { tiles: new Map([['0:0', tile]]), meshes: new Map([['0:0', mesh]]) };
  const camera = new OrthographicCamera(-600, 600, 600, -600, 0.1, 2000);
  camera.position.set(256, 800, -256);
  camera.lookAt(256, 0, -256);
  const layer = new SceneryLayer({ points: road }, 19);
  const expected = placeScenery({ tile, road, seed: 19 }).length;
  try {
    for (let frame = 0; frame < 300; frame++) layer.update(terrain, camera);
    expect(layer.count).toBe(expected);
    const block = layer.group.children[0]!;
    expect(block.children.length).toBeLessThanOrEqual(5);
    const matrix = new Matrix4();
    for (const child of block.children) {
      if (!(child instanceof InstancedMesh)) throw new Error('Expected instancing');
      for (let index = 0; index < child.count; index++) {
        child.getMatrixAt(index, matrix);
        expect(matrix.elements[13]).toBeCloseTo(12, 5);
      }
    }
    const geometries = block.children.map((child) => {
      if (!(child instanceof Mesh)) throw new Error('Expected scenery mesh');
      return vi.spyOn(child.geometry, 'dispose');
    });
    // Retained tiles must never be placed again, even if the input record changes.
    tile.heightsDm.fill(5000);
    for (let frame = 0; frame < 10; frame++) layer.update(terrain, camera);
    expect(layer.count).toBe(expected);
    expect(layer.group.children[0]).toBe(block);
    terrain.tiles.clear();
    terrain.meshes.clear();
    layer.update(terrain, camera);
    expect(layer.count).toBe(0);
    expect(layer.group.children).toHaveLength(0);
    for (const disposed of geometries) expect(disposed).toHaveBeenCalledOnce();
  } finally {
    layer.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
