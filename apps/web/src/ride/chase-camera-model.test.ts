import { defaultMotorbike, haGiangNetwork } from '@phuot/content';
import {
  DEFAULT_CHARACTER_LOOK,
  directedSampleAt,
  type NetRideState,
  type RoutePointLike,
} from '@phuot/shared';
import { Group, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ChaseCamera } from './ChaseCamera';
import { LOOK_PITCH_MAX_RAD, LOOK_PITCH_MIN_RAD, type LookState } from './look-around';
import { RiderModel } from './RiderModel';

// Product acceptance band at 1280x720; independent of chase-framing's two-point envelope.
const MIN_Y = -0.8;
const MAX_Y = 0.45;
const EPSILON = 1e-9;
const DT_S = 1 / 60;
const MAX_SPEED_MPS = defaultMotorbike.maxSpeedMps;
const FORWARD = { yawRad: 0, pitchRad: 0 };
const UP = new Vector3(0, 1, 0);
type Look = Pick<LookState, 'yawRad' | 'pitchRad'>;
const modes = [0, 20, 60].flatMap((speedKmh) =>
  ([1, -1] as const).map((dir) => ({ speedKmh, dir })),
);

function newCamera() {
  return new PerspectiveCamera(65, 1280 / 720, 0.5, 2500);
}

function rideState(speedKmh: number, dir: 1 | -1, distM = 100): NetRideState {
  return {
    segmentId: 'model-acceptance',
    dir,
    distM,
    odometerM: distM,
    speedMps: speedKmh / 3.6,
    lateralM: 0,
    leanRad: 0,
  };
}

function newModel(passenger: boolean) {
  const model = new RiderModel();
  if (passenger) model.setTravelPose('passenger', DEFAULT_CHARACTER_LOOK, DEFAULT_CHARACTER_LOOK);
  let helmets = 0;
  model.group.traverseVisible((node) => {
    if (node.name === 'helmet') helmets++;
  });
  expect(helmets, 'Passenger case must include two actual people').toBe(passenger ? 2 : 1);
  return model;
}

function straightPoints(grade: number, dir: 1 | -1): RoutePointLike[] {
  return [0, 100, 200].map((distM) => ({
    distM,
    x: 0,
    y: distM,
    elevM: (distM - 100) * grade * dir,
  }));
}

function scene(grade: number, speedKmh: number, dir: 1 | -1, passenger = false) {
  const model = newModel(passenger);
  const camera = newCamera();
  const chase = new ChaseCamera(MAX_SPEED_MPS);
  const terrain = new Group();
  const state = rideState(speedKmh, dir);
  let points = straightPoints(grade, dir);
  let point = directedSampleAt(points, state.distM, dir);
  let timeS = 0;
  const update = (look: Look = FORWARD) => {
    model.update(state, point, point.grade);
    timeS += DT_S;
    model.animateTravel(state.speedMps, timeS);
    chase.update(
      camera,
      DT_S,
      state,
      points,
      point,
      model.group.position,
      terrain,
      look,
      0,
      0,
      passenger,
    );
    model.group.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
  };
  return {
    model,
    camera,
    state,
    update,
    setGrade(next: number) {
      points = straightPoints(next, dir);
      point = directedSampleAt(points, state.distM, dir);
    },
    settle(look: Look = FORWARD) {
      // Five seconds at 7/s leaves < 7e-16 of the previous boom/aim displacement.
      for (let frame = 0; frame < 300; frame++) update(look);
    },
  };
}

