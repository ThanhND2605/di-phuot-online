import {
  GROUND_SIZE,
  sampleRouteAt,
  SEASON_IDS,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type { GroundKind, PlacedScene } from '@phuot/shared';
import { haGiangNetwork, haGiangRoadsideScenes } from '@phuot/content';
import { InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3 } from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { RoadsideSceneLayer } from './RoadsideSceneLayer';
import type { RoadsideSceneFrame, SceneTrip } from './RoadsideSceneLayer';

const SITES = { buildings: [], landmarks: [], signs: [] };
/** Half a minute at the speed limit from the place where the building starts to where it shows. */
const BUILD_FRAMES = 420;
const [BIKE_M, RIDER_TOP_M] = [4.9, 2.4];

interface Case {
  trip: SceneTrip;
  scene: PlacedScene;
}
type Heights = (x: number, y: number) => number;
/** The first place of each kind on each side of the road. */
const cases = ((): Case[] => {
  const found = new Map<string, Case>();
  for (const seasonId of SEASON_IDS)
    for (let seed = 1; seed <= 30; seed++) {
      const trip: SceneTrip = { seed, seasonId, difficulty: { id: 'relaxed' } };
      for (const scene of haGiangRoadsideScenes(
        { seed, seasonId, difficultyId: 'relaxed' },
        SITES,
      )) {
        const key = `${scene.ground?.kind} ${scene.spot.side}`;
        if (scene.ground && !found.has(key)) found.set(key, { trip, scene });
      }
    }
  return [...found.values()];
})();
const caseOf = (kind: GroundKind): Case => cases.find(({ scene }) => scene.ground?.kind === kind)!;
const KINDS = ['market', 'field', 'meadow'] as const;

/** Ground with a point every eight metres, at the given height above the road of the scene. */
function terrainOf(scene: PlacedScene, heights: Heights): RoadsideSceneFrame['terrain'] {
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const size = TERRAIN_TILE_SIZE_M;
  const centre = tileCoordAt(scene);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const geometry = new PlaneGeometry(size, size, size / 8, size / 8).rotateX(-Math.PI / 2);
      const position = geometry.getAttribute('position');
      const [x, y] = [(ix + 0.5) * size, (iy + 0.5) * size];
      for (let i = 0; i < position.count; i++)
        position.setY(i, heights(x + position.getX(i) - scene.x, y - position.getZ(i) - scene.y));
      const mesh = new Mesh(geometry, new MeshLambertMaterial());
      mesh.position.set(x, scene.roadM, -y);
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
const flat: Heights = () => -0.4;
/** As steep and as bumpy as the ground of the list may be. */
const hilly: Heights = (x, y) => 0.12 * x + 0.05 * y + 0.7 * Math.sin(x / 9) * Math.cos(y / 11);

/** As steep as a field may be: it climbs away from the road, a little along it, and has bumps. */
const steepFor =
  ({ ground, x: sceneX, y: sceneY }: PlacedScene): Heights =>
  (x, y) => {
    const [sin, cos] = [Math.sin(ground!.headingRad), Math.cos(ground!.headingRad)];
    const [dx, dy] = [x + sceneX - ground!.x, y + sceneY - ground!.y];
    const [right, away] = [dx * cos - dy * sin, -(dx * sin + dy * cos)];
    return 0.32 * away + 0.05 * right + 0.4 * Math.sin(right / 8) * Math.cos(away / 7) - 0.6;
  };

const pointsOf = ({ spot }: PlacedScene) =>
  haGiangNetwork.segments.find(({ id }) => id === spot.segmentId)!.points;
const riderAt = (scene: PlacedScene, awayM: number, speedMps = 11): RoadsideSceneFrame['rider'] => {
  const { headingRad } = sampleRouteAt(pointsOf(scene), scene.distM);
  return {
    x: scene.x - Math.sin(headingRad) * awayM,
    y: scene.y - Math.cos(headingRad) * awayM,
    headingRad,
    speedMps,
  };
};
function setup({ trip, scene }: Case, heights: Heights = flat) {
  const layer = new RoadsideSceneLayer(SITES);
  layer.follow(trip);
  const frame: RoadsideSceneFrame = {
    dtS: 0.05,
    rider: riderAt(scene, 40),
    terrain: terrainOf(scene, heights),
    detail: 1,
  };
  const run = (frames: number, patch: Partial<RoadsideSceneFrame> = {}) => {
    for (let i = 0; i < frames; i++) layer.update({ ...frame, ...patch });
  };
  return { layer, scene, run };
}
function ready(of: Case, heights?: Heights) {
  const made = setup(of, heights);
  made.run(BUILD_FRAMES);
  const model = made.layer.group.children.find((child) => child.visible);
  if (!model) throw new Error(`Nothing on show at ${of.scene.spot.id}`);
  model.updateMatrixWorld(true);
  return { ...made, model };
}
const isDrawn = (mesh: Object3D): boolean => mesh.visible && (!mesh.parent || isDrawn(mesh.parent));
/** Everything the camera draws, and what the sun draws again for the shadows. */
function drawn(model: Object3D) {
  const meshes: Mesh[] = [];
  model.traverse((child) => {
    if (!(child instanceof Mesh) || !isDrawn(child)) return;
    if (child instanceof InstancedMesh && child.count === 0) return;
    meshes.push(child);
  });
  const copies = (mesh: Mesh) => (mesh instanceof InstancedMesh ? mesh.count : 1);
  const triangles = (mesh: Mesh) =>
    (copies(mesh) * (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count)) /
    3;
  const sum = (of: Mesh[]) => of.reduce((total, mesh) => total + triangles(mesh), 0);
  return { calls: meshes.length, triangles: sum(meshes), meshes };
}
/** The people nearby and far away, wherever their batches put them. */
function peopleOf(model: Object3D): { at: Vector3; wave: number }[] {
  const matrix = new Matrix4();
  return drawn(model).meshes.flatMap((mesh) => {
    const arms = mesh.geometry.getAttribute('iArms');
    // The copies for the sun stand exactly where the people do.
    if (!(mesh instanceof InstancedMesh) || !arms || mesh.castShadow) return [];
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      const at = new Vector3().setFromMatrixPosition(matrix.premultiply(mesh.matrixWorld));
      return { at, wave: arms.getZ(i) };
    });
  });
}
interface Face {
  points: [Vector3, Vector3, Vector3];
  topM: number;
  areaM2: number;
}
/** Triangles of the ground by how they lie: within ten degrees of level, within six of upright. */
function facesOf(geometry: BufferGeometry): Record<'level' | 'upright' | 'slanted', Face[]> {
  const position = geometry.getAttribute('position');
  const { index } = geometry;
  const faces = { level: [] as Face[], upright: [] as Face[], slanted: [] as Face[] };
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const points = [0, 1, 2].map((k) =>
      new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k),
    ) as Face['points'];
    const [a, b, c] = points;
    const across = b.clone().sub(a).cross(c.clone().sub(a));
    const areaM2 = across.length() / 2;
    if (areaM2 < 1e-6) continue;
    const up = Math.abs(across.y) / (2 * areaM2);
    const face = { points, areaM2, topM: Math.max(a.y, b.y, c.y) };
    faces[up > 0.985 ? 'level' : up < 0.1 ? 'upright' : 'slanted'].push(face);
  }
  return faces;
}
/** Whether a face lies above or below a place, seen from the sky. */
function isOver({ points }: Face, x: number, z: number): boolean {
  const sides = points.map((a, i) => {
    const b = points[(i + 1) % 3]!;
    return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
  });
  return sides.every((side) => side >= -1e-9) || sides.every((side) => side <= 1e-9);
}
/** Distance on the map between a place and an upright face, which is a line there. */
function flatGapM(points: Face['points'], { x, z }: Vector3): number {
  const gaps = points.map((a, i) => {
    const b = points[(i + 1) % 3]!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = ((x - a.x) * dx + (z - a.z) * dz) / Math.max(1e-9, dx * dx + dz * dz);
    const k = Math.max(0, Math.min(1, t));
    return Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
  });
  return Math.min(...gaps);
}
const nearestRoadM = (scene: PlacedScene): ((x: number, y: number) => number) => {
  const near = haGiangNetwork.segments.flatMap(({ points }) =>
    points.slice(1).flatMap((b, i) => {
      const a = points[i]!;
      const reachM = 160 + b.distM - a.distM;
      return Math.hypot(a.x - scene.x, a.y - scene.y) < reachM ? [[a, b] as const] : [];
    }),
  );
  return (x, y) =>
    Math.min(
      ...near.map(([a, b]) => {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const t = ((x - a.x) * dx + (y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy);
        const k = Math.max(0, Math.min(1, t));
        return Math.hypot(x - a.x - dx * k, y - a.y - dy * k);
      }),
    );
};

describe('wide scenes', () => {
  it('stay within what a phone can draw wherever the rider stops', () => {
    for (const { scene, trip } of cases) {
      const { model, run } = ready({ scene, trip }, hilly);
      for (let awayM = -60; awayM <= 60; awayM += 5) {
        run(1, { rider: riderAt(scene, awayM, 0) });
        const { calls, triangles } = drawn(model);
        expect(calls, `${scene.spot.id} at ${awayM}`).toBeLessThan(25);
        expect(triangles, `${scene.spot.id} at ${awayM}`).toBeLessThan(60_000);
      }
    }
  });
  it('stay within what a phone can draw, and cost little from afar', () => {
    for (const kind of KINDS) {
      const { scene, model, run } = ready(caseOf(kind), hilly);
      run(1, { rider: riderAt(scene, 10, 0) });
      const near = drawn(model);
      expect(near.calls, kind).toBeLessThanOrEqual(25);
      expect(near.triangles, kind).toBeLessThan(60_000);
      expect(near.triangles, kind).toBeGreaterThan(12_000);
      run(1, { rider: riderAt(scene, 300) });
      const far = drawn(model);
      expect(far.calls, kind).toBeLessThanOrEqual(8);
      expect(far.triangles, kind).toBeLessThan(40_000);
      run(1, { rider: riderAt(scene, 10, 0), detail: 0.3 });
      expect(drawn(model).triangles, kind).toBeLessThan(near.triangles * 0.8);
    }
  });

  it('fill up little by little on the way there, so no plant is seen to appear', () => {
    for (const kind of ['field', 'meadow'] as const) {
      const { scene, model, run } = ready(caseOf(kind), hilly);
      const plantsAt = (awayM: number): number => {
        run(1, { rider: riderAt(scene, awayM) });
        return drawn(model).meshes.reduce(
          (sum, mesh) =>
            sum + (mesh.geometry.hasAttribute('iTint') ? (mesh as InstancedMesh).count : 0),
          0,
        );
      };
      const all = plantsAt(20);
      expect(all, kind).toBeGreaterThan(1000);
      let before = plantsAt(500);
      expect(before, kind).toBe(0);
      // Four metres are a third of a second at the speed limit.
      for (let awayM = 496; awayM >= 20; awayM -= 4) {
        const now = plantsAt(awayM);
        expect(now, `${kind} at ${awayM} m`).toBeGreaterThanOrEqual(before);
        expect(now - before, `${kind} at ${awayM} m`).toBeLessThan(all * 0.08);
        before = now;
      }
      expect(before, kind).toBe(all);
    }
  });

  it('are ready long before they are seen, one small piece per frame', () => {
    for (const kind of KINDS) {
      const { layer, scene, run } = setup(caseOf(kind), hilly);
      const far = { rider: riderAt(scene, 740) };
      run(1, { rider: riderAt(scene, 940) });
      expect(layer.group.children, kind).toHaveLength(0);
      run(BUILD_FRAMES, far);
      expect(layer.group.children.map(({ visible }) => visible)).toContain(false);
      run(1, { rider: riderAt(scene, 700) });
      expect(
        layer.group.children.some(({ visible }) => visible),
        kind,
      ).toBe(true);
      expect(layer.count, kind).toBe(0);
      run(1, { rider: riderAt(scene, 300) });
      expect(layer.count, kind).toBeGreaterThanOrEqual(scene.people.length);
      run(1, { rider: riderAt(scene, 1200) });
      expect(layer.group.children, kind).toHaveLength(0);
    }
  });

  it('have everybody on the ground, on bumpy slopes too', () => {
    for (const one of cases) {
      const { scene, model, run } = ready(one, hilly);
      for (const awayM of [6, 200]) {
        run(30, { rider: riderAt(scene, awayM) });
        const people = peopleOf(model);
        expect(people).toHaveLength(scene.people.length);
        for (const { at } of people) {
          const aboveM = at.y - scene.roadM - hilly(at.x - scene.x, -at.z - scene.y);
          expect(aboveM, scene.spot.id).toBeGreaterThan(-0.5);
          // One step of a rice terrace, or the low wall that a stall stands on.
          expect(aboveM, scene.spot.id).toBeLessThan(scene.ground?.kind === 'field' ? 1.7 : 0.9);
        }
      }
    }
  });

  it('cut a steep field into terraces: level treads, low steps, and all the rice on the treads', () => {
    for (const one of cases.filter(({ scene }) => scene.ground?.kind === 'field')) {
      const { model } = ready(one, steepFor(one.scene));
      const { meshes } = drawn(model);
      const field = meshes.find(
        (mesh) =>
          !(mesh instanceof InstancedMesh) &&
          !mesh.castShadow &&
          mesh.geometry.hasAttribute('cloth'),
      )!;
      const toField = field.matrixWorld.clone().invert();
      const { alongM, deepM } = GROUND_SIZE.field;
      const isInside = (x: number, z: number, edgeM: number) =>
        Math.abs(x) < alongM / 2 - edgeM && z > edgeM && z < deepM - edgeM;
      const { level, upright, slanted } = facesOf(field.geometry);
      const area = (faces: Face[]) => faces.reduce((sum, face) => sum + face.areaM2, 0);
      // A face between level and upright is a step whose colour is smeared over the slope.
      expect(area(slanted)).toBeLessThan(0.01 * area(level));
      expect(area(upright)).toBeGreaterThan(0.1 * area(level));

      const earthAt = (x: number, z: number): number =>
        Math.min(...level.filter((face) => isOver(face, x, z)).map(({ topM }) => topM));
      // Up the hill through what has been cut, where no rice hides the ground.
      const steps: number[] = [];
      for (const x of [-34, -25, -14]) {
        let before = earthAt(x, 2);
        for (let z = 2.25; z < deepM - 2; z += 0.25) {
          const now = earthAt(x, z);
          expect(Number.isFinite(now), `ground at ${x}, ${z}`).toBe(true);
          const riserM = Math.abs(now - before);
          if (riserM > 0.02) steps.push(riserM);
          expect(riserM < 0.02 || riserM > 0.5, `step of ${riserM} m at ${x}, ${z}`).toBe(true);
          expect(riserM).toBeLessThan(1.5);
          before = now;
        }
      }
      expect(steps.length).toBeGreaterThanOrEqual(3 * 6);
      const lowM = earthAt(-25, 2);
      const stepM = Math.min(...steps);
      const offTreadM = (heightM: number) => {
        const inSteps = (heightM - lowM) / stepM;
        return Math.abs(inSteps - Math.round(inSteps)) * stepM;
      };

      const matrix = new Matrix4();
      const root = new Vector3();
      const risers = upright.filter(
        ({ points: [a, b, c] }) =>
          isInside((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, 3) &&
          offTreadM(Math.max(a.y, b.y, c.y)) < 0.02,
      );
      const plants = meshes.filter(({ geometry }) => geometry.hasAttribute('iTint'));
      expect(plants).toHaveLength(2);
      for (const mesh of plants as InstancedMesh[]) {
        expect(mesh.count).toBeGreaterThan(500);
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          root.setFromMatrixPosition(matrix.premultiply(mesh.matrixWorld)).applyMatrix4(toField);
          expect(offTreadM(root.y), `plant ${i} at height ${root.y}`).toBeLessThan(0.06);
          const besideRiser = risers.some(({ points }) => flatGapM(points, root) < 0.12);
          expect(besideRiser, `plant ${i} at ${root.x}, ${root.z}`).toBe(false);
        }
      }
    }
  });

  it('leave the way of the bike free', () => {
    const at = new Vector3();
    for (const one of cases) {
      const { scene, model } = ready(one);
      const gapAt = nearestRoadM(scene);
      for (const mesh of drawn(model).meshes) {
        if (mesh instanceof InstancedMesh || mesh.geometry.hasAttribute('puff')) continue;
        const position = mesh.geometry.getAttribute('position');
        let gapM = Infinity;
        for (let i = 0; i < position.count; i++) {
          at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          const heightM = at.y - scene.roadM;
          // Trodden earth may reach the verge; whatever stands up may not.
          if (heightM > -0.1 && heightM < RIDER_TOP_M) gapM = Math.min(gapM, gapAt(at.x, -at.z));
        }
        expect(gapM, scene.spot.id).toBeGreaterThan(BIKE_M);
      }
    }
  });

  it('greet whoever stops: children far out in the meadow come running, but not to the road', () => {
    const { scene, model, run } = ready(caseOf('meadow'));
    const gapAt = nearestRoadM(scene);
    const nearestM = () => Math.min(...peopleOf(model).map(({ at }) => gapAt(at.x, -at.z)));
    run(80, { rider: riderAt(scene, 300) });
    const before = peopleOf(model);
    const playingM = nearestM();
    expect(before.map(({ wave }) => wave)).not.toContain(2.5);
    expect(Math.max(...before.map(({ wave }) => wave))).toBeLessThan(0.05);
    run(160, { rider: riderAt(scene, 2, 0) });
    const after = peopleOf(model);
    // The one who flies the largest kite has only one hand free.
    expect(after.filter(({ wave }) => wave > 2).length).toBeGreaterThanOrEqual(5);
    expect(nearestM()).toBeLessThan(playingM - 2);
    expect(nearestM()).toBeGreaterThanOrEqual(20);
  });

  it('let the crowd of a market go about its business, while those by the road look up', () => {
    const { scene, model, run } = ready(caseOf('market'));
    run(80, { rider: riderAt(scene, 4, 0) });
    const waving = peopleOf(model).filter(({ wave }) => wave > 2).length;
    expect(waving).toBeGreaterThanOrEqual(3);
    expect(waving).toBeLessThan(scene.people.length * 0.7);
    const before = peopleOf(model);
    run(100, { rider: riderAt(scene, 4, 0) });
    const moved = peopleOf(model).filter(({ at }, i) => at.distanceTo(before[i]!.at) > 1).length;
    expect(moved).toBeGreaterThanOrEqual(3);
  });

  it('stand still while the ride is paused', () => {
    const { model, run } = ready(caseOf('market'));
    const now = () => peopleOf(model).map(({ at, wave }) => [...at.toArray(), wave]);
    const before = now();
    run(5, { dtS: 0 });
    expect(now()).toEqual(before);
    run(5);
    expect(now()).not.toEqual(before);
  });

  it('look the same for everybody on the same trip, and fill their ground', () => {
    for (const kind of KINDS) {
      const [mine, yours] = [ready(caseOf(kind), hilly), ready(caseOf(kind), hilly)];
      const shapes = ({ model }: typeof mine) =>
        drawn(model).meshes.map((mesh) => [
          mesh.matrixWorld.toArray(),
          mesh.geometry.getAttribute('position').array,
          mesh instanceof InstancedMesh ? mesh.instanceMatrix.array : [],
        ]);
      expect(shapes(yours)).toEqual(shapes(mine));
      const { alongM, deepM } = GROUND_SIZE[kind];
      const { x, y } = mine.scene.ground!;
      const spread = drawn(mine.model).meshes.map(({ geometry }) => {
        geometry.computeBoundingBox();
        return geometry.boundingBox!.getSize(new Vector3());
      });
      expect(Math.max(...spread.map((size) => size.x)), kind).toBeGreaterThan(alongM * 0.85);
      expect(Math.max(...spread.map((size) => size.z)), kind).toBeGreaterThan(deepM * 0.85);
      expect(Math.hypot(x - mine.scene.x, y - mine.scene.y)).toBeLessThan(60);
    }
  });

  it('free everything they made', () => {
    for (const kind of KINDS) {
      const { layer, model } = ready(caseOf(kind), hilly);
      const parts = new Set<BufferGeometry | Material>();
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const { geometry, material, customDepthMaterial } = child as Mesh;
        for (const part of [geometry, ...[material].flat(), customDepthMaterial])
          if (part) parts.add(part);
      });
      const freed = new Set<unknown>();
      for (const part of parts)
        if ('attributes' in part) part.addEventListener('dispose', () => freed.add(part));
        else part.addEventListener('dispose', () => freed.add(part));
      layer.dispose();
      expect(freed.size, kind).toBe(parts.size);
      expect(layer.group.children).toHaveLength(0);
    }
  });
});
