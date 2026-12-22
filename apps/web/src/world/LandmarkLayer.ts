import { createLocalProjection, sampleRouteAt, type Route, type RoadNetwork } from '@phuot/shared';
import { stopLandmarks, stopLandmarkSites, type LandmarkDef } from '@phuot/content';
import type { Obstacle } from '@phuot/shared';
import { Box3, Group, Raycaster, Vector3, type BufferGeometry, type Mesh } from 'three';
import type { MeshLambertMaterial } from 'three';
import { createLandmarkModel } from './landmark-models';
import { createObstacleIndex } from './scenery-obstacles';

const stopIds = new Set(stopLandmarks.map((p) => p.id));
const stopBounds = new Map<string, Box3>();

function modelBounds(id: string): Box3 {
  let bounds = stopBounds.get(id);
  if (bounds === undefined) {
    const mesh = createLandmarkModel(id);
    bounds = new Box3().setFromObject(mesh);
    stopBounds.set(id, bounds);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  return bounds;
}

// frontM: reach from the origin toward the road (+Z). ringM: radius sampled for the lowest
// ground so no edge hangs on a slope. plinthM: depth of the model's buried stone base, which
// caps how far it may sink — viewpoints sit on cliff edges where the ring dips into the void.
export const FOOTPRINT: Record<
  string,
  { frontM: number; ringM: number; plinthM: number; roadLevel?: boolean; stopFoundation?: boolean }
> = {
  'tp-ha-giang': { frontM: 9, ringM: 9, plinthM: 1, stopFoundation: true },
  'pho-co-dong-van': { frontM: 15, ringM: 15, plinthM: 1, stopFoundation: true },
  'meo-vac': { frontM: 15, ringM: 15, plinthM: 1, stopFoundation: true },
  'du-gia': { frontM: 15, ringM: 15, plinthM: 1, stopFoundation: true },
  'doc-bac-sum': { frontM: 8, ringM: 5, plinthM: 1, stopFoundation: true },
  'doc-tham-ma': { frontM: 6, ringM: 3, plinthM: 1, stopFoundation: true },
  'yen-minh': { frontM: 10, ringM: 6, plinthM: 1, stopFoundation: true },
  'cot-co-lung-cu': { frontM: 36, ringM: 26, plinthM: 5 },
  'cong-troi-quan-ba': { frontM: 7, ringM: 8, plinthM: 4 },
  'nui-doi-co-tien': { frontM: 130, ringM: 110, plinthM: Infinity },
  'dinh-thu-ho-vuong': { frontM: 40, ringM: 30, plinthM: 5 },
  // A deck at road level on the cliff side; its 24 m wall reaches down the gorge.
  'ma-pi-leng': { frontM: 10, ringM: 10, plinthM: 23, roadLevel: true },
};
export const ROAD_CLEAR_M = 12;
const SHOW_M = 2500;
const HIDE_M = 3000;

export interface LandmarkPlacement {
  id: string;
  /** Route-local metres (x east, y north), as used by placeScenery. */
  x: number;
  y: number;
  headingRad: number;
  exclusionM: number;
  roadElevM: number;
}

export function placeLandmarks(
  route: Pick<Route, 'origin' | 'points'> | RoadNetwork,
  defs: readonly LandmarkDef[],
): LandmarkPlacement[] {
  const projection = createLocalProjection(route.origin);
  const polylines = 'segments' in route ? route.segments.map((s) => s.points) : [route.points];
  const points = polylines.flat();
  return defs.map((def) => {
    const local = projection.toLocal(def);
    let nearest = points[0]!;
    let best = Infinity;
    for (const point of points) {
      const d = Math.hypot(point.x - local.x, point.y - local.y);
      if (d < best) [best, nearest] = [d, point];
    }
    const need = ROAD_CLEAR_M + (FOOTPRINT[def.id]?.frontM ?? 10);
    // Real coordinates sit on the viewpoint itself; shift back so the model clears the asphalt.
    const scale = best > 0 && best < need ? need / best : 1;
    let x = nearest.x + (local.x - nearest.x) * scale;
    let y = nearest.y + (local.y - nearest.y) * scale;
    const headingRad = (def.headingDeg * Math.PI) / 180;
    // Stops on the asphalt have no meaningful radial direction. Use their authored
    // entrance heading instead of amplifying sub-metre coordinate rounding noise.
    if (best < 1 || FOOTPRINT[def.id]?.stopFoundation) {
      // Stops can be several metres off the surveyed centreline. Project onto
      // the actual edges before moving along the explicitly authored side.
      if (FOOTPRINT[def.id]?.stopFoundation) {
        let distance = Infinity;
        for (const line of polylines)
          for (let i = 1; i < line.length; i++) {
            const a = line[i - 1]!,
              b = line[i]!;
            const dx = b.x - a.x,
              dy = b.y - a.y;
            const t = Math.max(
              0,
              Math.min(1, ((local.x - a.x) * dx + (local.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
            );
            const px = a.x + t * dx,
              py = a.y + t * dy;
            const d = Math.hypot(local.x - px, local.y - py);
            if (d < distance) {
              distance = d;
              nearest = { ...a, x: px, y: py, elevM: a.elevM + t * (b.elevM - a.elevM) };
            }
          }
      }
      const site = stopLandmarkSites[def.id];
      if (site !== undefined && 'segments' in route) {
        const segment = route.segments.find((s) => s.stops.some((stop) => stop.id === def.stopId));
        const stop = segment?.stops.find((stop) => stop.id === def.stopId);
        if (segment === undefined || stop === undefined) throw new Error(`Missing site ${def.id}`);
        // The surveyed terrace is within 40 m along the stop's own road. Preserve
        // the authored side and run the same all-branch clearance check below.
        const sample = sampleRouteAt(segment.points, stop.distM + site.alongM);
        nearest = { ...nearest, x: sample.x, y: sample.y, elevM: sample.elevM };
      }
      x = nearest.x - Math.sin(headingRad) * need;
      y = nearest.y + Math.cos(headingRad) * need;
      // Check edges too: a sparse bend can be closer than either of its vertices.
      for (let pass = 0; pass < 32; pass++) {
        let clearance = Infinity;
        for (const line of polylines)
          for (let i = 1; i < line.length; i++) {
            const a = line[i - 1]!,
              b = line[i]!;
            const dx = b.x - a.x,
              dy = b.y - a.y;
            const t = Math.max(
              0,
              Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)),
            );
            clearance = Math.min(clearance, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
          }
        if (clearance >= need - 1e-6) break;
        x -= Math.sin(headingRad) * (need - clearance + 1);
        y += Math.cos(headingRad) * (need - clearance + 1);
      }
    }
    return {
      id: def.id,
      x,
      y,
      headingRad,
      exclusionM: def.exclusionM,
      roadElevM: nearest.elevM,
    };
  });
}

type Active = { mesh: Mesh<BufferGeometry, MeshLambertMaterial>; placed: boolean };

export class LandmarkLayer {
  readonly group = new Group();
  private readonly active = new Map<string, Active>();
  private readonly ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  private terrainVersion = '';

  private readonly placements: readonly LandmarkPlacement[];
  private readonly obstacleIndex = createObstacleIndex();

  constructor(placements: readonly LandmarkPlacement[]) {
    this.placements = placements;
    this.obstacleIndex.add(
      'stop-landmarks',
      placements
        .filter((p) => stopIds.has(p.id))
        .map((p, ordinal) => {
          // Each stop has one continuous solid plinth, including beneath Yen Minh's
          // grove. Its full model envelope is a single box, with no detached trees.
          const bounds = modelBounds(p.id);
          const cx = (bounds.min.x + bounds.max.x) / 2;
          const cz = (bounds.min.z + bounds.max.z) / 2;
          const c = Math.cos(p.headingRad),
            s = Math.sin(p.headingRad);
          return {
            model: 'house',
            ordinal,
            obstacle: {
              shape: 'box',
              kind: 'house',
              x: p.x + c * cx + s * cz,
              y: p.y + s * cx - c * cz,
              halfWidthM: (bounds.max.x - bounds.min.x) / 2,
              halfLengthM: (bounds.max.z - bounds.min.z) / 2,
              // Three +Z maps to (sin r, -cos r) in route coordinates.
              headingRad: Math.PI - p.headingRad,
            },
          };
        }),
    );
  }

  obstaclesNear(x: number, y: number, radiusM: number, into: readonly Obstacle[] = []): Obstacle[] {
    // Like buildings, collisions do not depend on camera culling or cutscene visibility.
    return [...into, ...this.obstacleIndex.query(x, y, radiusM)];
  }

  /** Ids currently drawn on the ground, for telemetry. */
  get visible(): string[] {
    return [...this.active].filter(([, a]) => a.placed).map(([id]) => id);
  }

  update(camera: { position: Vector3 }, terrain: Group) {
    let changed = false;
    for (const p of this.placements) {
      const d = Math.hypot(camera.position.x - p.x, camera.position.z + p.y);
      const current = this.active.get(p.id);
      if (!current && d <= SHOW_M) {
        const mesh = createLandmarkModel(p.id);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.visible = false;
        mesh.rotation.y = p.headingRad;
        this.group.add(mesh);
        this.active.set(p.id, { mesh, placed: false });
        changed = true;
      } else if (current && d > HIDE_M) {
        this.group.remove(current.mesh);
        current.mesh.geometry.dispose();
        current.mesh.material.dispose();
        this.active.delete(p.id);
      }
    }
    const version = terrain.children.map((child) => child.id).join(',');
    if (!changed && version === this.terrainVersion) return;
    this.terrainVersion = version;
    terrain.updateMatrixWorld(true);
    for (const p of this.placements) {
      const entry = this.active.get(p.id);
      if (!entry) continue;
      const { ringM: ring = 10, plinthM = 0, roadLevel = false } = FOOTPRINT[p.id] ?? {};
      const center = this.ground(p.x, -p.y, terrain);
      // No floating fallback: stay hidden until the terrain under the centre is loaded.
      if (center === undefined) {
        entry.placed = false;
        entry.mesh.visible = false;
        continue;
      }
      let ground = center;
      let high = center;
      let samples = 1;
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const h = this.ground(p.x + Math.cos(angle) * ring, -p.y + Math.sin(angle) * ring, terrain);
        if (h !== undefined) {
          ground = Math.min(ground, h);
          high = Math.max(high, h);
          samples++;
        }
      }
      if (FOOTPRINT[p.id]?.stopFoundation) {
        entry.mesh.visible = entry.placed = samples === 9;
        if (samples !== 9) continue;
        // Only the buried plinth has negative Y. Stretch its bottom below the
        // lowest sample; keep the floor above the high edge on sloping ground.
        const positions = entry.mesh.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++)
          if (positions.getY(i) < 0) positions.setY(i, ground - high - 0.4);
        positions.needsUpdate = true;
        entry.mesh.geometry.computeBoundingSphere();
        entry.mesh.position.set(p.x, high + 0.1, -p.y);
        continue;
      }
      const base = roadLevel ? p.roadElevM + 0.5 : Math.max(ground, center - plinthM);
      entry.mesh.position.set(p.x, base, -p.y);
      entry.mesh.visible = true;
      entry.placed = true;
    }
  }

  private ground(x: number, z: number, terrain: Group): number | undefined {
    this.ray.ray.origin.set(x, 5000, z);
    return this.ray.intersectObjects(terrain.children, false)[0]?.point.y;
  }

  dispose() {
    this.obstacleIndex.remove('stop-landmarks');
    for (const { mesh } of this.active.values()) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.active.clear();
    this.group.clear();
  }
}