// Freeze only the mounted pose in group-local coordinates, retaining EVERY visible
// mesh vertex (including duplicates). Stationary network sampling can reuse these
// vertices: update changes the root pitch/yaw, while lean and steering stay zero.
function posedVertices(model: RiderModel) {
  model.group.updateMatrixWorld(true);
  const inverse = model.group.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  const vertex = new Vector3();
  const result: number[] = [];
  model.group.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const positions = node.geometry.getAttribute('position');
    matrix.multiplyMatrices(inverse, node.matrixWorld);
    for (let i = 0; i < positions.count; i++) {
      // SkinnedMesh overrides this to apply the actual seated bones. Reading the
      // position attribute directly would measure the person's standing bind pose.
      node.getVertexPosition(i, vertex).applyMatrix4(matrix);
      result.push(vertex.x, vertex.y, vertex.z);
    }
  });
  expect(result.length / 3, 'Must measure real, nonempty rider/bike geometry').toBeGreaterThan(0);
  return new Float64Array(result);
}

function measure(model: RiderModel, camera: PerspectiveCamera, vertices = posedVertices(model)) {
  model.group.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const view = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, model.group.matrixWorld);
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, view);
  const vertex = new Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  let maxAbsX = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    vertex.fromArray(vertices, i).applyMatrix4(projection);
    minY = Math.min(minY, vertex.y);
    maxY = Math.max(maxY, vertex.y);
    maxAbsX = Math.max(maxAbsX, Math.abs(vertex.x));
    minZ = Math.min(minZ, vertex.z);
    maxZ = Math.max(maxZ, vertex.z);
    count++;
  }
  expect(count).toBeGreaterThan(0);
  for (const bound of [minY, maxY, maxAbsX, minZ, maxZ]) expect(Number.isFinite(bound)).toBe(true);
  return { minY, maxY, maxAbsX, minZ, maxZ, count };
}

function assertBand(bounds: ReturnType<typeof measure>) {
  const detail = JSON.stringify(bounds);
  expect.soft(bounds.minY, detail).toBeGreaterThanOrEqual(MIN_Y - EPSILON);
  expect.soft(bounds.maxY, detail).toBeLessThanOrEqual(MAX_Y + EPSILON);
  expect.soft(bounds.maxAbsX, detail).toBeLessThanOrEqual(1 + EPSILON);
  expect.soft(bounds.minZ, detail).toBeGreaterThanOrEqual(-1);
  expect.soft(bounds.maxZ, detail).toBeLessThanOrEqual(1);
}

describe('real RiderModel acceptance: uphill solo', () => {
  for (const grade of [0.2, 0.4, 0.6, 0.8, 1]) {
    it.each(modes)(`${grade * 100}% at $speedKmh km/h, dir $dir`, ({ speedKmh, dir }) => {
      const s = scene(grade, speedKmh, dir);
      try {
        s.settle();
        const bounds = measure(s.model, s.camera);
        assertBand(bounds);
      } finally {
        s.model.dispose();
      }
    });
  }
});

describe('real RiderModel acceptance: downhill solo', () => {
  for (const grade of [-0.2, -0.4, -0.6, -1]) {
    it.each(modes)(`${grade * 100}% at $speedKmh km/h, dir $dir`, ({ speedKmh, dir }) => {
      const s = scene(grade, speedKmh, dir);
      try {
        s.settle();
        const bounds = measure(s.model, s.camera);
        assertBand(bounds);
      } finally {
        s.model.dispose();
      }
    });
  }
});

describe('real RiderModel acceptance: two people, passenger camera', () => {
  for (const grade of [0, 0.4, 0.8]) {
    it.each(modes)(`${grade * 100}% at $speedKmh km/h, dir $dir`, ({ speedKmh, dir }) => {
      const s = scene(grade, speedKmh, dir, true);
      try {
        s.settle();
        const bounds = measure(s.model, s.camera);
        assertBand(bounds);
      } finally {
        s.model.dispose();
      }
    });
  }
});

