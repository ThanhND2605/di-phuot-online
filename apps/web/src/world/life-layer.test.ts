import { sampleRouteAt, TERRAIN_TILE_SIZE_M, tileCoordAt, tileKey } from '@phuot/shared';
import type { LifeKind } from '@phuot/shared';
import { haGiangNetwork } from '@phuot/content';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEEP_M } from './life-crowd';
import { LIFE_CAPACITY, LifeLayer, type LifeFrame, type LifeRider } from './LifeLayer';

const SITES = { buildings: [], landmarks: [], signs: [] };
const MORNING = 7 * 60;
const groundM = (x: number, y: number) => 100 + 0.05 * x - 0.03 * y;

/** A tilted plain over the few tiles round the rider. */
function plain(rider: LifeRider) {
  const size = TERRAIN_TILE_SIZE_M;
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const centre = tileCoordAt(rider);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const geometry = new PlaneGeometry(size, size, 8, 8).rotateX(-Math.PI / 2);
      const mesh = new Mesh(geometry, new MeshLambertMaterial());
      const x = (ix + 0.5) * size;
      const y = (iy + 0.5) * size;
      mesh.position.set(x, 0, -y);
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++)
        positions.setY(i, groundM(x + positions.getX(i), y - positions.getZ(i)));
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
function riderAt(segmentId: string, distM: number): LifeRider {
  const segment = haGiangNetwork.segments.find(({ id }) => id === segmentId)!;
  const { x, y, headingRad } = sampleRouteAt(segment.points, distM);
  return { segmentId, distM, dir: 1, x, y, headingRad };
}
function setup(rider: LifeRider, seed = 1) {
  const layer = new LifeLayer(haGiangNetwork, seed, SITES);
  const terrain = plain(rider);
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 3000);
  const run = (frames: number, patch: Partial<LifeFrame> = {}) => {
    const at = patch.rider ?? rider;
    camera.position.set(
      at.x - 8 * Math.sin(at.headingRad),
      groundM(at.x, at.y) + 300,
      -at.y + 8 * Math.cos(at.headingRad),
    );
    camera.lookAt(at.x, groundM(at.x, at.y), -at.y);
    for (let i = 0; i < frames; i++)
      layer.update({
        dtS: 0.05,
        rider: at,
        scene: { clockMin: MORNING, raining: false, seasonId: 'hoa-dao' },
        detail: 1,
        camera,
        terrain,
        ...patch,
      });
  };
  return { layer, run };
}
const batches = (layer: LifeLayer) =>
  layer.group.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
function placed(layer: LifeLayer) {
  const matrix = new Matrix4();
  return batches(layer).flatMap((mesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      const position = new Vector3();
      const scale = new Vector3();
      matrix.decompose(position, new Quaternion(), scale);
      return { x: position.x, y: -position.z, elevM: position.y, scale: scale.x };
    }),
  );
}
const TOWN = riderAt('ha-giang', 143_000);
const MARKET = riderAt('lung-cu-sa-phin', 60);

afterEach(() => void vi.unstubAllGlobals());

