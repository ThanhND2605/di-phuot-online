import { seasonById } from '@phuot/content';
import { placeScenery } from '@phuot/shared';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Raycaster,
  Vector3,
} from 'three';
import { SceneryLayer, createSurfaceSampler } from './SceneryLayer';
import { describe, expect, it, vi } from 'vitest';
import {
  createSceneryModel,
  FAR_SCENERY,
  sceneryKinds,
  sceneryModels,
  expandScenerySpawn,
} from './scenery-models';

describe('merged scenery assets', () => {
  for (const kind of sceneryModels) {
    it(`${kind} fits one draw and 400 triangles with a buried foundation`, () => {
      const { geometry, material } = createSceneryModel(kind);
      try {
        const positions = geometry.getAttribute('position');
        expect((geometry.index?.count ?? positions.count) / 3).toBeLessThanOrEqual(400);
        expect((geometry.index?.count ?? positions.count) / 3).toBeGreaterThan(
          kind === 'spire' ? 8 : 12,
        );
        expect(geometry.groups).toHaveLength(0);
        expect(geometry.getAttribute('color').count).toBe(positions.count);
        expect(material.vertexColors).toBe(true);
        expect(material.flatShading).toBe(true);
        geometry.computeBoundingBox();
        expect(geometry.boundingBox!.min.y).toBeLessThan(0);
        expect(geometry.boundingBox!.max.y).toBeGreaterThanOrEqual(1);
        // Even at maximum spawn scale, footprints leave room inside 14 m clearance.
        const box = geometry.boundingBox!;
        expect(
          Math.hypot(
            Math.max(Math.abs(box.min.x), box.max.x),
            Math.max(Math.abs(box.min.z), box.max.z),
          ) * (kind === 'terrace' ? 1 : 1.3),
        ).toBeLessThan(kind === 'terrace' ? 30 - 3.5 : 14 - 3.5);
        expect([...positions.array].every(Number.isFinite)).toBe(true);
      } finally {
        geometry.dispose();
        material.dispose();
      }
    });
  }
});

