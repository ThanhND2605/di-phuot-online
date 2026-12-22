import {
  Group,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  InstancedMesh,
  Matrix4,
  Vector3,
  Quaternion,
} from 'three';
import { buildPoiMarkers } from './PoiMarkers';
import { haGiangNetwork, haGiangPois } from '@phuot/content';
import { PoiBuildingLayer } from './PoiBuildingLayer';
import { expect, it } from 'vitest';
import { insideObstacle, type PoiBuildingPlacement } from '@phuot/shared';
import {
  activeBuildings,
  buildingExclusions,
  buildingObstacles,
  buildingSign,
  supportedBuildings,
} from './PoiBuildingLayer';
import { createBuildingModel } from './buildings/models';

const fuel: PoiBuildingPlacement = {
  poiId: 'fuel',
  kind: 'fuel',
  model: 'fuel-station',
  segmentId: 'road',
  distM: 10,
  side: 1,
  x: 100,
  y: 200,
  headingRad: 0,
  halfWidthM: 5,
  halfDepthM: 4,
  sign: { x: 110, y: 205 },
  exclusion: { x: 100, y: 200, radiusM: 9 },
  obstacle: {
    shape: 'box',
    kind: 'house',
    x: 100,
    y: 200,
    halfWidthM: 5,
    halfLengthM: 4,
    headingRad: 0,
  },
};
it('all four models produce buildings, exclusions and colliders', () => {
  const placements: PoiBuildingPlacement[] = [
    fuel,
    {
      ...fuel,
      poiId: 'food',
      kind: 'food',
      model: 'food-stall',
      x: 200,
      obstacle: { ...fuel.obstacle, x: 200 },
      exclusion: { x: 200, y: 200, radiusM: 9 },
    },
    {
      ...fuel,
      poiId: 'home',
      kind: 'lodging',
      model: 'homestay',
      x: 300,
      obstacle: { ...fuel.obstacle, x: 300 },
      exclusion: { x: 300, y: 200, radiusM: 9 },
    },
    {
      ...fuel,
      poiId: 'repair',
      kind: 'repair',
      model: 'repair-shop',
      x: 400,
      obstacle: { ...fuel.obstacle, x: 400 },
      exclusion: { x: 400, y: 200, radiusM: 9 },
    },
  ];
  expect(supportedBuildings(placements)).toEqual(placements);
  expect(buildingExclusions(placements)).toEqual(
    placements.map((p) => ({ x: p.exclusion.x, z: p.exclusion.y, radiusM: p.exclusion.radiusM })),
  );
  const query = buildingObstacles(placements);
  for (const p of placements) expect(query(p.x, p.y, 0)).toEqual([p.obstacle]);
  const tree = { shape: 'circle' as const, kind: 'tree' as const, x: 105, y: 200, radiusM: 1 };
  expect(query(100, 200, 10, [tree])).toEqual([tree, fuel.obstacle]);
  expect(query(10000, 200, 10)).toEqual([]);
  expect(query(105, 200, 0)).toEqual([fuel.obstacle]);
  expect(insideObstacle(query(100, 200, 1)[0]!, 100, 200)).toBe(true);
});
it('uses world distance across segments and includes the 1500 m boundary', () => {
  expect(activeBuildings([fuel], { x: 1600, y: 200 })).toEqual([fuel]);
  expect(activeBuildings([fuel], { x: 1600.01, y: 200 })).toEqual([]);
  expect(activeBuildings([], { x: 0, y: 0 })).toEqual([]);
});
it('sign uses placement coordinates, converts northing and shrinks to 65%', () => {
  expect(buildingSign(fuel)).toEqual({ x: 110, z: -205, scale: 0.65 });
});
it.each([
  ['fuel-station', 5, 4],
  ['food-stall', 4, 3],
  ['homestay', 5, 4.5],
  ['repair-shop', 3.5, 3],
] as const)('%s geometry fits its footprint', (model, w, d) => {
  const result = createBuildingModel(model);
  for (const geometry of [result.core, result.detail]) {
    if (!geometry) continue;
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    expect(bounds.min.x).toBeGreaterThanOrEqual(-w);
    expect(bounds.max.x).toBeLessThanOrEqual(w);
    expect(bounds.min.z).toBeGreaterThanOrEqual(-d);
    expect(bounds.max.z).toBeLessThanOrEqual(d);
    geometry.dispose();
  }
});