describe('LifeLayer', () => {
  it('stands everybody on the drawn ground, near the rider only', () => {
    const { layer, run } = setup(TOWN);
    run(60);
    const bodies = placed(layer);
    expect(bodies.length).toBeGreaterThan(15);
    for (const { x, y, elevM } of bodies) {
      // Steps sink the hips by a few centimetres.
      expect(Math.abs(elevM - groundM(x, y))).toBeLessThan(0.2);
      expect(Math.hypot(x - TOWN.x, y - TOWN.y)).toBeLessThan(215);
    }
  });

  it('stays inside the drawing budget on the busiest street of the map', () => {
    const { layer, run } = setup(MARKET);
    run(60, { scene: { clockMin: 1440 + MORNING, raining: false, seasonId: 'he-lua-xanh' } });
    let triangles = 0;
    let calls = 1;
    for (const mesh of batches(layer)) {
      const each = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
      const passes = mesh.castShadow ? 2 : 1;
      if (mesh.count) calls += passes;
      triangles += each * mesh.count * passes;
    }
    const kinds = Object.keys(LIFE_CAPACITY) as LifeKind[];
    expect(batches(layer)).toHaveLength(kinds.length);
    expect(layer.people + layer.animals).toBeGreaterThan(80);
    expect(calls).toBeLessThanOrEqual(20);
    // Counts every shadow as if the whole street were in the shadow map, which it never is.
    expect(triangles).toBeGreaterThan(20_000);
    expect(triangles).toBeLessThanOrEqual(100_000);
    for (const [i, kind] of kinds.entries())
      expect(batches(layer)[i]!.count, kind).toBeLessThan(LIFE_CAPACITY[kind]);
  });

  it('empties the street for the night, but not in front of a parked rider', () => {
    const { layer, run } = setup(TOWN);
    run(60);
    const day = placed(layer);
    const near = (list: typeof day) =>
      list.filter(({ x, y }) => Math.hypot(x - TOWN.x, y - TOWN.y) < KEEP_M - 5).length;
    expect(near(day)).toBeGreaterThan(5);
    // The clock creeps, as in play: nobody near may vanish, those far away go home.
    for (let clockMin = MORNING; clockMin < 23 * 60; clockMin += 5)
      run(2, { scene: { clockMin, raining: false, seasonId: 'hoa-dao' } });
    run(40, { scene: { clockMin: 23 * 60, raining: false, seasonId: 'hoa-dao' } });
    expect(near(placed(layer))).toBe(near(day));
    expect(placed(layer).length).toBeLessThan(day.length);
    // A rest skips hours, which cuts the picture: now they may all be asleep.
    run(5, { scene: { clockMin: 1440 + 60, raining: false, seasonId: 'hoa-dao' } });
    expect(layer.people).toBe(0);
  });

  it('lets people grow in from afar while riding, never at full size nearby', () => {
    const { layer, run } = setup(TOWN);
    run(60);
    let known = placed(layer);
    expect(known.length).toBeGreaterThan(15);
    let newcomers = 0;
    for (let step = 1; step <= 60; step++) {
      const rider = riderAt('ha-giang', TOWN.distM + step);
      run(1, { rider });
      const now = placed(layer);
      for (const body of now) {
        const wasThere = known.some((old) => Math.hypot(old.x - body.x, old.y - body.y) < 0.5);
        if (wasThere) continue;
        newcomers++;
        expect(Math.hypot(body.x - rider.x, body.y - rider.y)).toBeGreaterThan(KEEP_M);
      }
      known = now;
    }
    expect(newcomers).toBeGreaterThan(0);
  });

  it('shows fewer people on a slow machine', () => {
    const fast = setup(TOWN);
    const slow = setup(TOWN);
    fast.run(60);
    slow.run(60, { detail: 0.25 });
    expect(slow.layer.people).toBeGreaterThan(0);
    expect(slow.layer.people).toBeLessThan(fast.layer.people);
  });

  it('freezes while paused and hides in cutscenes', () => {
    const { layer, run } = setup(TOWN);
    run(60);
    const arrays = () =>
      batches(layer).map((mesh) => [
        ...mesh.instanceMatrix.array.slice(0, mesh.count * 16),
        ...mesh.geometry.getAttribute('iLegs').array.slice(0, mesh.count * 4),
        ...mesh.geometry.getAttribute('iHead').array.slice(0, mesh.count * 3),
      ]);
    const before = arrays();
    run(20, { dtS: 0 });
    expect(arrays()).toEqual(before);
    run(5);
    expect(arrays()).not.toEqual(before);
    run(1, { hidden: true });
    expect(layer.group.visible).toBe(false);
    run(1);
    expect(layer.group.visible).toBe(true);
    expect(layer.people).toBeGreaterThan(0);
  });

  it('answers a hail with waves and one greeting, then goes back to work', () => {
    const context = new Proxy(
      { measureText: (text: string) => ({ width: text.length * 26 }) },
      {
        get: (target, key) => (key === 'measureText' ? target.measureText : () => undefined),
        set: () => true,
      },
    );
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
    });
    const { layer, run } = setup(riderAt('ha-giang', 143_098));
    run(60);
    expect(layer.waving).toBe(0);
    layer.greet(false);
    run(20);
    expect(layer.waving).toBeGreaterThan(1);
    expect(layer.greeting).toMatch(/^(adult|child)\.\d$/);
    run(120);
    expect(layer.waving).toBe(0);
    expect(layer.greeting).toBe('');
    layer.dispose();
  });

  it('walks a herd over the road for a waiting rider and does not start over', () => {
    const start = riderAt('ha-giang', 4_900);
    const { layer, run } = setup(start);
    run(5);
    const herdM = layer.forceHerd(start, 168_000)!;
    const rider = riderAt('ha-giang', herdM - 45);
    const phases: string[] = [];
    let blocked = false;
    for (let i = 0; i < 700; i++) {
      run(1, { rider });
      if (phases.at(-1) !== layer.herdPhase) phases.push(layer.herdPhase);
      blocked ||= layer.blockingHerds().length === 1;
    }
    expect(blocked).toBe(true);
    expect(phases.slice(phases.indexOf('crossing'))).toEqual(['crossing', 'done']);
    expect(layer.blockingHerds()).toHaveLength(0);
  });

  it('hurries the herd when the horn sounds, not when the rider waves', () => {
    const framesToCross = (greet?: boolean) => {
      const { layer, run } = setup(riderAt('ha-giang', 4_900));
      const herdM = layer.forceHerd(riderAt('ha-giang', 4_900), 168_000)!;
      const rider = riderAt('ha-giang', herdM - 45);
      for (let i = 0; i < 900; i++) {
        run(1, { rider });
        if (layer.herdPhase === 'done') return i;
        if (greet !== undefined && i % 20 === 0) layer.greet(greet);
      }
      throw new Error('The herd never crossed');
    };
    const calm = framesToCross();
    expect(framesToCross(true)).toBeLessThan(calm);
    expect(framesToCross(false)).toBe(calm);
  });

  it('places other people for another seed and keeps them for the same one', () => {
    const { layer, run } = setup(TOWN);
    run(60);
    const spots = () => placed(layer).map(({ x, y }) => `${x.toFixed(1)}:${y.toFixed(1)}`);
    const before = spots();
    layer.setSeed(1);
    run(0);
    expect(spots()).toEqual(before);
    layer.setSeed(42);
    run(60);
    const after = new Set(spots());
    expect(after.size).toBeGreaterThan(5);
    expect(before.filter((spot) => after.has(spot)).length).toBeLessThan(before.length / 4);
  });

  it('releases every mesh, geometry and material exactly once', () => {
    const { layer, run } = setup(TOWN);
    run(10);
    const released = batches(layer).flatMap((mesh) => {
      if (Array.isArray(mesh.material)) throw new Error('Expected one material');
      if (!mesh.customDepthMaterial) throw new Error('Expected a posed shadow');
      return [vi.spyOn(mesh, 'dispose'), vi.spyOn(mesh.geometry, 'dispose')];
    });
    const [first] = batches(layer);
    const materials = [first!.material, first!.customDepthMaterial].flat();
    const materialSpies = materials.map((material) => vi.spyOn(material!, 'dispose'));
    layer.dispose();
    for (const spy of [...released, ...materialSpies]) expect(spy).toHaveBeenCalledTimes(1);
    expect(layer.group.children).toHaveLength(0);
  });
});