describe('scenery seen from far away', () => {
  const season = seasonById('tam-giac-mach');
  it.each([...FAR_SCENERY])('%s keeps its size on screen with far fewer triangles', (kind) => {
    const near = createSceneryModel(kind, season);
    const far = createSceneryModel(kind, season, true);
    const triangles = ({ geometry }: typeof near) => geometry.index!.count / 3;
    expect(triangles(far)).toBeLessThanOrEqual(Math.min(48, triangles(near) * 0.4));
    near.geometry.computeBoundingBox();
    far.geometry.computeBoundingBox();
    const [a, b] = [near.geometry.boundingBox!, far.geometry.boundingBox!];
    expect(Math.abs(a.max.y - b.max.y)).toBeLessThan(0.12 * a.max.y + 0.1);
    for (const axis of ['x', 'z'] as const)
      expect(Math.abs(a.max[axis] - b.max[axis])).toBeLessThan(0.25 * a.max[axis]);
    expect(b.min.y).toBeLessThan(0.1);
    // The same shaders read both, so they need the same inputs.
    expect(Object.keys(far.geometry.attributes).sort()).toEqual(
      Object.keys(near.geometry.attributes).sort(),
    );
    for (const { geometry, material } of [near, far]) {
      geometry.dispose();
      material.dispose();
    }
  });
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
  const expected = placeScenery({ tile, road, seed: 19 })
    .flatMap(expandScenerySpawn)
    .filter((piece) => piece.x >= 0 && piece.x <= 512 && piece.z >= 0 && piece.z <= 512).length;
  try {
    for (let frame = 0; frame < 300; frame++) layer.update(terrain, camera);
    expect(layer.count).toBe(expected);
    expect(Object.values(layer.counts).reduce((a, b) => a + b, 0)).toBe(expected);
    const block = layer.group.children[0]!;
    expect(block.children.length).toBeLessThanOrEqual(7);
    const matrix = new Matrix4();
    for (const child of block.children) {
      if (!(child instanceof InstancedMesh)) throw new Error('Expected instancing');
      expect(child.frustumCulled).toBe(true);
      expect(child.boundingSphere?.radius).toBeGreaterThan(0);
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
    camera.position.set(5000, 800, -256);
    layer.update(terrain, camera);
    // Membership stays cached, but nothing beyond 1200 m reaches the GPU.
    // Wait for the normal culling cadence using a clock spy, not a test code path.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
    try {
      layer.update(terrain, camera);
      expect(layer.count).toBe(0);
      expect(layer.group.children[0]).toBe(block);
    } finally {
      clock.mockRestore();
    }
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

it('expands rock/tree clusters deterministically within the road clearance', () => {
  for (const kind of sceneryKinds) {
    const spawn = { kind, x: 1234.25, z: -5678.75, y: 100, rotY: 0.8, scale: 1.2 };
    const pieces = expandScenerySpawn(spawn);
    expect(expandScenerySpawn(spawn)).toEqual(pieces);
    expect(expandScenerySpawn({ ...spawn, x: spawn.x + 1 })).not.toEqual(pieces);
    if (kind === 'karst') {
      expect(pieces.length).toBeGreaterThanOrEqual(6);
      expect(pieces.length).toBeLessThanOrEqual(12);
      expect(pieces.filter((p) => p.model === 'spire')).toHaveLength(2);
    } else if (kind === 'tree') {
      expect(pieces.length).toBeGreaterThanOrEqual(2);
      expect(pieces.length).toBeLessThanOrEqual(4);
    } else expect(pieces).toHaveLength(1);
    for (const piece of pieces)
      expect(Math.hypot(piece.x - spawn.x, piece.z - spawn.z)).toBeLessThanOrEqual(
        kind === 'karst' ? 12 : kind === 'tree' ? 5 : 0,
      );
  }
});

it('samples exact mesh triangles, translations, cell boundaries and outside coverage', () => {
  const geometry = new PlaneGeometry(512, 512, 32, 32).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++)
    positions.setY(i, 0.4 * positions.getX(i) + Math.sin(positions.getZ(i) / 60) * 8);
  const mesh = new Mesh(geometry, new MeshLambertMaterial());
  mesh.position.set(-4096, 200, 8192);
  mesh.updateMatrixWorld(true);
  const sample = createSurfaceSampler(mesh);
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  try {
    for (const x of [-256, -128, -0.1, 0, 16, 127.5, 256])
      for (const z of [-256, -64.3, 0, 16, 256]) {
        ray.ray.origin.set(x + mesh.position.x, 20000, z + mesh.position.z);
        const hit = ray.intersectObject(mesh)[0];
        if (!hit) throw new Error('Reference ray missed the terrain fixture');
        expect(sample(x + mesh.position.x, z + mesh.position.z)).toBeCloseTo(hit.point.y, 6);
      }
    expect(sample(mesh.position.x + 257, mesh.position.z)).toBeUndefined();
  } finally {
    geometry.dispose();
    mesh.material.dispose();
  }
});

it('measures downhill from terrain and supplies the full terrace height grid', () => {
  const tile = {
    coord: { ix: 0, iy: 0 },
    heightsDm: Int16Array.from({ length: 33 * 33 }, (_, i) => Math.round((i % 33) * 16 * 0.4 * 10)),
  };
  const road = [
    { x: 0, y: 256, elevM: 0, distM: 0, lat: 0, lon: 0 },
    { x: 512, y: 256, elevM: 200, distM: 512, lat: 0, lon: 0 },
  ];
  const geometry = new PlaneGeometry(512, 512).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) positions.setY(i, positions.getX(i) * 0.4);
  const mesh = new Mesh(geometry, new MeshLambertMaterial());
  mesh.position.set(256, 102.4, -256);
  const terrain = { tiles: new Map([['0:0', tile]]), meshes: new Map([['0:0', mesh]]) };
  const camera = new OrthographicCamera(-600, 600, 600, -600, 0.1, 2000);
  camera.position.set(256, 800, -256);
  camera.lookAt(256, 0, -256);
  const layer = new SceneryLayer({ points: road }, 19);
  try {
    for (let i = 0; i < 300; i++) layer.update(terrain, camera);
    const terrace = layer.group.children[0]!.children.find(
      (child) => child instanceof InstancedMesh && child.geometry.hasAttribute('terrain0'),
    );
    expect(terrace).toBeInstanceOf(InstancedMesh);
    if (!(terrace instanceof InstancedMesh)) throw new Error('Missing terrace');
    expect(terrace.count).toBeGreaterThan(0);
    const matrix = new Matrix4();
    terrace.getMatrixAt(0, matrix);
    // Local +Z must point west/downhill, independent of random placement heading.
    expect(matrix.elements[8]).toBeCloseTo(-1, 5);
    expect(matrix.elements[10]).toBeCloseTo(0, 5);
    for (let row = 0; row < 3; row++) {
      const heights = terrace.geometry.getAttribute(`terrain${row}`);
      for (const height of [heights.getX(0), heights.getY(0), heights.getZ(0)])
        expect(height).toBeCloseTo((1 - row) * 16 * 0.4, 4);
    }
    expect(terrace.geometry.boundingSphere!.radius).toBeGreaterThanOrEqual(40);
  } finally {
    layer.dispose();
    geometry.dispose();
    mesh.material.dispose();
  }
});
