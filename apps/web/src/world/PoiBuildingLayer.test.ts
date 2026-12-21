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