it('moves only a supported POI sign and preserves every other marker and town stop', () => {
  const original = buildPoiMarkers(haGiangNetwork, 'ha-giang', haGiangPois.pois);
  const poi = haGiangPois.pois.find((p) => p.kind === 'fuel')!;
  const moved = buildPoiMarkers(haGiangNetwork, 'ha-giang', haGiangPois.pois, [
    { ...fuel, poiId: poi.id },
  ]);
  expect(moved.find((p) => p.id === poi.id)).toMatchObject(buildingSign(fuel));
  expect(moved.filter((p) => p.id !== poi.id)).toEqual(original.filter((p) => p.id !== poi.id));
});
it('waits for terrain and seats a continuous foundation below all sampled ground', () => {
  const layer = new PoiBuildingLayer([fuel]);
  const terrain = new Group();
  layer.update(fuel, terrain, 1);
  expect(layer.count).toBe(0);
  const geometry = new PlaneGeometry(100, 100).rotateX(-Math.PI / 2).rotateZ(0.1);
  const material = new MeshBasicMaterial();
  const ground = new Mesh(geometry, material);
  ground.position.set(fuel.x, 10, -fuel.y);
  terrain.add(ground);
  layer.update(fuel, terrain, 0.25);
  expect(layer.count).toBe(1);
  const foundation = layer.group.children.at(-1) as InstancedMesh;
  const matrix = new Matrix4(),
    position = new Vector3(),
    scale = new Vector3();
  foundation.getMatrixAt(0, matrix);
  matrix.decompose(position, new Quaternion(), scale);
  expect(position.y - scale.y / 2).toBeLessThan(9.5);
  expect(position.y + scale.y / 2).toBeGreaterThan(10.5);
  layer.update({ x: 10000, y: 10000 }, terrain, 1);
  expect(layer.count).toBe(0);
  layer.dispose();
  geometry.dispose();
  material.dispose();
});

it.each([2.5, 4])('exposed foundation %s m controls every instance and its obstacle', (exposed) => {
  const layer = new PoiBuildingLayer([fuel]);
  const terrain = new Group();
  layer.update(fuel, terrain, 1);
  // Preserve the pre-existing conservative collider until all terrain samples arrive.
  expect(layer.obstaclesNear(fuel.x, fuel.y, 0)).toEqual([fuel.obstacle]);
  const slope = (exposed - 0.08) / (2 * fuel.halfWidthM);
  const geometry = new PlaneGeometry(100, 100).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) positions.setY(i, positions.getX(i) * slope);
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(geometry, material);
  mesh.position.set(fuel.x, 10, -fuel.y);
  terrain.add(mesh);
  layer.update(fuel, terrain, 1);
  const accepted = exposed <= 3;
  expect(layer.count).toBe(accepted ? 1 : 0);
  expect(layer.obstaclesNear(fuel.x, fuel.y, 0)).toEqual(accepted ? [fuel.obstacle] : []);
  for (const child of layer.group.children) {
    if (!(child instanceof InstancedMesh)) throw new Error('Unexpected non-instance building');
    if (!accepted) expect(child.count).toBe(0);
  }
  const foundation = layer.group.children.at(-1);
  if (!(foundation instanceof InstancedMesh)) throw new Error('Missing foundation');
  expect(foundation.count).toBe(accepted ? 1 : 0);
  terrain.remove(mesh);
  layer.update(fuel, terrain, 1);
  expect(layer.count).toBe(0);
  expect(layer.obstaclesNear(fuel.x, fuel.y, 0)).toEqual(accepted ? [fuel.obstacle] : []);
  // A fresh complete terrain sample must also restore instances/collision coherently.
  const flat = new Mesh(new PlaneGeometry(100, 100).rotateX(-Math.PI / 2), material);
  flat.position.copy(mesh.position);
  terrain.add(flat);
  layer.update(fuel, terrain, 1);
  expect(layer.count).toBe(1);
  expect(layer.obstaclesNear(fuel.x, fuel.y, 0)).toEqual([fuel.obstacle]);
  layer.dispose();
  geometry.dispose();
  flat.geometry.dispose();
  material.dispose();
});

