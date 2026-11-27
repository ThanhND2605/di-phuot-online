import { insideObstacle, isSolidObstacle, nextRandom, TERRAIN_TILE_SIZE_M } from '@phuot/shared';
import type { Obstacle, ObstacleKind } from '@phuot/shared';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SceneryLayer } from './SceneryLayer';
import { sceneryDetailKeeps } from './scenery-detail';
import type { SceneryModel } from './scenery-models';
import { createObstacleIndex, sceneryObstacle } from './scenery-obstacles';

const models: SceneryModel[] = ['tree', 'shrub', 'karst', 'spire', 'house', 'terrace', 'corn'];
const bound = (o: Obstacle) =>
  o.shape === 'circle' ? o.radiusM : Math.hypot(o.halfWidthM, o.halfLengthM);

// Fixed seeds make generated cases reproducible without an additional dependency.
const randomRange = (initialSeed: number) => {
  let seed = initialSeed;
  return (min: number, max: number): number => {
    const next = nextRandom(seed);
    seed = next.seed;
    return min + next.value * (max - min);
  };
};
const indexed = (obstacles: readonly Obstacle[]) =>
  obstacles.map((obstacle, ordinal) => ({
    obstacle,
    model: obstacle.kind === 'rock' ? ('karst' as const) : obstacle.kind,
    ordinal,
  }));

describe('scenery footprints', () => {
  it('maps every model to its collision kind and solidity', () => {
    const kinds: ObstacleKind[] = ['tree', 'tree', 'rock', 'rock', 'house', 'terrace', 'corn'];
    for (const [i, model] of models.entries()) {
      const obstacle = sceneryObstacle(model, 12, -17, 0, 1, 1);
      expect(obstacle.kind).toBe(kinds[i]);
      expect(isSolidObstacle(obstacle.kind)).toBe(model !== 'corn');
      expect(insideObstacle(obstacle, 12, -17)).toBe(true);
    }
  });

  it.each([
    {
      r: 0,
      inside: [
        [3.4, 0],
        [0, 2.4],
      ],
      outside: [
        [3.6, 0],
        [0, 2.6],
      ],
    },
    {
      r: Math.PI / 2,
      inside: [
        [0, 3.4],
        [2.4, 0],
      ],
      outside: [
        [2.6, 0],
        [0, 3.6],
      ],
    },
  ])('orients house at rotation $r', ({ r, inside, outside }) => {
    const house = sceneryObstacle('house', 0, 0, r, 1, 1);
    for (const [x, y] of inside) expect(insideObstacle(house, x!, y!)).toBe(true);
    for (const [x, y] of outside) expect(insideObstacle(house, x!, y!)).toBe(false);
  });

  it('agrees with the Three rotation formula at arbitrary angles and scales', () => {
    const random = randomRange(620601);
    for (let run = 0; run < 250; run++) {
      const r = random(-20, 20);
      const sx = random(0.1, 5);
      const sz = random(0.1, 5);
      const house = sceneryObstacle('house', 31, -47, r, sx, sz);
      const check = (x: number, z: number, inside: boolean) => {
        const sceneX = x * sx * Math.cos(r) + z * sz * Math.sin(r);
        const sceneZ = -x * sx * Math.sin(r) + z * sz * Math.cos(r);
        expect(insideObstacle(house, 31 + sceneX, -47 - sceneZ)).toBe(inside);
      };
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) check(a * 3.4, b * 2.4, true);
        check(a * 3.6, 0, false);
        check(0, a * 2.6, false);
      }
    }
  });

  it('uses the specified model scales and terrace dimensions', () => {
    expect(sceneryObstacle('tree', 0, 0, 0, 1.2, 9)).toMatchObject({ radiusM: 0.6 });
    expect(sceneryObstacle('shrub', 0, 0, 0, 1, 2)).toMatchObject({ radiusM: 1.8 });
    for (const model of ['karst', 'spire'] as const)
      expect(sceneryObstacle(model, 0, 0, 0, 2, 1)).toMatchObject({ radiusM: 2 });
    expect(sceneryObstacle('corn', 0, 0, 0, 2, 3)).toMatchObject({
      halfWidthM: 7,
      halfLengthM: 9,
    });
    expect(sceneryObstacle('terrace', 0, 0, 0.7, 8, 9)).toMatchObject({
      halfWidthM: 14,
      halfLengthM: 14,
      headingRad: Math.PI - 0.7,
    });
  });
});

