import type { Obstacle, PoiBuildingPlacement } from '@phuot/shared';
import { Group, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { createObstacleIndex } from './scenery-obstacles';
import { buildingModels, createBuildingModel, type BuildingModel } from './buildings/models';
import { buildingMaterial, foundationGeometry, buildingPalette } from './buildings/style';
import { ToonMaterial } from '../look/toon';
import { groundHeightAt, tilesUnder } from './surface-sampler';

// Match stop landmarks' terrain standard: taller exposed retaining walls look
// artificial on steep hillsides. Keep the POI sign when its building cannot fit.
export const MAX_EXPOSED_FOUNDATION_M = 3;

export function supportedBuildings(placements: readonly PoiBuildingPlacement[]) {
  return placements.filter((p) => buildingModels.some((model) => model === p.model));
}
export function activeBuildings(
  placements: readonly PoiBuildingPlacement[],
  point: { x: number; y: number },
) {
  return placements.filter((p) => Math.hypot(p.x - point.x, p.y - point.y) <= 1500);
}
export function buildingExclusions(placements: readonly PoiBuildingPlacement[]) {
  // Scenery's z is northing, unlike Three's negative Z.
  return supportedBuildings(placements).map((p) => ({
    x: p.exclusion.x,
    z: p.exclusion.y,
    radiusM: p.exclusion.radiusM,
  }));
}
export function buildingSign(p: PoiBuildingPlacement) {
  return { x: p.sign.x, z: -p.sign.y, scale: 0.65 };
}
export function buildingObstacles(placements: readonly PoiBuildingPlacement[]) {
  const index = createObstacleIndex();
  index.add(
    'poi-buildings',
    supportedBuildings(placements).map((p, ordinal) => ({
      obstacle: p.obstacle,
      model: 'house',
      ordinal,
    })),
  );
  return (x: number, y: number, radiusM: number, scenery: readonly Obstacle[] = []) => [
    ...scenery,
    ...index.query(x, y, radiusM),
  ];
}

export class PoiBuildingLayer {
  readonly group = new Group();
  readonly placements: PoiBuildingPlacement[];
  readonly obstaclesNear: ReturnType<typeof buildingObstacles>;
  private readonly batches = new Map<
    BuildingModel,
    { core: InstancedMesh; detail?: InstancedMesh }
  >();
  private readonly foundation: InstancedMesh;
  /** Ground under each building; it only changes with the tiles it stands on. */
  private readonly grounds = new WeakMap<
    PoiBuildingPlacement,
    { tiles: string; heights: readonly number[] }
  >();
  private readonly transform = new Object3D();
  private signature = '';
  private readonly rejected = new Set<Obstacle>();
  count = 0;
  constructor(placements: readonly PoiBuildingPlacement[]) {
    this.placements = supportedBuildings(placements);
    const query = buildingObstacles(this.placements);
    this.obstaclesNear = (x, y, radiusM, scenery = []) => [
      ...scenery,
      ...query(x, y, radiusM).filter((obstacle) => !this.rejected.has(obstacle)),
    ];
    const material = buildingMaterial();
    for (const model of buildingModels) {
      const geometry = createBuildingModel(model);
      const core = new InstancedMesh(geometry.core, material, this.placements.length);
      const detail = geometry.detail
        ? new InstancedMesh(geometry.detail, material, this.placements.length)
        : undefined;
      this.batches.set(model, { core, detail });
      this.group.add(core);
      if (detail) this.group.add(detail);
    }
    this.foundation = new InstancedMesh(
      foundationGeometry(),
      new ToonMaterial({ color: buildingPalette.stone }),
      this.placements.length,
    );
    this.group.add(this.foundation);
    this.group.children.forEach((mesh) => {
      if (mesh instanceof InstancedMesh) {
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
      }
    });
  }
  update(point: { x: number; y: number }, terrain: Group, detail: number) {
    const active = activeBuildings(this.placements, point);
    const signature = `${active.map((p) => p.poiId).join(',')}/${terrain.children.map((c) => c.id).join(',')}/${detail}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.count = 0;
    for (const { core, detail } of this.batches.values()) {
      core.count = 0;
      if (detail) detail.count = 0;
    }
    this.foundation.count = 0;
    for (const p of active) {
      const heights = this.groundUnder(p, terrain);
      const rotation = Math.PI - p.headingRad;
      // Unknown ground retains the previous collision decision (initially solid),
      // preventing terrain streaming from briefly letting riders enter buildings.
      if (heights.length !== 25) continue;
      const low = Math.min(...heights),
        high = Math.max(...heights);
      // Anchor the plinth below the lowest ground and lift the floor above the highest
      // edge, so slopes cannot swallow the furniture or leave a floating foundation.
      const floor = high + 0.08,
        depth = floor - low + 0.3;
      if (floor - low > MAX_EXPOSED_FOUNDATION_M) {
        this.rejected.add(p.obstacle);
        continue;
      }
      this.rejected.delete(p.obstacle);
      const obj = this.transform;
      obj.position.set(p.x, floor - depth / 2, -p.y);
      obj.rotation.set(0, rotation, 0);
      obj.scale.set(p.halfWidthM * 2, depth, p.halfDepthM * 2);
      obj.updateMatrix();
      this.foundation.setMatrixAt(this.foundation.count++, obj.matrix);
      obj.position.y = floor;
      obj.scale.set(1, 1, 1);
      obj.updateMatrix();
      const batch = this.batches.get(p.model as BuildingModel)!;
      batch.core.setMatrixAt(batch.core.count++, obj.matrix);
      if (batch.detail && detail > 0.5) batch.detail.setMatrixAt(batch.detail.count++, obj.matrix);
      this.count++;
    }
    this.group.children.forEach((mesh) => {
      if (mesh instanceof InstancedMesh) mesh.instanceMatrix.needsUpdate = true;
    });
  }
  /** Heights at the centre and the footprint edges; fewer than 25 while a tile is missing. */
  private groundUnder(p: PoiBuildingPlacement, terrain: Group): readonly number[] {
    const meshes = tilesUnder(terrain, p.x, -p.y, Math.hypot(p.halfWidthM, p.halfDepthM));
    const tiles = meshes.map(({ id }) => id).join(',');
    const known = this.grounds.get(p);
    if (known?.tiles === tiles) return known.heights;
    const heights: number[] = [];
    const rotation = Math.PI - p.headingRad;
    for (const u of [-1, -0.5, 0, 0.5, 1])
      for (const v of [-1, -0.5, 0, 0.5, 1]) {
        const x = u * p.halfWidthM,
          z = v * p.halfDepthM;
        const height = groundHeightAt(
          meshes,
          p.x + Math.cos(rotation) * x + Math.sin(rotation) * z,
          -p.y - Math.sin(rotation) * x + Math.cos(rotation) * z,
        );
        if (height !== undefined) heights.push(height);
      }
    this.grounds.set(p, { tiles, heights });
    return heights;
  }
  dispose() {
    const materials = new Set<MeshLambertMaterial>();
    this.group.children.forEach((mesh) => {
      if (mesh instanceof InstancedMesh) {
        mesh.geometry.dispose();
        materials.add(mesh.material as MeshLambertMaterial);
        mesh.dispose();
      }
    });
    materials.forEach((material) => material.dispose());
    this.group.clear();
  }
}
