import {
  BIKE_RADIUS_M,
  besideRoad,
  routeHeadingAt,
  sampleRouteAt,
  SPEED_SCALE,
  TERRAIN_TILE_SIZE_M,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import { haGiangNetwork } from '@phuot/content';
import { Mesh, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { Body } from './life-body';
import { LifeLayer, type LifeRider } from './LifeLayer';
import { lifeModels } from './life-models';

const { points } = haGiangNetwork.segments.find(({ id }) => id === 'ha-giang')!;
const CAMERA = new PerspectiveCamera(60, 16 / 9, 0.1, 3000);
const GROUND_M = 100;

function flat(around: { x: number; y: number }) {
  const size = TERRAIN_TILE_SIZE_M;
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const centre = tileCoordAt(around);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const geometry = new PlaneGeometry(size, size).rotateX(-Math.PI / 2);
      const mesh = new Mesh(geometry, new MeshLambertMaterial());
      mesh.position.set((ix + 0.5) * size, GROUND_M, -(iy + 0.5) * size);
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
/** On a line beside the road, which is how somebody rides who mows down the verge. */
function riderAt(distM: number, lateralM: number, speedMps: number): LifeRider {
  const { x, y } = besideRoad(points, distM, lateralM);
  const headingRad = routeHeadingAt(points, distM);
  return { segmentId: 'ha-giang', distM, dir: 1, x, y, headingRad, speedMps };
}
function bodiesOf(layer: LifeLayer): Body[] {
  const crowd = Reflect.get(layer, 'crowd') as {
    residents(): Iterable<object>;
    herds(): Iterable<object>;
  };
  const actors = Reflect.get(layer, 'actors') as WeakMap<
    object,
    { bodies: Body[]; grounded: boolean }
  >;
  return [...crowd.residents(), ...crowd.herds()].flatMap((who) => {
    const actor = actors.get(who);
    return actor?.grounded ? actor.bodies : [];
  });
}
const reachM = (body: Body) => lifeModels[body.kind].reachM * body.scale + BIKE_RADIUS_M;

function setup(distM: number) {
  const layer = new LifeLayer(haGiangNetwork, 1, { buildings: [], landmarks: [], signs: [] });
  const start = riderAt(distM, 0, 0);
  const terrain = flat(start);
  let last: LifeRider | undefined;
  const frame = (rider: LifeRider, dtS: number, jumped = false) => {
    layer.update({
      dtS,
      rider,
      riddenFrom: jumped ? undefined : last,
      scene: { clockMin: 7 * 60, raining: false, seasonId: 'hoa-dao' },
      detail: 1,
      camera: CAMERA,
      terrain,
    });
    last = rider;
  };
  for (let i = 0; i < 60; i++) frame(start, 0.05);
  return { layer, frame };
}

describe('people and animals get out of the way', () => {
  it.each([
    [60, 5],
    [5, 5],
    [60, -5.5],
    [5, -5.5],
  ])('at %i pictures a second, riding %f m beside the middle of the road', (fps, lateralM) => {
    const fromM = 143_000;
    const speedMps = 25 / 3.6;
    const { layer, frame } = setup(fromM);
    frame(riderAt(fromM, lateralM, speedMps), 1 / fps, true);
    let dodged = 0;
    let hopped = false;
    const stepM = (speedMps * SPEED_SCALE) / fps;
    for (let distM = fromM + stepM; distM < fromM + 220; distM += stepM) {
      const rider = riderAt(distM, lateralM, speedMps);
      frame(rider, 1 / fps);
      dodged = Math.max(dodged, layer.dodging);
      for (const body of bodiesOf(layer)) {
        expect(Math.hypot(body.x - rider.x, body.y - rider.y)).toBeGreaterThan(reachM(body) - 1e-6);
        // This plain lies far below the road: whoever hops on the verge stays down there.
        const verge = Math.hypot(body.x - rider.x, body.y - rider.y) < 3 && lateralM > 0;
        if (verge && body.dodge.dx !== 0 && body.homeElevM === GROUND_M)
          expect(body.elevM).toBeLessThan(sampleRouteAt(points, distM).elevM + 0.2);
        hopped ||= body.hopS > 0;
      }
    }
    expect(dodged).toBeGreaterThan(0);
    expect(hopped).toBe(true);
    // Once the bike has gone everybody walks home.
    const away = riderAt(fromM + 220, 0, 0);
    frame(away, 0.05, true);
    for (let i = 0; i < 200; i++) frame(away, 0.05);
    expect(layer.dodging).toBe(0);
  });

  it.each([60, 5])('lets a bike through a crossing herd at full speed, %i fps', (fps) => {
    const { layer, frame } = setup(4_900);
    const herdM = layer.forceHerd(riderAt(4_900, 0, 0), 168_000)!;
    const wait = riderAt(herdM - 60, 0, 0);
    frame(wait, 0.05, true);
    for (let i = 0; i < 160; i++) frame(wait, 0.05);
    expect(layer.blockingHerds()).toHaveLength(1);
    const speedMps = 12.5;
    const stepM = (speedMps * SPEED_SCALE) / fps;
    let dodged = 0;
    for (let distM = herdM - 60; distM < herdM + 40; distM += stepM) {
      const rider = riderAt(distM, 0, speedMps);
      frame(rider, 1 / fps);
      dodged = Math.max(dodged, layer.dodging);
      for (const body of bodiesOf(layer))
        expect(Math.hypot(body.x - rider.x, body.y - rider.y)).toBeGreaterThan(reachM(body) - 1e-6);
    }
    expect(dodged).toBeGreaterThan(1);
    // They finish crossing behind the rider's back.
    const away = riderAt(herdM + 60, 0, 0);
    for (let i = 0; i < 700; i++) frame(away, 0.05);
    expect(layer.herdsToCross.some(({ distM }) => distM === herdM)).toBe(false);
    expect(layer.dodging).toBe(0);
  });

  it('does not startle the people beside the road when the bike keeps to it', () => {
    const { layer, frame } = setup(143_000);
    for (let distM = 143_000; distM < 143_220; distM += 0.6) {
      frame(riderAt(distM, 1.6, 12), 1 / 60);
      expect(layer.dodging).toBe(0);
    }
  });

  it('holds still in mid-hop while the ride is paused', () => {
    const { layer, frame } = setup(143_000);
    const stepM = (7 * SPEED_SCALE) / 60;
    let distM = 143_000;
    while (layer.dodging === 0 && distM < 143_220) frame(riderAt((distM += stepM), 5, 7), 1 / 60);
    expect(layer.dodging).toBeGreaterThan(0);
    const places = () => bodiesOf(layer).map(({ x, y, elevM, riseM }) => [x, y, elevM, riseM]);
    const before = places();
    for (let i = 0; i < 20; i++) frame(riderAt(distM, 5, 7), 0);
    expect(places()).toEqual(before);
  });

  it('is not swept along by fast travel', () => {
    const { layer, frame } = setup(143_000);
    frame(riderAt(143_150, 0, 0), 0.05, true);
    expect(layer.dodging).toBe(0);
  });
});