// Independent pre-framing lookAt formula. Does not call ChaseCamera or framedPitchRad.
function legacyCamera(
  grade: number,
  state: NetRideState,
  rider: Vector3,
  passenger: boolean,
  look: Look = FORWARD,
) {
  const heading = state.dir === 1 ? 0 : Math.PI;
  const distance = 6.5 + (passenger ? 0.8 : 0) + 1.5 * Math.min(state.speedMps / MAX_SPEED_MPS, 1);
  const offset = new Vector3(
    -Math.sin(heading) * distance,
    3.2 + (passenger ? 0.65 : 0) + Math.max(0, -grade * distance),
    Math.cos(heading) * distance,
  );
  const aim = new Vector3(Math.sin(heading) * 9, grade * 9 + 1.15, -Math.cos(heading) * 9);
  if (look.yawRad !== 0 || look.pitchRad !== 0) {
    const radius = offset.length();
    const elevation = Math.max(0.05, Math.atan2(offset.y, distance) + look.pitchRad);
    offset.set(
      -Math.sin(heading) * radius * Math.cos(elevation),
      radius * Math.sin(elevation),
      Math.cos(heading) * radius * Math.cos(elevation),
    );
    const height = aim.y;
    aim.multiplyScalar(1 - (0.6 * Math.max(0, look.pitchRad)) / LOOK_PITCH_MAX_RAD);
    aim.y = height + Math.max(0, -look.pitchRad) * 12;
    offset.applyAxisAngle(UP, -look.yawRad);
    aim.applyAxisAngle(UP, -look.yawRad);
  }
  const camera = newCamera();
  camera.position.copy(rider).add(offset);
  camera.lookAt(rider.clone().add(aim));
  return camera;
}

function assertSameView(actual: PerspectiveCamera, expected: PerspectiveCamera) {
  expect(actual.position.distanceTo(expected.position)).toBeLessThanOrEqual(EPSILON);
  // q and -q encode the same rotation; component distance avoids acos rounding near 1.
  const a = actual.quaternion.toArray();
  const b = expected.quaternion.toArray();
  const same = Math.hypot(...a.map((value, i) => value - b[i]!));
  const opposite = Math.hypot(...a.map((value, i) => value + b[i]!));
  expect(Math.min(same, opposite)).toBeLessThanOrEqual(1e-12);
}

describe('real RiderModel acceptance: unchanged flat-road quaternion', () => {
  for (const passenger of [false, true]) {
    it.each([1, -1] as const)(
      `passenger=${passenger}, dir %s, every integer km/h through max`,
      (dir) => {
        const s = scene(0, 0, dir, passenger);
        try {
          const speeds = [
            ...Array.from({ length: Math.floor(MAX_SPEED_MPS * 3.6) + 1 }, (_, i) => i),
            MAX_SPEED_MPS * 3.6,
            MAX_SPEED_MPS * 3.6 * 2,
          ];
          for (const speedKmh of speeds) {
            s.state.speedMps = speedKmh / 3.6;
            s.settle();
            const expected = legacyCamera(0, s.state, s.model.group.position, passenger);
            assertSameView(s.camera, expected);
            if (!passenger && dir === 1 && [0, 20, 60].includes(speedKmh)) {
              const bounds = measure(s.model, s.camera);
              assertBand(bounds);
            }
          }
        } finally {
          s.model.dispose();
        }
      },
    );
  }
});

describe('real RiderModel acceptance: settled pitch continuity', () => {
  // An unclamped straight-road aim changes by at most atan(0.09/15.5) = 0.333 deg
  // per 1% grade. A 0.5 deg ceiling leaves margin for a smooth framing correction
  // while detecting a visible step (~5 pixels vertically at this viewport/FOV).
  const maxStepRad = (0.5 * Math.PI) / 180;
  for (const passenger of [false, true]) {
    it.each(modes)(`passenger=${passenger}, $speedKmh km/h, dir $dir`, ({ speedKmh, dir }) => {
      const s = scene(0, speedKmh, dir, passenger);
      try {
        let previous: number | undefined;
        let maxStep = 0;
        let worstGrade = 0;
        for (let percent = 0; percent <= 100; percent++) {
          s.setGrade(percent / 100);
          s.settle();
          const direction = s.camera.getWorldDirection(new Vector3());
          const pitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
          expect(Number.isFinite(pitch)).toBe(true);
          if (previous !== undefined && Math.abs(pitch - previous) > maxStep) {
            maxStep = Math.abs(pitch - previous);
            worstGrade = percent;
          }
          previous = pitch;
        }
        expect(maxStep, `Largest pitch step entering ${worstGrade}%`).toBeLessThanOrEqual(
          maxStepRad,
        );
        measure(s.model, s.camera);
      } finally {
        s.model.dispose();
      }
    });
  }
});