describe('obstacle index', () => {
  it('queries across cell edges once, replaces tiles, and removes their obstacles', () => {
    const index = createObstacleIndex();
    const near = sceneryObstacle('house', 32, 32, 0, 1, 1);
    const far = sceneryObstacle('tree', 100, 100, 0, 1, 1);
    index.add('a', indexed([near, far]));
    expect(index.size()).toBe(2);
    expect(index.query(30, 30, 5)).toEqual([near]);
    expect(index.query(30, 30, 5)).toEqual([near]);
    index.add('a', indexed([far]));
    expect(index.size()).toBe(1);
    expect(index.query(30, 30, 5)).toEqual([]);
    index.remove('a');
    index.remove('missing');
    expect(index.size()).toBe(0);
    expect(index.query(100, 100, 1)).toEqual([]);
  });

  it('deduplicates shared object references while retaining other tile owners', () => {
    const index = createObstacleIndex();
    const obstacle = sceneryObstacle('tree', 0, 0, 0, 1, 1);
    index.add('a', indexed([obstacle, obstacle]));
    index.add('b', indexed([obstacle]));
    expect(index.query(0, 0, 10)).toEqual([obstacle]);
    expect(index.size()).toBe(1);
    index.remove('a');
    expect(index.query(0, 0, 10)).toEqual([obstacle]);
    index.remove('b');
    expect(index.size()).toBe(0);
  });

  it('finds a 28 m terrace at its edge and includes tangent bounding circles', () => {
    const index = createObstacleIndex();
    const terrace = sceneryObstacle('terrace', 0, 0, 0, 1, 1);
    const tree = sceneryObstacle('tree', -32, 0, 0, 2, 1);
    index.add('a', indexed([terrace, tree]));
    expect(index.query(15, 0, 2)).toEqual([terrace]);
    expect(index.query(-34, 0, 1)).toEqual([tree]);
    expect(index.query(-32, 0, 0)).toEqual([tree]);
  });

  it.each([1, 0.5, 0.25])('filters query and count by rendered detail %s', (detail) => {
    const index = createObstacleIndex();
    // Mixed models retain their original tile ordinals, including always-visible fields.
    const tileModels: SceneryModel[] = [
      ...Array<SceneryModel>(8).fill('tree'),
      'house',
      'shrub',
      'karst',
      'spire',
      'terrace',
      'corn',
    ];
    const entries = tileModels.map((model, ordinal) => ({
      obstacle: sceneryObstacle(model, ordinal * 2, 0, 0, 1, 1),
      model,
      ordinal,
    }));
    index.add('a', entries);
    const keeps = (entry: (typeof entries)[number]) =>
      sceneryDetailKeeps(entry.model, entry.ordinal, detail);
    const expected = entries.filter(keeps).map((entry) => entry.obstacle);
    expect(new Set(index.query(0, 0, 100, keeps))).toEqual(new Set(expected));
    expect(index.size(keeps)).toBe(expected.length);
    expect(index.size()).toBe(entries.length);
    expect(expected.filter((obstacle) => obstacle.kind === 'tree')).toHaveLength(
      detail === 1 ? 9 : detail === 0.5 ? 5 : 2,
    );
    for (const kind of ['house', 'terrace', 'corn'])
      expect(expected.some((obstacle) => obstacle.kind === kind)).toBe(true);
  });

  it('matches a linear bounding-circle search for generated scenes and queries', () => {
    const random = randomRange(620602);
    const integer = (min: number, max: number) => Math.floor(random(min, max + 1));
    for (let run = 0; run < 250; run++) {
      const obstacles = Array.from({ length: integer(0, 100) }, () =>
        sceneryObstacle(
          models[integer(0, models.length - 1)]!,
          integer(-500, 500),
          integer(-500, 500),
          random(-Math.PI, Math.PI),
          random(0.1, 6),
          random(0.1, 6),
        ),
      );
      const queryCount = integer(1, 15);
      const index = createObstacleIndex(integer(8, 64));
      index.add('a', indexed(obstacles));
      for (let query = 0; query < queryCount; query++) {
        const x = integer(-500, 500);
        const y = integer(-500, 500);
        const radius = integer(0, 150);
        const expected = obstacles.filter((o) => Math.hypot(o.x - x, o.y - y) <= bound(o) + radius);
        const actual = index.query(x, y, radius);
        expect(new Set(actual)).toEqual(new Set(expected));
        expect(actual.length).toBe(expected.length);
        expect(index.query(x, y, radius)).toEqual(actual);
      }
    }
  });
});

