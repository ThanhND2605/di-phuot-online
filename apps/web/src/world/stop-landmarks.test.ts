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
import { FOOTPRINT, ROAD_CLEAR_M, placeLandmarks, LandmarkLayer } from './LandmarkLayer';

const placements = placeLandmarks(haGiangNetwork, stopLandmarks);
function roadDistance(x: number, y: number) {
  let best = Infinity;
  for (const s of haGiangNetwork.segments)
    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1]!,
        b = s.points[i]!;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      );
      best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    }
  return best;
}
it('clears every road and branch with the entire model inside its reserved ring', () => {
  for (const p of placements) {
    const footprint = FOOTPRINT[p.id]!;
    expect(roadDistance(p.x, p.y)).toBeGreaterThanOrEqual(ROAD_CLEAR_M + footprint.frontM - 1e-6);
    const mesh = createLandmarkModel(p.id);
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      expect([positions.getX(i), positions.getY(i), positions.getZ(i)].every(Number.isFinite)).toBe(
        true,
      );
      expect(Math.hypot(positions.getX(i), positions.getZ(i))).toBeLessThanOrEqual(footprint.ringM);
    }
    for (const attr of Object.values(mesh.geometry.attributes))
      expect(Array.from(attr.array).every(Number.isFinite)).toBe(true);
    expect(positions.count / 3).toBeLessThan(6000);
    expect(p.exclusionM).toBeGreaterThanOrEqual(footprint.ringM);
    process.stdout.write(
      `${p.id}: centre-to-road=${roadDistance(p.x, p.y).toFixed(3)}m, envelope gap=${(roadDistance(p.x, p.y) - footprint.ringM).toFixed(3)}m\n`,
    );
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
it('retains the town POI population after adding the actual shifted keep-outs', () => {
  const projection = createLocalProjection(haGiangNetwork.origin);
  const keepOut = [...landmarks, ...branchLandmarks].map((l) => ({
    ...projection.toLocal(l),
    radiusM: l.exclusionM,
  }));
  const args = {
    network: haGiangNetwork,
    mainSegmentId: 'ha-giang',
    pois: haGiangPois.pois,
    catalog: poiBuildingCatalog,
    guardRails: haGiangGuardRails,
  };
  const before = placePoiBuildings({ ...args, keepOut }).placed;
  const after = placePoiBuildings({
    ...args,
    keepOut: [...keepOut, ...placements.map((p) => ({ x: p.x, y: p.y, radiusM: p.exclusionM }))],
  }).placed;
  expect(after.length).toBeGreaterThanOrEqual(before.length - 10);
  for (const b of after)
    for (const p of placements)
      expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeGreaterThanOrEqual(p.exclusionM);
  process.stdout.write(`POI: ${before.length} -> ${after.length}/${haGiangPois.pois.length}\n`);
});
it('anchors all four plinths below real refined terrain, with floors above the slope', () => {
  for (const p of placements) {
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
    const layer = new LandmarkLayer([p]);
    const camera = { position: new Vector3(p.x, 2000, -p.y) };
    layer.update(camera, new Group());
    expect(layer.visible).toEqual([]);
    layer.update(camera, terrain);
    expect(layer.visible).toEqual([p.id]);
    const model = layer.group.children[0];
    if (!(model instanceof Mesh)) throw new Error('Missing mesh');
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    const heights: number[] = [];
    for (let i = 0; i < 9; i++) {
      const r = i === 8 ? 0 : FOOTPRINT[p.id]!.ringM,
        a = (i * Math.PI) / 4;
      ray.ray.origin.set(p.x + r * Math.cos(a), 5000, -p.y + r * Math.sin(a));
      const hit = ray.intersectObjects(terrain.children, false)[0];
      if (hit === undefined) throw new Error('Missing real terrain sample');
      heights.push(hit.point.y);
    }
    model.geometry.computeBoundingBox();
    const low = Math.min(...heights),
      high = Math.max(...heights);
    expect(model.position.y).toBeCloseTo(high + 0.1, 5);
    expect(model.position.y + model.geometry.boundingBox.min.y).toBeCloseTo(low - 0.3, 4);
    process.stdout.write(
      `${p.id}: slope=${(high - low).toFixed(3)}m, floor above high=${(model.position.y + 0.45 - high).toFixed(3)}m, buried=${(low - model.position.y - model.geometry.boundingBox.min.y).toFixed(3)}m\n`,
    );
    layer.dispose();
    for (const mesh of terrain.children)
      if (mesh instanceof Mesh) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
  }
}, 30000);
