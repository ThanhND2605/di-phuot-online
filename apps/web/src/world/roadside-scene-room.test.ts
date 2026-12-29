import {
  createRoadsideLife,
  LIFE_CHUNK_M,
  lifePoseAt,
  sampleRouteAt,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type { PlacedScene } from '@phuot/shared';
import {
  haGiangLifeInput,
  haGiangNetwork,
  haGiangRoadside,
  haGiangRoadsideScenes,
  seasonById,
} from '@phuot/content';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from 'three';
import type { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { LifeLayer } from './LifeLayer';
import { RoadsideLayer } from './RoadsideLayer';
import { SceneryLayer } from './SceneryLayer';

const SITES = { buildings: [], landmarks: [], signs: [] };
const scenes = [...Array(80).keys()].flatMap((seed) =>
  haGiangRoadsideScenes({ seed, seasonId: 'hoa-dao', difficultyId: 'phuot' }, SITES),
);
/** Without scenes somebody would stroll or stand right there. */
const crowded = (() => {
  const life = createRoadsideLife(haGiangLifeInput(9, SITES));
  return scenes.filter(({ spot: { segmentId, distM }, clear }) => {
    const { points } = haGiangNetwork.segments.find(({ id }) => id === segmentId)!;
    const chunk = Math.floor(distM / LIFE_CHUNK_M);
    return (
      [-1, 0, 1]
        .flatMap((step) => life.chunk(segmentId, chunk + step))
        // Only the common ones are out on every quiet road.
        .filter(({ rarity }) => rarity < 0.2)
        .some((spawn) =>
          [0, 2, 4, 6, 8].some((timeS) => {
            const at = lifePoseAt(points, spawn, timeS);
            return clear.some(({ x, y, radiusM }) => Math.hypot(x - at.x, y - at.y) < radiusM);
          }),
        )
    );
  });
})();

function viewOf({ x, y, roadM, spot }: PlacedScene) {
  const size = TERRAIN_TILE_SIZE_M;
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const centre = tileCoordAt({ x, y });
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const mesh = new Mesh(
        new PlaneGeometry(size, size, 2, 2).rotateX(-Math.PI / 2),
        new MeshLambertMaterial(),
      );
      mesh.position.set((ix + 0.5) * size, roadM, -(iy + 0.5) * size);
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  const road = haGiangNetwork.segments.find(({ id }) => id === spot.segmentId)!;
  // Up the road from the scene, because people step aside for a bike that comes too close.
  const distM = spot.distM < 60 ? spot.distM + 50 : spot.distM - 50;
  const { headingRad, ...from } = sampleRouteAt(road.points, distM);
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 3000);
  camera.position.set(x, roadM + 200, -y);
  camera.lookAt(x, roadM, -y);
  const rider = {
    segmentId: spot.segmentId,
    distM,
    dir: 1 as const,
    x: from.x,
    y: from.y,
    headingRad,
  };
  return { terrain: { meshes }, camera, rider };
}
/** Everything drawn in the group that stands where the scene is. */
function inside(group: Group, { clear }: PlacedScene): number {
  group.updateMatrixWorld(true);
  const matrix = new Matrix4();
  const at = new Vector3();
  let count = 0;
  group.traverse((child) => {
    if (!(child instanceof InstancedMesh)) return;
    for (let i = 0; i < child.count; i++) {
      child.getMatrixAt(i, matrix);
      at.setFromMatrixPosition(matrix.premultiply(child.matrixWorld));
      if (clear.some(({ x, y, radiusM }) => Math.hypot(x - at.x, y + at.z) < radiusM)) count++;
    }
  });
  return count;
}

describe('room for the scenes beside the road', () => {
  it('has no plants under a stall, and has them again on another trip', () => {
    const layer = new RoadsideLayer(haGiangNetwork, haGiangRoadside(SITES));
    const season = seasonById('hoa-dao');
    let grown = 0;
    for (const scene of scenes.slice(0, 5)) {
      const { terrain, camera } = viewOf(scene);
      const plantsIn = () => {
        for (let i = 0; i < 2000 && (i < 2 || layer.pending); i++)
          layer.update({ dtS: 0.3, camera, terrain, season, detail: 1 });
        layer.update({ dtS: 0.3, camera, terrain, season, detail: 1 });
        return inside(layer.group, scene);
      };
      layer.leaveRoomFor([]);
      grown += plantsIn();
      layer.leaveRoomFor([scene]);
      expect(plantsIn(), scene.spot.id).toBe(0);
    }
    expect(grown).toBeGreaterThan(20);
  });

  it('has no tree reaching into it, and has it again without the scene', () => {
    const scene = scenes[0]!;
    const { terrain, camera } = viewOf(scene);
    const { ix, iy } = tileCoordAt(scene);
    const key = tileKey({ ix, iy });
    const flat = new Int16Array(33 * 33).fill(Math.round(scene.roadM * 10));
    const ground = {
      tiles: new Map([[key, { coord: { ix, iy }, heightsDm: flat }]]),
      meshes: terrain.meshes,
    };
    const layer = new SceneryLayer({ points: [] }, 4);
    const placed = () => {
      for (let i = 0; i < 200; i++) layer.update(ground, camera);
      return layer.obstaclesNear(
        (ix + 0.5) * TERRAIN_TILE_SIZE_M,
        (iy + 0.5) * TERRAIN_TILE_SIZE_M,
        400,
      );
    };
    const before = placed();
    const tree = before.find(({ kind }) => kind === 'tree')!;
    const clear = [{ x: tree.x, y: tree.y, radiusM: 1 }];
    const waiting = [{ ...scene, x: tree.x, y: tree.y, clear }];
    layer.leaveRoomFor(waiting);
    const after = placed();
    // Trunks and shrubs are thinner than their crowns, which must not reach in either.
    const nearest = Math.min(...after.map(({ x, y }) => Math.hypot(x - tree.x, y - tree.y)));
    expect(nearest).toBeGreaterThan(1.5);
    expect(after.length).toBeLessThan(before.length);
    expect(after.length).toBeGreaterThan(before.length * 0.8);
    // Everything else stays exactly where it was, for riders who see it from afar.
    const spots = new Set(before.map(({ x, y }) => `${x} ${y}`));
    for (const { x, y } of after) expect(spots.has(`${x} ${y}`)).toBe(true);
    layer.leaveRoomFor([]);
    expect(placed()).toHaveLength(before.length);
    layer.dispose();
  });

  it('has no passers-by in it once the trip is known', () => {
    expect(crowded.length).toBeGreaterThan(5);
    let before = 0;
    for (const scene of crowded.slice(0, 8)) {
      const { terrain, camera, rider } = viewOf(scene);
      const layer = new LifeLayer(haGiangNetwork, 9, SITES);
      const bodiesIn = () => {
        let count = 0;
        for (let i = 0; i < 40; i++) {
          layer.update({
            dtS: 0.25,
            rider,
            scene: { clockMin: 7 * 60, raining: false, seasonId: 'hoa-dao' },
            detail: 1,
            camera,
            terrain,
          });
          count += inside(layer.group, scene);
        }
        return count;
      };
      before += bodiesIn();
      layer.setSeed(9, [scene]);
      expect(bodiesIn(), scene.spot.id).toBe(0);
      layer.dispose();
    }
    expect(before).toBeGreaterThan(20);
  });
});
