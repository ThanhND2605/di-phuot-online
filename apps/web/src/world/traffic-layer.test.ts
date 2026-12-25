import { sampleRouteAt, VEHICLE_KINDS } from '@phuot/shared';
import type { VehicleKind } from '@phuot/shared';
import { haGiangLifeRules, haGiangNetwork } from '@phuot/content';
import { InstancedMesh, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { LifeRider } from './LifeLayer';
import { flashLit, TrafficLayer, type TrafficFrame } from './TrafficLayer';
import { vehicleModels } from './traffic-models';

const NOON = 12 * 60;
const NIGHT = 22 * 60;
const MORNING = 7 * 60;
const DT_S = 0.05;
const { points } = haGiangNetwork.segments.find(({ id }) => id === 'ha-giang')!;

function riderAt(distM: number): LifeRider {
  const { x, y, headingRad } = sampleRouteAt(points, distM);
  return { segmentId: 'ha-giang', distM, dir: 1, x, y, headingRad };
}
/** A long straight stretch, so nobody flashes. */
const OPEN = riderAt(5_030);

function setup(rider = OPEN, seed = 1) {
  const layer = new TrafficLayer(haGiangNetwork, seed);
  const camera = new PerspectiveCamera(65, 16 / 9, 0.5, 2500);
  const run = (frames: number, patch: Partial<TrafficFrame> = {}, each?: () => void) => {
    const at = patch.rider ?? rider;
    const elevM = sampleRouteAt(points, at.distM).elevM;
    const sin = Math.sin(at.headingRad);
    const cos = Math.cos(at.headingRad);
    camera.position.set(at.x - 6 * sin, elevM + 4, -at.y + 6 * cos);
    camera.lookAt(at.x + 30 * sin, elevM, -at.y - 30 * cos);
    for (let i = 0; i < frames; i++) {
      layer.update({
        dtS: DT_S,
        rider: at,
        scene: { clockMin: NOON, raining: false, seasonId: 'hoa-dao' },
        holds: [],
        roads: { junctionHeightAt: () => undefined },
        camera,
        ...patch,
      });
      each?.();
    }
  };
  return { layer, run };
}
const meshes = (layer: TrafficLayer) =>
  layer.group.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
/** One mesh per kind, then the lamps. */
const bodies = (layer: TrafficLayer) => meshes(layer).slice(0, VEHICLE_KINDS.length);
const lamps = (layer: TrafficLayer) => meshes(layer)[VEHICLE_KINDS.length]!;
function drawn(layer: TrafficLayer) {
  const matrix = new Matrix4();
  return bodies(layer).flatMap((mesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix);
      const position = new Vector3();
      const scale = new Vector3();
      const turn = new Quaternion();
      matrix.decompose(position, turn, scale);
      return { x: position.x, y: -position.z, elevM: position.y, turn, scale: scale.x };
    }),
  );
}
const triangles = (mesh: InstancedMesh) =>
  (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
/** How many bodies of a batch the shadow pass draws. */
function shadows(mesh: InstancedMesh) {
  Reflect.apply(mesh.onBeforeShadow, mesh, []);
  const { count } = mesh;
  Reflect.apply(mesh.onAfterShadow, mesh, []);
  return count;
}

describe('vehicle models', () => {
  it.each(VEHICLE_KINDS)('%s fills its collision box without leaving it', (kind) => {
    const { halfWidthM, halfLengthM } = haGiangLifeRules.vehicles.find((v) => v.kind === kind)!;
    const geometry = vehicleModels[kind].build();
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const widthM = Math.max(-min.x, max.x);
    const lengthM = Math.max(-min.z, max.z);
    expect(widthM).toBeLessThanOrEqual(halfWidthM);
    expect(widthM).toBeGreaterThan(0.95 * halfWidthM);
    expect(lengthM).toBeLessThanOrEqual(halfLengthM);
    expect(lengthM).toBeGreaterThan(0.95 * halfLengthM);
    // The tyres are polygons, so they may miss the ground by a hair.
    expect(Math.abs(min.y)).toBeLessThan(0.02);
    expect(max.y).toBeLessThanOrEqual(vehicleModels[kind].heightM + 0.15);
    geometry.dispose();
  });
});

describe('flashLit', () => {
  it('blinks twice, pauses and starts again', () => {
    const lit = Array.from({ length: 110 }, (_, i) => flashLit(i / 100 + 0.001, 0));
    const starts = lit.filter((on, i) => on && !lit[i - 1]).length;
    expect(starts).toBe(2);
    expect(lit.slice(60)).not.toContain(true);
    expect(flashLit(1.15, 0)).toBe(true);
  });
});

describe('TrafficLayer', () => {
  it('brings a forced lorry past the rider in its own lane, wheels on the road', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    let passed = false;
    let checked = 0;
    run(500, {}, () => {
      const truck = layer.vehicles.find((vehicle) => vehicle.id === 1);
      if (!truck || Math.hypot(truck.pose.x - OPEN.x, truck.pose.y - OPEN.y) > 60) return;
      const sin = Math.sin(OPEN.headingRad);
      const cos = Math.cos(OPEN.headingRad);
      const ahead = (truck.pose.x - OPEN.x) * sin + (truck.pose.y - OPEN.y) * cos;
      passed ||= ahead < -10;
      if (Math.abs(ahead) > 5) return;
      checked++;
      // The rider's left, which is right of the lorry's own travel.
      const side = (truck.pose.x - OPEN.x) * cos - (truck.pose.y - OPEN.y) * sin;
      expect(side).toBeLessThan(-1);
      expect(side).toBeGreaterThan(-2.4);
      const body = drawn(layer).find(
        ({ x, y }) => Math.hypot(x - truck.pose.x, y - truck.pose.y) < 0.01,
      );
      const roadM = sampleRouteAt(points, OPEN.distM + ahead).elevM + 0.15;
      expect(Math.abs(body!.elevM - roadM)).toBeLessThan(0.1);
    });
    expect(checked).toBeGreaterThan(5);
    expect(passed).toBe(true);
    expect(layer.nearestM).toBeLessThan(0);
  });

  it('keeps both axles on a slope', () => {
    const steepM = 101_240;
    const { layer, run } = setup(riderAt(steepM - 60));
    layer.force('coach', riderAt(steepM - 60));
    const forward = new Vector3();
    let steepest = 0;
    run(120, {}, () => {
      const coach = layer.vehicles.find((vehicle) => vehicle.id === 1)!;
      const body = drawn(layer).find(({ x }) => Math.abs(x - coach.pose.x) < 0.01);
      if (!body || body.scale < 1) return;
      forward.set(0, 0, -1).applyQuaternion(body.turn);
      steepest = Math.max(steepest, Math.abs(forward.y));
      // Half grade at most, whatever the survey says.
      expect(Math.abs(forward.y)).toBeLessThan(Math.sin(Math.atan(0.5)));
    });
    expect(steepest).toBeGreaterThan(0.05);
  });

  it('climbs onto a junction that is drawn above the survey without a jump', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    run(60);
    const before = drawn(layer)[0]!.elevM;
    const roads = { junctionHeightAt: () => before + 1 };
    let last = before;
    run(80, { roads }, () => {
      const { elevM } = drawn(layer)[0]!;
      expect(Math.abs(elevM - last)).toBeLessThan(0.35);
      last = elevM;
    });
    expect(last).toBeCloseTo(before + 1, 1);
  });

  it('tips a lorry with a junction that slopes sideways, but not a motorbike', () => {
    const sin = Math.sin(OPEN.headingRad);
    const cos = Math.cos(OPEN.headingRad);
    const { elevM } = sampleRouteAt(points, OPEN.distM + 60);
    // Rises to the rider's right, which is the left of oncoming traffic.
    const roads = {
      junctionHeightAt: (x: number, y: number) =>
        elevM + 0.4 * ((x - OPEN.x) * cos - (y - OPEN.y) * sin),
    };
    const rightSide = (kind: VehicleKind) => {
      const { layer, run } = setup();
      layer.force(kind, OPEN);
      run(80, { roads });
      return new Vector3(1, 0, 0).applyQuaternion(drawn(layer)[0]!.turn).y;
    };
    expect(rightSide('truck')).toBeCloseTo(-Math.sin(Math.atan(0.4)), 1);
    expect(Math.abs(rightSide('motorbike'))).toBeLessThan(0.1);
  });

  it('rolls the wheels by the distance driven', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    run(40);
    const mesh = bodies(layer)[VEHICLE_KINDS.indexOf('truck')]!;
    const angle = () => mesh.geometry.getAttribute('iLegs').getX(0);
    const from = angle();
    const start = { ...layer.vehicles[0]!.pose };
    run(4);
    const { pose } = layer.vehicles[0]!;
    const movedM = Math.hypot(pose.x - start.x, pose.y - start.y);
    const full = 2 * Math.PI;
    const turned = (((from - angle()) % full) + full) % full;
    expect(movedM).toBeGreaterThan(0.5);
    expect(turned * vehicleModels.truck.wheelRadiusM).toBeCloseTo(movedM % (full * 0.48), 1);
  });

  it('leans the motorbike into a bend, and never a lorry', () => {
    const bend = riderAt(20_000);
    const maxLean = (kind: VehicleKind) => {
      const { layer, run } = setup(bend);
      layer.force(kind, bend);
      const right = new Vector3();
      let lean = 0;
      run(200, {}, () => {
        const body = drawn(layer)[0];
        if (body) lean = Math.max(lean, Math.abs(right.set(1, 0, 0).applyQuaternion(body.turn).y));
      });
      return lean;
    };
    expect(maxLean('motorbike')).toBeGreaterThan(0.08);
    expect(maxLean('motorbike')).toBeLessThan(0.4);
    expect(maxLean('truck')).toBeLessThan(0.001);
  });

  it('stays inside the drawing budget with a full road', () => {
    const { layer, run } = setup();
    const convoy: VehicleKind[] = [
      'motorbike',
      'truck',
      'motorbike',
      'coach',
      'motorbike',
      'truck',
    ];
    // As close together as the rules ever let them follow one another at the start.
    for (const [i, kind] of convoy.entries()) layer.force(kind, riderAt(OPEN.distM - 70 + i * 40));
    run(30, { scene: { clockMin: NIGHT, raining: false, seasonId: 'hoa-dao' } });
    expect(layer.count).toBe(6);
    let calls = 0;
    let total = 0;
    for (const mesh of meshes(layer)) {
      const cast = mesh.castShadow ? shadows(mesh) : 0;
      if (mesh.count) calls++;
      if (cast) calls++;
      total += triangles(mesh) * (mesh.count + cast);
    }
    expect(drawn(layer)).toHaveLength(6);
    expect(calls).toBeGreaterThan(3);
    expect(calls).toBeLessThanOrEqual(10);
    expect(total).toBeGreaterThan(5_000);
    expect(total).toBeLessThanOrEqual(15_000);
  });

  it('casts shadows for near vehicles only', () => {
    const { layer, run } = setup();
    layer.force('truck', riderAt(OPEN.distM - 60));
    layer.force('truck', riderAt(OPEN.distM + 60));
    run(2);
    const mesh = bodies(layer)[VEHICLE_KINDS.indexOf('truck')]!;
    expect(mesh.count).toBe(2);
    expect(shadows(mesh)).toBe(1);
    expect(mesh.count).toBe(2);
  });

  it('fills the road by itself, growing every vehicle in from afar', () => {
    const { layer, run } = setup();
    const known = new Map<number, number>();
    run(2400, { scene: { clockMin: MORNING, raining: false, seasonId: 'hoa-dao' } }, () => {
      const bodiesNow = drawn(layer);
      for (const { id, pose } of layer.vehicles) {
        const body = bodiesNow.find(({ x, y }) => Math.hypot(x - pose.x, y - pose.y) < 0.01);
        const scale = body?.scale ?? known.get(id) ?? 0;
        const before = known.get(id);
        if (before === undefined) {
          expect(scale).toBeLessThan(0.1);
          expect(Math.hypot(pose.x - OPEN.x, pose.y - OPEN.y)).toBeGreaterThan(100);
        } else if (body) expect(scale - before).toBeLessThan(0.1);
        known.set(id, scale);
      }
    });
    expect(known.size).toBeGreaterThan(3);
  });

  it('shrinks a vehicle away once the rules remove it', () => {
    const { layer, run } = setup();
    layer.force('coach', OPEN);
    run(30);
    // Riding on in steps short enough not to count as a jump.
    const scales: number[] = [];
    for (let step = 1; step <= 12; step++)
      run(10, { rider: riderAt(OPEN.distM + step * 40) }, () => {
        if (layer.vehicles.some(({ id }) => id === 1)) return;
        const actors = Reflect.get(layer, 'actors') as { id: number; grown: number }[];
        const coach = actors.find(({ id }) => id === 1);
        if (coach) scales.push(coach.grown);
      });
    expect(scales.length).toBeGreaterThan(10);
    expect(scales).toEqual([...scales].sort((a, b) => b - a));
    expect(scales.at(-1)).toBeLessThan(0.1);
  });

  it('freezes while paused but stays in the picture', () => {
    const { layer, run } = setup();
    layer.force('motorbike', OPEN);
    run(60);
    const state = () =>
      bodies(layer).map((mesh) => [
        ...mesh.instanceMatrix.array.slice(0, mesh.count * 16),
        ...mesh.geometry.getAttribute('iLegs').array.slice(0, mesh.count * 4),
      ]);
    const before = state();
    expect(before.flat().length).toBeGreaterThan(0);
    run(40, { dtS: 0 });
    expect(state()).toEqual(before);
    run(2);
    expect(state()).not.toEqual(before);
  });

  it('hides and stands still during a cutscene', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    run(40);
    const { x, y } = layer.vehicles[0]!.pose;
    run(100, { hidden: true });
    expect(layer.group.visible).toBe(false);
    run(1, { dtS: 0 });
    expect(layer.group.visible).toBe(true);
    expect(layer.vehicles[0]!.pose).toMatchObject({ x, y });
  });

  it('starts over after fast travel, not after ordinary riding', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    run(5);
    run(5, { rider: riderAt(OPEN.distM + 60) });
    expect(layer.count).toBe(1);
    run(1, { rider: riderAt(OPEN.distM + 2_000), dtS: 0 });
    expect(layer.count).toBe(0);
    expect(drawn(layer)).toHaveLength(0);
    expect(layer.nearestM).toBeUndefined();
  });

  it('starts over for another trip seed and keeps the road for the same one', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    run(5);
    layer.setSeed(1);
    run(1);
    expect(layer.count).toBe(1);
    layer.setSeed(42);
    run(1);
    expect(layer.count).toBe(0);
  });

  it('stops a lorry in front of a herd and lets it go on afterwards', () => {
    const { layer, run } = setup();
    layer.force('truck', OPEN);
    const herd = { segmentId: 'ha-giang', distM: OPEN.distM + 45 };
    run(300, { holds: [herd] });
    const truck = layer.vehicles.find(({ id }) => id === 1)!;
    const at = sampleRouteAt(points, herd.distM);
    const gapM = Math.hypot(truck.pose.x - at.x, truck.pose.y - at.y);
    expect(truck.speedMps).toBeLessThan(0.1);
    expect(gapM).toBeGreaterThan(truck.profile.halfLengthM + 5);
    expect(gapM).toBeLessThan(20);
    run(60);
    expect(layer.vehicles.find(({ id }) => id === 1)!.speedMps).toBeGreaterThan(2);
  });

  it('flashes its headlights by day at a blind bend', () => {
    const bend = riderAt(100_550);
    const { layer, run } = setup(bend);
    layer.force('truck', bend);
    const lit = new Set<boolean>();
    let flashes = 0;
    run(120, {}, () => {
      if (!layer.flashing) {
        expect(lamps(layer).count).toBe(0);
        return;
      }
      flashes++;
      if (drawn(layer).length) lit.add(lamps(layer).count > 0);
    });
    expect(flashes).toBeGreaterThan(20);
    expect([...lit].sort()).toEqual([false, true]);
  });

  it('shows lamps at night only', () => {
    const { layer, run } = setup();
    layer.force('coach', OPEN);
    run(40);
    expect(lamps(layer).count).toBe(0);
    run(1, { scene: { clockMin: NIGHT, raining: false, seasonId: 'hoa-dao' } });
    expect(lamps(layer).count).toBe(2);
    expect(lamps(layer).visible).toBe(true);
    const white = lamps(layer).instanceColor!.array.slice(0, 3);
    // Once it has passed, its tail lights show red.
    let tails = 0;
    run(560, { scene: { clockMin: NIGHT, raining: false, seasonId: 'hoa-dao' } }, () => {
      if (layer.nearestM === undefined || layer.nearestM > -20 || !lamps(layer).count) return;
      const red = lamps(layer).instanceColor!.array.slice(0, 3);
      if (red[0]! > red[1]! * 2) tails++;
    });
    expect(tails).toBeGreaterThan(20);
    expect(white[1]).toBeGreaterThan(white[0]! * 0.5);
  });

  it('allocates no geometry or material while driving', () => {
    const { layer, run } = setup();
    layer.force('motorbike', OPEN);
    run(1);
    const parts = () =>
      meshes(layer).map((mesh) => [mesh.geometry.uuid, [mesh.material].flat()[0]!.uuid]);
    const before = parts();
    run(200);
    expect(parts()).toEqual(before);
  });

  it('releases every mesh, geometry and material exactly once', () => {
    const { layer, run } = setup();
    run(5);
    const materials = new Set(
      meshes(layer).flatMap((mesh) => [mesh.material, mesh.customDepthMaterial ?? []].flat()),
    );
    const spies = [
      ...meshes(layer).flatMap((mesh) => [
        vi.spyOn(mesh, 'dispose'),
        vi.spyOn(mesh.geometry, 'dispose'),
      ]),
      ...[...materials].map((material) => vi.spyOn(material, 'dispose')),
    ];
    // Bodies, their depth material and the lamps.
    expect(materials.size).toBe(3);
    layer.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(layer.group.children).toHaveLength(0);
  });
});
