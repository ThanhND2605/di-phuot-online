import {
  SCENE_THINGS,
  SEASON_IDS,
  sampleRouteAt,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type { PlacedScene, Vec2 } from '@phuot/shared';
import { haGiangNetwork, haGiangRoadsideScenes, roadsideScenes } from '@phuot/content';
import { InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Vector3 } from 'three';
import type { BufferGeometry, Material } from 'three';
import { describe, expect, it } from 'vitest';
import { sceneThingGeometry } from './roadside-scene-models';
import { RoadsideSceneLayer } from './RoadsideSceneLayer';
import type { RoadsideSceneFrame, SceneTrip } from './RoadsideSceneLayer';

const SITES = { buildings: [], landmarks: [], signs: [] };
/** The drawn asphalt with its white lip. */
const ASPHALT_M = 3.86;
/** The way of the bike, up to the helmet of a rider who stands on the pegs. */
const [BIKE_M, RIDER_TOP_M] = [4.9, 2.4];
/** Above the tallest lorry a kite may fly wherever the wind takes it. */
const SKY_M = 6;
/** Furthest an arm and the thing in its hand reach from the middle of the body. */
const ARM_M = 0.95;

interface Case {
  trip: SceneTrip;
  scene: PlacedScene;
}
const pointsOf = (segmentId: string) =>
  haGiangNetwork.segments.find(({ id }) => id === segmentId)!.points;
const headingAt = ({ spot: { segmentId } }: PlacedScene, distM: number) =>
  sampleRouteAt(pointsOf(segmentId), distM).headingRad;
const bendOf = (scene: PlacedScene) => {
  const turn = headingAt(scene, scene.distM + 9) - headingAt(scene, scene.distM - 9);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
};
/** Every scene on both sides of the road, on its tightest bends and wherever it came first. */
const cases = ((): Case[] => {
  const found = new Map<string, Case[]>();
  for (const seasonId of SEASON_IDS)
    for (let seed = 1; seed <= 60; seed++) {
      const trip: SceneTrip = { seed, seasonId, difficulty: { id: 'phuot' } };
      for (const scene of haGiangRoadsideScenes({ seed, seasonId, difficultyId: 'phuot' }, SITES)) {
        const key = `${scene.spot.eventId} ${scene.spot.side}`;
        found.set(key, [...(found.get(key) ?? []), { trip, scene }]);
      }
    }
  return [...found.values()].flatMap(([first, ...rest]) => [
    first!,
    ...rest.sort((a, b) => bendOf(b.scene) - bendOf(a.scene)).slice(0, 2),
  ]);
})();
const caseOf = (eventId: string): Case =>
  cases.find(({ scene }) => scene.spot.eventId === eventId)!;

/** Ground over the tiles round one place, flat or rising towards the east. */
function plainAt(at: Vec2, elevM: number, slope = 0): RoadsideSceneFrame['terrain'] {
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const size = TERRAIN_TILE_SIZE_M;
  const centre = tileCoordAt(at);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const geometry = new PlaneGeometry(size, size, 2, 2).rotateX(-Math.PI / 2);
      const position = geometry.getAttribute('position');
      const middleM = (ix + 0.5) * size - at.x;
      for (let i = 0; i < position.count; i++)
        position.setY(i, slope * (middleM + position.getX(i)));
      const mesh = new Mesh(geometry, new MeshLambertMaterial());
      mesh.position.set((ix + 0.5) * size, elevM, -(iy + 0.5) * size);
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
/** A rider so far from the scene as the crow flies, on the way to it or already past. */
const riderAt = (scene: PlacedScene, awayM: number, speedMps = 11): RoadsideSceneFrame['rider'] => {
  const headingRad = headingAt(scene, scene.distM);
  return {
    x: scene.x - Math.sin(headingRad) * awayM,
    y: scene.y - Math.cos(headingRad) * awayM,
    headingRad,
    speedMps,
  };
};
function setup({ trip, scene }: Case, dropM = 0.8, slope = 0) {
  const layer = new RoadsideSceneLayer(SITES);
  layer.follow(trip);
  const frame: RoadsideSceneFrame = {
    dtS: 0.05,
    rider: riderAt(scene, 60),
    terrain: plainAt(scene, scene.roadM - dropM, slope),
  };
  const run = (frames: number, patch: Partial<RoadsideSceneFrame> = {}) => {
    for (let i = 0; i < frames; i++) layer.update({ ...frame, ...patch });
  };
  return { layer, scene, run };
}
function ready(of: Case, dropM?: number, slope?: number) {
  const made = setup(of, dropM, slope);
  made.run(60);
  const model = made.layer.group.children.find((child) => child.visible);
  if (!model) throw new Error(`Nothing on show at ${of.scene.spot.id}`);
  model.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  model.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  const people = meshes.filter((mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh);
  const rest = meshes.filter((mesh) => !(mesh instanceof InstancedMesh));
  const things = rest.filter(({ geometry }) => geometry.hasAttribute('cloth'));
  const smoke = rest.filter(({ geometry }) => geometry.hasAttribute('puff'));
  const walls = rest.filter((mesh) => !things.includes(mesh) && !smoke.includes(mesh));
  return { ...made, model, meshes, people, things, smoke, walls };
}
const trianglesOf = ({ geometry }: Mesh) =>
  (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
const matrixOf = (person: InstancedMesh): Matrix4 => {
  const matrix = new Matrix4();
  person.getMatrixAt(0, matrix);
  return matrix.premultiply(person.matrixWorld);
};
const feetOf = (person: InstancedMesh) => new Vector3().setFromMatrixPosition(matrixOf(person));
/** 0 while the arm hangs or works, about 2.5 while it waves. */
const waveOf = (person: InstancedMesh) => person.geometry.getAttribute('iArms').getZ(0);

/** How far a point is from the centre line of the nearest road. */
function roadDistance(scene: PlacedScene): (x: number, y: number) => number {
  const edges = haGiangNetwork.segments.flatMap(({ points }) =>
    points.slice(1).flatMap((b, i) => {
      const a = points[i]!;
      const near = Math.hypot(a.x - scene.x, a.y - scene.y) < 60 + (b.distM - a.distM);
      return near ? [[a, b] as const] : [];
    }),
  );
  return (x, y) =>
    Math.min(
      ...edges.map(([a, b]) => {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const t = ((x - a.x) * dx + (y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy);
        const k = Math.max(0, Math.min(1, t));
        return Math.hypot(x - a.x - dx * k, y - a.y - dy * k);
      }),
    );
}

describe('scenes beside the road', () => {
  it('leave the asphalt and the way of the bike free on both sides of the tightest bends', () => {
    // Six events on two sides, three places each.
    expect(cases).toHaveLength(36);
    expect(Math.max(...cases.map(({ scene }) => bendOf(scene)))).toBeGreaterThan(0.8);
    const at = new Vector3();
    for (const one of cases) {
      const { scene, things, people } = ready(one);
      const label = `${scene.spot.eventId} at ${scene.spot.id}`;
      const gapAt = roadDistance(scene);
      expect(people, label).toHaveLength(scene.people.length);
      for (const person of people) {
        const feet = feetOf(person);
        expect(gapAt(feet.x, -feet.z), label).toBeGreaterThan(ASPHALT_M + ARM_M);
      }
      const { geometry, matrixWorld } = things[0]!;
      const position = geometry.getAttribute('position');
      const cloth = geometry.getAttribute('cloth');
      let [low, high] = [Infinity, Infinity];
      for (let i = 0; i < position.count; i++) {
        at.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
        // Cloth moves by its looseness in the wind; a kite and its string by about twice that.
        const flies = cloth.getX(i) > 1.5;
        const swayM = cloth.getY(i) * (flies ? 2 : 1.3);
        const heightM = at.y - scene.roadM;
        if (flies && heightM - swayM > SKY_M) continue;
        const gapM = gapAt(at.x, -at.z) - swayM;
        if (heightM < RIDER_TOP_M) low = Math.min(low, gapM);
        else high = Math.min(high, gapM);
      }
      expect(low, label).toBeGreaterThan(BIKE_M - 0.12);
      // Roofs and banners may lean closer above everybody's heads, but not over the asphalt.
      expect(high, label).toBeGreaterThan(ASPHALT_M);
    }
  });

  it('are light enough for a phone, terrace and smoke included', () => {
    for (const { eventId } of roadsideScenes) {
      const { meshes, people } = ready(caseOf(eventId), 6);
      const triangles = meshes.reduce((sum, mesh) => sum + trianglesOf(mesh), 0);
      expect(triangles, eventId).toBeGreaterThan(2000);
      expect(triangles, eventId).toBeLessThan(12_000);
      // One call each for the things, the terrace and the smoke.
      expect(meshes.length - people.length, eventId).toBeLessThanOrEqual(3);
    }
  });

  it('are built one piece per frame, long before anybody can see them', () => {
    const { layer, scene, run } = setup(caseOf('cho-tet'));
    const far = { rider: riderAt(scene, 700) };
    run(1, { rider: riderAt(scene, 800) });
    expect(layer.group.children).toHaveLength(0);
    // The first frames read the ground tiles, the next ones make one person each.
    const bodies = () => layer.group.children[0]!.children[0]!.children.length;
    let made = 0;
    for (let i = 0; i < 40; i++) {
      run(1, far);
      expect(bodies() - made).toBeLessThanOrEqual(1);
      made = bodies();
    }
    expect(made).toBe(scene.people.length);
    expect(layer.group.children[0]!.visible).toBe(false);
    // Smoke first, then the people under it.
    run(1, { rider: riderAt(scene, 500) });
    expect([layer.group.children[0]!.visible, layer.count]).toEqual([true, 0]);
    run(1, { rider: riderAt(scene, 300) });
    expect(layer.count).toBe(scene.people.length);
  });

  it('look the same for everybody on the same trip', () => {
    for (const eventId of ['cho-tet', 'mua-gat', 'photo-kids']) {
      const [mine, yours] = [ready(caseOf(eventId)), ready(caseOf(eventId))];
      expect(yours.model.position.toArray()).toEqual(mine.model.position.toArray());
      expect(yours.meshes).toHaveLength(mine.meshes.length);
      for (const [i, { geometry }] of mine.meshes.entries())
        for (const name of ['position', 'color'])
          expect(yours.meshes[i]!.geometry.attributes[name]?.array, name).toEqual(
            geometry.attributes[name]?.array,
          );
      expect(yours.people.map((person) => matrixOf(person).toArray())).toEqual(
        mine.people.map((person) => matrixOf(person).toArray()),
      );
    }
  });

  it('change with the season and with the trip, and only then', () => {
    const golden = caseOf('mua-gat');
    const { layer, run } = ready(golden);
    expect(layer.count).toBe(golden.scene.people.length);
    const before = layer.scenes;
    expect(layer.follow({ ...golden.trip })).toBe(before);
    expect(before.map(({ spot }) => spot.eventId)).toContain('mua-gat');
    const after = layer.follow({ ...golden.trip, seasonId: 'nuoc-do' });
    expect(after.map(({ spot }) => spot.eventId)).not.toContain('mua-gat');
    expect(layer.group.children).toHaveLength(0);
    layer.follow(golden.trip);
    run(60);
    expect(layer.count).toBe(golden.scene.people.length);
    const other = layer.follow({ ...golden.trip, seed: golden.trip.seed + 1 });
    expect(other.map(({ spot }) => spot.id)).not.toEqual(before.map(({ spot }) => spot.id));
  });

  it('wait for the ground, hide during cutscenes and leave when the rider is gone', () => {
    const { layer, scene, run } = setup(caseOf('tea-invite'));
    run(60, { terrain: { meshes: new Map() } });
    expect(layer.count).toBe(0);
    run(60);
    expect(layer.count).toBe(2);
    run(1, { hidden: true });
    expect([layer.count, layer.group.visible]).toEqual([0, false]);
    run(1);
    expect([layer.count, layer.group.visible]).toEqual([2, true]);
    run(1, { rider: riderAt(scene, 1000) });
    expect(layer.group.children).toHaveLength(0);
  });

  it('wave at a rider who comes near, face to face, and stop once the bike is past', () => {
    for (const { eventId } of roadsideScenes) {
      const { scene, people, run } = ready(caseOf(eventId));
      const waves = () => people.map((person) => waveOf(person));
      run(80, { rider: riderAt(scene, 220) });
      expect(Math.max(...waves()), eventId).toBeLessThan(0.05);
      run(80, { rider: riderAt(scene, 100) });
      expect(Math.min(...waves()), eventId).toBeGreaterThan(2);
      for (const [i, person] of people.entries()) {
        const { x, y } = riderAt(scene, 100);
        const { person: who, ...at } = scene.people[i]!;
        const forward = new Vector3(0, 0, -1).transformDirection(matrixOf(person));
        const towards = new Vector3(x - at.x, 0, at.y - y).normalize();
        const neckRad = Math.abs(person.geometry.getAttribute('iHead').getY(0));
        // Whoever sits or holds a kite only turns the head, as far as a neck goes.
        const seated = who.does === 'grill' || who.does === 'sit' || who.does === 'kite';
        expect(forward.angleTo(towards), `${eventId} ${i}`).toBeLessThan(seated ? 2.2 : 0.2);
        expect(neckRad, `${eventId} ${i}`).toBeLessThanOrEqual(1);
        if (seated) expect(neckRad, `${eventId} ${i}`).toBeGreaterThan(0.7);
      }
      run(80, { rider: riderAt(scene, -20) });
      expect(Math.max(...waves()), eventId).toBeLessThan(0.05);
      // A rider who has stopped a little further on is a guest all the same.
      run(80, { rider: riderAt(scene, -8, 0) });
      expect(Math.min(...waves()), eventId).toBeGreaterThan(2);
    }
  });

  it('stand still while the ride is paused', () => {
    const { people, run } = ready(caseOf('mua-gat'));
    const pose = () =>
      people.map((person) => [
        ...matrixOf(person).toArray(),
        ...person.geometry.getAttribute('iArms').array,
      ]);
    const before = pose();
    run(5, { dtS: 0 });
    expect(pose()).toEqual(before);
    run(5);
    expect(pose()).not.toEqual(before);
  });

  it('stand on low ground, but on a terrace level with the road above a drop', () => {
    const near = ready(caseOf('corn-seller'), 0.8);
    expect(near.walls).toHaveLength(0);
    expect(feetOf(near.people[0]!).y).toBeCloseTo(near.scene.roadM - 0.8, 5);
    for (const eventId of ['corn-seller', 'cho-tet']) {
      const { scene, people, walls } = ready(caseOf(eventId), 6);
      expect(Math.abs(feetOf(people[0]!).y - scene.people[0]!.roadM)).toBeLessThan(0.15);
      const position = walls[0]!.geometry.getAttribute('position');
      const gapAt = roadDistance(scene);
      const at = new Vector3();
      let lowestM = Infinity;
      for (let i = 0; i < position.count; i++) {
        at.fromBufferAttribute(position, i).applyMatrix4(walls[0]!.matrixWorld);
        lowestM = Math.min(lowestM, at.y);
        // It starts under the lip of the road and never lies on the asphalt.
        expect(gapAt(at.x, -at.z)).toBeGreaterThan(3.5);
      }
      expect(lowestM).toBeLessThan(scene.roadM - 6);
    }
  });

  it('put a parasol on a terrace where it would float on one side of a slope', () => {
    const gentle = ready(caseOf('corn-seller'), 0.2, 0.06);
    expect(gentle.walls).toHaveLength(0);
    const steep = ready(caseOf('corn-seller'), 0.2, 0.2);
    expect(steep.walls).toHaveLength(1);
    const feetM = feetOf(steep.people[0]!).y - steep.scene.people[0]!.roadM;
    expect(Math.abs(feetM)).toBeLessThan(0.15);
  });

  it('free everything they made', () => {
    const { layer, meshes } = ready(caseOf('cho-tet'), 6);
    const parts = new Set<BufferGeometry | Material>(
      meshes.flatMap(({ geometry, material }) => [geometry, ...[material].flat()]),
    );
    for (const { customDepthMaterial } of meshes)
      if (customDepthMaterial) parts.add(customDepthMaterial);
    const freed = new Set<unknown>();
    for (const part of parts)
      if ('attributes' in part) part.addEventListener('dispose', () => freed.add(part));
      else part.addEventListener('dispose', () => freed.add(part));
    layer.dispose();
    expect(freed.size).toBe(parts.size);
    expect(layer.group.children).toHaveLength(0);
  });
});

describe('things of a roadside scene', () => {
  it('fit into the room that is kept free for them, whatever the place', () => {
    for (const { eventId, things } of roadsideScenes)
      for (const thing of things) {
        const { rightM, roadM } = SCENE_THINGS[thing.kind];
        for (const seed of [1, 98_000, 36_917]) {
          const geometry = sceneThingGeometry(thing, seed);
          const position = geometry.getAttribute('position');
          let [x, front, lowest] = [0, 0, Infinity];
          for (let i = 0; i < position.count; i++) {
            lowest = Math.min(lowest, position.getY(i));
            if (position.getY(i) > RIDER_TOP_M) continue;
            x = Math.max(x, Math.abs(position.getX(i)));
            // The road is where everything looks, in front.
            front = Math.max(front, -position.getZ(i));
          }
          const label = `${thing.kind} of ${eventId}`;
          expect(x, label).toBeLessThanOrEqual(rightM + 0.1);
          expect(front, label).toBeLessThanOrEqual(roadM + 0.1);
          // Everything reaches into the ground; only the string of a kite is in somebody's hand.
          expect(lowest, label).toBeLessThan(thing.kind === 'kite' ? 1.3 : 0.02);
          geometry.dispose();
        }
      }
  });
});