import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, Raycaster } from 'three';
import {
  haGiangGuardRails,
  poiBuildingCatalog,
  landmarks,
  branchLandmarks,
  stopLandmarks,
} from '@phuot/content';
import {
  createLocalProjection,
  placePoiBuildings,
  decodeTerrainPack,
  buildRefinedTerrainTileMesh,
  blockCoordOf,
  blockKey,
  tilesWithinRadius,
  tileKey,
  TERRAIN_CARVE,
} from '@phuot/shared';
import { placeLandmarks } from './LandmarkLayer';

it('measures rejected buildings on the complete real carved terrain footprints', () => {
  const projection = createLocalProjection(haGiangNetwork.origin);
  const placements = placePoiBuildings({
    network: haGiangNetwork,
    mainSegmentId: 'ha-giang',
    pois: haGiangPois.pois,
    catalog: poiBuildingCatalog,
    guardRails: haGiangGuardRails,
    keepOut: [
      ...[...landmarks, ...branchLandmarks].map((p) => ({
        ...projection.toLocal(p),
        radiusM: p.exclusionM,
      })),
      ...placeLandmarks(haGiangNetwork, stopLandmarks).map((p) => ({
        x: p.x,
        y: p.y,
        radiusM: p.exclusionM,
      })),
    ],
  }).placed;
  const packs = new Map<string, ReturnType<typeof decodeTerrainPack>>();
  const meshes = new Map<string, Mesh<BufferGeometry, MeshBasicMaterial>>();
  const material = new MeshBasicMaterial();
  const rejected: string[] = [];
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (const p of placements) {
    const terrain = new Group();
    for (const coord of tilesWithinRadius(p, 40)) {
      const key = tileKey(coord);
      let mesh = meshes.get(key);
      if (mesh === undefined) {
        const block = blockKey(blockCoordOf(coord));
        let pack = packs.get(block);
        if (pack === undefined) {
          pack = decodeTerrainPack(
            readFileSync(
              new URL(
                `../../../../packages/content/terrain/ha-giang/${block}.bin`,
                import.meta.url,
              ),
            ),
          );
          packs.set(block, pack);
        }
        const tile = pack.find((t) => tileKey(t.coord) === key);
        if (tile === undefined) throw new Error(`Missing terrain tile ${key}`);
        const data = buildRefinedTerrainTileMesh(
          tile,
          { polylines: haGiangNetwork.segments.map((s) => s.points), ...TERRAIN_CARVE },
          { refineRadiusM: 64, maxDepth: 2 },
        );
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
        geometry.setIndex(new BufferAttribute(data.indices, 1));
        mesh = new Mesh(geometry, material);
        mesh.position.set(data.anchor.x, data.anchor.y, data.anchor.z);
        meshes.set(key, mesh);
      }
      terrain.add(mesh);
    }
    terrain.updateMatrixWorld(true);
    const heights: number[] = [];
    const r = Math.PI - p.headingRad;
    for (const u of [-1, -0.5, 0, 0.5, 1])
      for (const v of [-1, -0.5, 0, 0.5, 1]) {
        const x = u * p.halfWidthM,
          z = v * p.halfDepthM;
        ray.ray.origin.set(
          p.x + Math.cos(r) * x + Math.sin(r) * z,
          5000,
          -p.y - Math.sin(r) * x + Math.cos(r) * z,
        );
        const hit = ray.intersectObjects(terrain.children, false)[0];
        if (hit === undefined) throw new Error(`Missing terrain beneath ${p.poiId}`);
        heights.push(hit.point.y);
      }
    const exposed = Math.max(...heights) + 0.08 - Math.min(...heights);
    const layer = new PoiBuildingLayer([p]);
    layer.update(p, terrain, 1);
    expect(layer.count, `${p.poiId}: exposed=${exposed}`).toBe(exposed > 3 ? 0 : 1);
    expect(layer.obstaclesNear(p.x, p.y, 0)).toEqual(exposed > 3 ? [] : [p.obstacle]);
    if (layer.count === 0) rejected.push(p.poiId);
    layer.dispose();
    terrain.clear();
  }
  for (const mesh of meshes.values()) mesh.geometry.dispose();
  material.dispose();
  expect(placements).toHaveLength(264);
  expect(rejected, `Rejected: ${rejected.join(', ')}`).toHaveLength(18);
}, 120000);