it('keeps only completed, loaded scenery tiles and clears obstacles on seed changes/dispose', () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 0.01));
  const size = TERRAIN_TILE_SIZE_M;
  // Same-block tiles exercise individual eviction as well as whole-block release.
  const tiles = [0, 1].map((ix) => ({
    coord: { ix, iy: 0 },
    heightsDm: new Int16Array(33 * 33).fill(1000),
  }));
  const meshes = tiles.map(({ coord }) => {
    const mesh = new Mesh(
      new PlaneGeometry(size, size, 32, 32).rotateX(-Math.PI / 2),
      new MeshLambertMaterial(),
    );
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++)
      positions.setY(i, 0.2 * positions.getX(i) - 0.1 * positions.getZ(i));
    mesh.position.set((coord.ix + 0.5) * size, 100, -size / 2);
    return mesh;
  });
  const terrain = {
    tiles: new Map(tiles.map((tile) => [`${tile.coord.ix}:0`, tile])),
    meshes: new Map(meshes.map((mesh, i) => [`${i}:0`, mesh])),
  };
  const camera = new OrthographicCamera(-2000, 2000, 2000, -2000, 0.1, 3000);
  camera.position.set(size, 1000, -size / 2);
  camera.lookAt(size, 100, -size / 2);
  const points = [-size, 3 * size].map((x, i) => ({
    x,
    y: size / 2,
    elevM: 100,
    distM: i * 4 * size,
    lat: 0,
    lon: 0,
  }));
  const layer = new SceneryLayer({ points }, 1);
  const drain = () => {
    for (let frame = 0; frame < 100; frame++) layer.update(terrain, camera);
  };
  try {
    drain();
    const before = layer.obstaclesNear(size, size / 2, 2000);
    expect(before.length).toBe(layer.obstacleCount);
    expect(before.length).toBeGreaterThan(0);
    let checkedBoxes = 0;
    // Check actual rendered matrices too: terrain contour rotation must reach the index.
    for (const block of layer.group.children) {
      for (const mesh of block.children) {
        if (!(mesh instanceof InstancedMesh)) throw new Error('Expected instanced scenery');
        for (let i = 0; i < mesh.count; i++) {
          const matrix = new Matrix4();
          mesh.getMatrixAt(i, matrix);
          const center = new Vector3().setFromMatrixPosition(matrix).add(block.position);
          const obstacle = before.find((o) => Math.hypot(o.x - center.x, o.y + center.z) < 0.001);
          if (!obstacle) throw new Error('Drawn scenery instance has no obstacle');
          if (obstacle.shape !== 'box') continue;
          checkedBoxes++;
          const width = obstacle.kind === 'terrace' ? 14 : 3.5;
          const length = obstacle.kind === 'terrace' ? 14 : obstacle.kind === 'house' ? 2.5 : 3;
          for (const [x, z, inside] of [
            [0.95 * width, 0.95 * length, true],
            [1.05 * width, 0, false],
            [0, 1.05 * length, false],
          ] as const) {
            const point = new Vector3(x, 0, z).applyMatrix4(matrix).add(block.position);
            expect(insideObstacle(obstacle, point.x, -point.z)).toBe(inside);
          }
        }
      }
    }
    expect(checkedBoxes).toBeGreaterThan(0);
    const remaining = before.filter((o) => o.x >= size);
    expect(remaining.length).toBeGreaterThan(0);
    terrain.tiles.delete('0:0');
    terrain.meshes.delete('0:0');
    layer.update(terrain, camera);
    expect(new Set(layer.obstaclesNear(size, size / 2, 2000))).toEqual(new Set(remaining));
    expect(layer.obstacleCount).toBe(remaining.length);
    terrain.tiles.clear();
    layer.update(terrain, camera);
    expect(layer.obstacleCount).toBe(0);
    terrain.tiles.set('1:0', tiles[1]!);
    drain();
    expect(layer.obstacleCount).toBeGreaterThan(0);
    layer.setSeed(42);
    expect(layer.obstacleCount).toBe(0);
    drain();
    expect(layer.obstacleCount).toBeGreaterThan(0);
    layer.dispose();
    expect(layer.obstaclesNear(size, size / 2, 2000)).toEqual([]);
    expect(layer.obstacleCount).toBe(0);
  } finally {
    layer.dispose();
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    vi.restoreAllMocks();
  }
});
