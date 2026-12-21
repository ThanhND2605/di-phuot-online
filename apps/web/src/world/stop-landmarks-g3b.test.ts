import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  Raycaster,
  Vector3,
} from 'three';
import {
  haGiangNetwork,
  haGiangPois,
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
import { createLandmarkModel } from './landmark-models';
import { FOOTPRINT, ROAD_CLEAR_M, placeLandmarks } from './LandmarkLayer';

const ids = ['doc-bac-sum', 'doc-tham-ma', 'yen-minh'];
function realTerrain(p: { x: number; y: number }) {
  const coords = tilesWithinRadius({ x: p.x, y: p.y }, 40);
  const keys = new Set(coords.map(tileKey));
  const blocks = new Set(coords.map((c) => blockKey(blockCoordOf(c))));
  const terrain = new Group();
  for (const block of blocks) {
    const bytes = readFileSync(
      new URL(`../../../../packages/content/terrain/ha-giang/${block}.bin`, import.meta.url),
    );
    for (const tile of decodeTerrainPack(bytes)) {
      if (!keys.has(tileKey(tile.coord))) continue;
      const data = buildRefinedTerrainTileMesh(
        tile,
        { polylines: haGiangNetwork.segments.map((s) => s.points), ...TERRAIN_CARVE },
        { refineRadiusM: 64, maxDepth: 2 },
      );
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(data.positions, 3));
      g.setIndex(new BufferAttribute(data.indices, 1));
      const mesh = new Mesh(g, new MeshLambertMaterial());
      mesh.position.set(data.anchor.x, data.anchor.y, data.anchor.z);
      terrain.add(mesh);
    }
  }
  terrain.updateMatrixWorld(true);
  return terrain;
}
it('G3b matches all three passport stops and keeps their full bounds clear of every branch', () => {
  for (const id of ids) {
    const def = stopLandmarks.find((d) => d.id === id);
    const stop = haGiangNetwork.segments.flatMap((s) => s.stops).find((s) => s.id === id);
    if (def === undefined || stop === undefined) throw new Error(`Missing ${id}`);
    expect([def.lat, def.lon, def.stopId]).toEqual([stop.lat, stop.lon, stop.id]);
    expect(def.exclusionM).toBeLessThanOrEqual(35);
    const p = placeLandmarks(haGiangNetwork, [def])[0]!;
    const mesh = createLandmarkModel(id);
    const positions = mesh.geometry.getAttribute('position');
    let radius = 0;
    for (let i = 0; i < positions.count; i++) {
      expect([positions.getX(i), positions.getY(i), positions.getZ(i)].every(Number.isFinite)).toBe(
        true,
      );
      radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getZ(i)));
    }
    expect(radius).toBeLessThanOrEqual(FOOTPRINT[id]!.ringM);
    let nearest = Infinity;
    let roadside = '';
    for (const segment of haGiangNetwork.segments)
      for (let i = 1; i < segment.points.length; i++) {
        const a = segment.points[i - 1]!,
          b = segment.points[i]!;
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
        );
        const distance = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        if (distance < nearest) {
          nearest = distance;
          const distM = a.distM + t * (b.distM - a.distM);
          const side = Math.sign((p.x - a.x) * dy - (p.y - a.y) * dx);
          const spans = haGiangGuardRails.segments.find((s) => s.id === segment.id)?.spans ?? [];
          const wall = spans.some((s) => s.side === side && s.fromM <= distM && s.toM >= distM);
          roadside = `${segment.id}@${distM.toFixed(3)}m, side=${side}, wall=${wall}`;
        }
      }
    expect(nearest - radius).toBeGreaterThanOrEqual(ROAD_CLEAR_M);
    process.stdout.write(
      `${id}: centre=${nearest.toFixed(3)}, model bounding-circle gap=${(nearest - radius).toFixed(3)}m, ${roadside}\n`,
    );
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
it('G3b measures both real terrain sides and retains at least 259 POI', () => {
  for (const id of ids) {
    const def = stopLandmarks.find((d) => d.id === id);
    if (def === undefined) throw new Error(`Missing ${id}`);
    for (const turn of [0, 180]) {
      const p = placeLandmarks(haGiangNetwork, [
        { ...def, headingDeg: (def.headingDeg + turn) % 360 },
      ])[0]!;
      const terrain = realTerrain(p);
      const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
      const heights: number[] = [];
      for (let i = 0; i < 9; i++) {
        const radius = i === 8 ? 0 : FOOTPRINT[id]!.ringM,
          a = (i * Math.PI) / 4;
        ray.ray.origin.set(p.x + radius * Math.cos(a), 5000, -p.y + radius * Math.sin(a));
        const hit = ray.intersectObjects(terrain.children, false)[0];
        if (hit === undefined) throw new Error(`Missing terrain ${id}`);
        heights.push(hit.point.y);
      }
      const low = Math.min(...heights),
        high = Math.max(...heights);
      process.stdout.write(
        `${id} ${turn === 0 ? 'chosen' : 'opposite'}: terrain=${low.toFixed(3)}..${high.toFixed(3)}, road=${p.roadElevM.toFixed(3)}, floor-road=${(high + 0.55 - p.roadElevM).toFixed(3)}m\n`,
      );
      for (const child of terrain.children)
        if (child instanceof Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
    }
  }
  const projection = createLocalProjection(haGiangNetwork.origin);
  const placed = placeLandmarks(haGiangNetwork, stopLandmarks);
  const result = placePoiBuildings({
    network: haGiangNetwork,
    mainSegmentId: 'ha-giang',
    pois: haGiangPois.pois,
    catalog: poiBuildingCatalog,
    guardRails: haGiangGuardRails,
    keepOut: [
      ...[...landmarks, ...branchLandmarks].map((d) => ({
        ...projection.toLocal(d),
        radiusM: d.exclusionM,
      })),
      ...placed.map((p) => ({ x: p.x, y: p.y, radiusM: p.exclusionM })),
    ],
  });
  expect(result.placed.length).toBeGreaterThanOrEqual(259);
}, 30000);
