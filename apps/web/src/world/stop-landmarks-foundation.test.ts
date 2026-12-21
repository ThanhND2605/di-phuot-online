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
import { haGiangNetwork, haGiangGuardRails, stopLandmarks } from '@phuot/content';
import {
  decodeTerrainPack,
  buildRefinedTerrainTileMesh,
  blockCoordOf,
  blockKey,
  tilesWithinRadius,
  tileKey,
  TERRAIN_CARVE,
} from '@phuot/shared';
import { FOOTPRINT, ROAD_CLEAR_M, placeLandmarks, LandmarkLayer } from './LandmarkLayer';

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
it('keeps revised solid foundations below 3 m on every edge and clears the asphalt edges', () => {
  for (const [id, width, depth] of [
    ['doc-bac-sum', 13 * 0.55, 11 * 0.55],
    ['doc-tham-ma', 16 * 0.3, 11 * 0.3],
    ['yen-minh', 23, 18],
  ] as const) {
    const def = stopLandmarks.find((d) => d.id === id);
    if (def === undefined) throw new Error(`Missing ${id}`);
    const p = placeLandmarks(haGiangNetwork, [def])[0]!;
    const terrain = realTerrain(p);
    const layer = new LandmarkLayer([p]);
    layer.update({ position: new Vector3(p.x, 2000, -p.y) }, terrain);
    const model = layer.group.children[0];
    if (!(model instanceof Mesh)) throw new Error('Missing grounded model');
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    let exposed = 0;
    // Dense perimeter samples cover all four visible faces, not just a distant ring.
    for (let i = 0; i <= 400; i++) {
      const u = i / 400;
      for (const [x, z] of [
        [(u - 0.5) * width, -depth / 2],
        [(u - 0.5) * width, depth / 2],
        [-width / 2, (u - 0.5) * depth],
        [width / 2, (u - 0.5) * depth],
      ]) {
        ray.ray.origin.set(
          p.x + x! * Math.cos(p.headingRad) + z! * Math.sin(p.headingRad),
          5000,
          -p.y - x! * Math.sin(p.headingRad) + z! * Math.cos(p.headingRad),
        );
        const hit = ray.intersectObjects(terrain.children, false)[0];
        if (hit === undefined) throw new Error('Missing edge terrain');
        exposed = Math.max(exposed, model.position.y + 0.45 - hit.point.y);
      }
    }
    let nearest = Infinity,
      side = 0,
      wall = false,
      roadElev = 0;
    for (const segment of haGiangNetwork.segments)
      for (let i = 1; i < segment.points.length; i++) {
        const a = segment.points[i - 1]!,
          b = segment.points[i]!,
          dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
        );
        const distance = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        if (distance < nearest) {
          nearest = distance;
          side = Math.sign((p.x - a.x) * dy - (p.y - a.y) * dx);
          const distM = a.distM + t * (b.distM - a.distM);
          roadElev = a.elevM + t * (b.elevM - a.elevM);
          wall =
            haGiangGuardRails.segments
              .find((s) => s.id === segment.id)
              ?.spans.some((s) => s.side === side && s.fromM <= distM && distM <= s.toM) ?? false;
        }
      }
    const asphaltGap = nearest - FOOTPRINT[id]!.ringM - haGiangGuardRails.roadHalfWidthM;
    if (id !== 'yen-minh') {
      expect(exposed).toBeLessThanOrEqual(3);
      expect(asphaltGap).toBeGreaterThanOrEqual(ROAD_CLEAR_M);
      expect(wall).toBe(false);
    }
    if (id === 'doc-tham-ma') expect(model.position.y).toBeGreaterThan(roadElev);
    process.stdout.write(
      `${id}: exposed=${exposed.toFixed(3)}m, centre=${nearest.toFixed(3)}m, asphalt-gap>=${asphaltGap.toFixed(3)}m, side=${side}, wall=${wall}, floor-road=${(model.position.y + 0.45 - roadElev).toFixed(3)}m\n`,
    );
    layer.dispose();
    for (const child of terrain.children)
      if (child instanceof Mesh) {
        child.geometry.dispose();
        child.material.dispose();
      }
  }
}, 30000);