describe('real RiderModel acceptance: full manual look disables framing', () => {
  const looks = [
    { name: 'up', yawRad: 0, pitchRad: LOOK_PITCH_MIN_RAD },
    { name: 'down', yawRad: 0, pitchRad: LOOK_PITCH_MAX_RAD },
    { name: 'left quarter turn', yawRad: -Math.PI / 2, pitchRad: 0 },
    { name: 'right quarter turn', yawRad: Math.PI / 2, pitchRad: 0 },
    { name: 'left full turn', yawRad: -Math.PI, pitchRad: 0 },
    { name: 'right full turn', yawRad: Math.PI, pitchRad: 0 },
    { name: 'diagonal', yawRad: Math.PI, pitchRad: LOOK_PITCH_MAX_RAD },
  ];
  for (const passenger of [false, true]) {
    it.each(modes)(`passenger=${passenger}, $speedKmh km/h, dir $dir`, ({ speedKmh, dir }) => {
      const s = scene(0.8, speedKmh, dir, passenger);
      try {
        s.settle();
        measure(s.model, s.camera);
        const auto = legacyCamera(0.8, s.state, s.model.group.position, passenger);
        expect(s.camera.quaternion.angleTo(auto.quaternion)).toBeGreaterThan(0.01);
        for (const look of looks) {
          s.update(look);
          const expected = legacyCamera(0.8, s.state, s.model.group.position, passenger, look);
          assertSameView(s.camera, expected);
          // Projection must still measure real geometry; manual framing is unrestricted.
          measure(s.model, s.camera);
        }
      } finally {
        s.model.dispose();
      }
    });
  }
});

it('keeps the whole parked bike in the band on haGiangNetwork every 10 m in both directions', () => {
  const model = newModel(false);
  const terrain = new Group();
  const totals = { samples: 0, below: 0, minY: Infinity };
  try {
    const vertices = posedVertices(model);
    for (const segment of haGiangNetwork.segments) {
      const counts = { samples: 0, below: 0, minY: Infinity };
      for (const dir of [1, -1] as const) {
        for (let distM = 0; distM <= segment.lengthM; distM += 10) {
          const state = { ...rideState(0, dir, distM), segmentId: segment.id };
          const point = directedSampleAt(segment.points, distM, dir);
          model.update(state, point, point.grade);
          model.group.updateMatrixWorld(true);
          // A fresh chase initializes directly to its steady target, avoiding travel
          // history between independent parked samples. Use actual curved route points.
          const camera = newCamera();
          new ChaseCamera(MAX_SPEED_MPS).update(
            camera,
            DT_S,
            state,
            segment.points,
            point,
            model.group.position,
            terrain,
          );
          const bounds = measure(model, camera, vertices);
          if (distM === 0) {
            const fresh = measure(model, camera);
            expect(Math.abs(bounds.minY - fresh.minY)).toBeLessThanOrEqual(EPSILON);
            expect(Math.abs(bounds.maxY - fresh.maxY)).toBeLessThanOrEqual(EPSILON);
          }
          counts.samples++;
          if (bounds.minY < MIN_Y - EPSILON) counts.below++;
          counts.minY = Math.min(counts.minY, bounds.minY);
        }
      }
      totals.samples += counts.samples;
      totals.below += counts.below;
      totals.minY = Math.min(totals.minY, counts.minY);
    }
    expect(totals.samples).toBeGreaterThan(60_000);
    expect(totals.below, JSON.stringify(totals)).toBe(0);
  } finally {
    model.dispose();
  }
}, 180_000);
