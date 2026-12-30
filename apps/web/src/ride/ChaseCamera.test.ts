import { defaultMotorbike } from '@phuot/content';
import {
  directedSampleAt,
  SPEED_SCALE,
  type NetRideState,
  type RoutePointLike,
} from '@phuot/shared';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ChaseCamera } from './ChaseCamera';
import { CHASE_FRAME } from './chase-framing';
import { LOOK_PITCH_MAX_RAD, LOOK_PITCH_MIN_RAD } from './look-around';
import { RiderModel } from './RiderModel';

const MAX_SPEED_MPS = defaultMotorbike.maxSpeedMps;
const LIFT_M = 0.15;
const HELMET_HEIGHT_M = 2.88;
const DT_S = 1 / 60;
const UP = new Vector3(0, 1, 0);
const modes = [0, MAX_SPEED_MPS].flatMap((speedMps) =>
  ([1, -1] as const).map((dir) => ({ speedMps, dir })),
);

function newCamera() {
  return new PerspectiveCamera(65, 16 / 9, 0.5, 2500);
}

function rideState(speedMps: number, dir: 1 | -1, distM = 100): NetRideState {
  return {
    segmentId: 'synthetic-straight',
    dir,
    distM,
    odometerM: distM,
    speedMps,
    lateralM: 0,
    leanRad: 0,
  };
}

function roadPoint(distM: number, elevM: number): RoutePointLike {
  return { distM, x: 0, y: distM, elevM };
}

function riderPosition(point: RoutePointLike) {
  return new Vector3(point.x, point.elevM + LIFT_M, -point.y);
}

function steadyScene(grade: number, speedMps: number, dir: 1 | -1) {
  // Grade is relative to travel. Reverse the elevation profile for dir -1 so it
  // remains an ascent/descent rather than silently swapping the two cases.
  const points = [0, 100, 200].map((d) => roadPoint(d, (d - 100) * grade * dir));
  const state = rideState(speedMps, dir);
  const point = directedSampleAt(points, state.distM, dir);
  const rider = riderPosition(point);
  const terrain = new Group();
  const camera = newCamera();
  const chase = new ChaseCamera(MAX_SPEED_MPS);
  const update = (pitchRad = 0) => {
    chase.update(camera, DT_S, state, points, point, rider, terrain, { yawRad: 0, pitchRad });
    camera.updateMatrixWorld(true);
  };
  return { camera, point, rider, update };
}

// Independent reference for the existing steady-road boom and lookAt formula.
// Deliberately does not call framedPitchRad or sample the camera's internal state.
function legacyView(
  grade: number,
  speedMps: number,
  headingRad: number,
  rider: Vector3,
  pitchRad = 0,
) {
  const distanceM = 6.5 + Math.min(speedMps / MAX_SPEED_MPS, 1) * 1.5;
  const offset = new Vector3(
    -Math.sin(headingRad) * distanceM,
    3.2 + Math.max(0, -grade * distanceM),
    Math.cos(headingRad) * distanceM,
  );
  const aim = new Vector3(Math.sin(headingRad) * 9, grade * 9 + 1.15, -Math.cos(headingRad) * 9);
  if (pitchRad !== 0) {
    const elevation = Math.max(0.05, Math.atan2(offset.y, distanceM) + pitchRad);
    const radius = offset.length();
    offset.set(
      -Math.sin(headingRad) * radius * Math.cos(elevation),
      radius * Math.sin(elevation),
      Math.cos(headingRad) * radius * Math.cos(elevation),
    );
    const lookHeightM = aim.y;
    aim.multiplyScalar(1 - (0.6 * Math.max(0, pitchRad)) / LOOK_PITCH_MAX_RAD);
    aim.y = lookHeightM + Math.max(0, -pitchRad) * 12;
  }
  const position = rider.clone().add(offset);
  const target = rider.clone().add(aim);
  return { position, direction: target.sub(position).normalize() };
}

function wheelAndHelmet(point: RoutePointLike) {
  // The contract uses the road-level contact point under the rider, and a vertical
  // 2.88 m envelope at the same station; it is not the lifted model-group origin.
  const wheel = new Vector3(point.x, point.elevM, -point.y);
  return { wheel, helmet: wheel.clone().addScaledVector(UP, HELMET_HEIGHT_M) };
}

function framingLimits(camera: PerspectiveCamera, wheel: Vector3) {
  const aboveWheelM = camera.position.y - wheel.y;
  const flatDistanceM = Math.hypot(camera.position.x - wheel.x, camera.position.z - wheel.z);
  const halfFovTan = Math.tan((camera.fov * Math.PI) / 360);
  return {
    lower:
      Math.atan2(HELMET_HEIGHT_M - aboveWheelM, flatDistanceM) -
      Math.atan(CHASE_FRAME.helmetMaxNdc * halfFovTan),
    upper:
      Math.atan2(-aboveWheelM, flatDistanceM) - Math.atan(CHASE_FRAME.wheelMinNdc * halfFovTan),
  };
}

describe('ChaseCamera acceptance: geometry and unchanged flat-road view', () => {
  it('verifies the model lift and the approximate helmet height on a flat road', () => {
    const model = new RiderModel();
    try {
      const state = rideState(0, 1);
      const point = { ...roadPoint(state.distM, 0), headingRad: 0 };
      model.update(state, point, 0);
      model.group.updateMatrixWorld(true);
      expect(model.group.position.y).toBe(LIFT_M);
      const helmet = model.group.getObjectByName('helmet');
      if (helmet === undefined) throw new Error('RiderModel has no helmet group');
      let highestY = -Infinity;
      const vertex = new Vector3();
      helmet.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const positions = node.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          vertex.fromBufferAttribute(positions, i);
          node.localToWorld(vertex);
          highestY = Math.max(highestY, vertex.y);
        }
      });
      expect(Number.isFinite(highestY)).toBe(true);
      expect(Math.abs(highestY - HELMET_HEIGHT_M)).toBeLessThan(0.01);
    } finally {
      model.dispose();
    }
  });

  it.each(modes)(
    'preserves flat-road position and direction at $speedMps m/s, dir $dir',
    ({ speedMps, dir }) => {
      const { camera, point, rider, update } = steadyScene(0, speedMps, dir);
      const expected = legacyView(0, speedMps, point.headingRad, rider);
      // Check initialization and subsequent updates, including the smoothed path.
      for (let frame = 0; frame < 3; frame++) {
        update();
        expect(camera.position.distanceTo(expected.position)).toBeLessThanOrEqual(1e-9);
        expect(
          camera.getWorldDirection(new Vector3()).distanceTo(expected.direction),
        ).toBeLessThanOrEqual(1e-9);
      }
    },
  );
});

describe('ChaseCamera acceptance: steady grades projected through the real camera', () => {
  for (const grade of [0.2, 0.4, 0.6, 0.8]) {
    it.each(modes)(
      `keeps the wheel above -0.72 on a ${grade * 100}% ascent at $speedMps m/s, dir $dir`,
      ({ speedMps, dir }) => {
        const { camera, point, update } = steadyScene(grade, speedMps, dir);
        const { wheel, helmet } = wheelAndHelmet(point);
        for (let frame = 0; frame < 3; frame++) {
          update();
          const { lower, upper } = framingLimits(camera, wheel);
          expect(lower).toBeLessThanOrEqual(upper);
          const wheelNdc = wheel.clone().project(camera);
          expect(wheelNdc.z).toBeGreaterThan(-1);
          expect(wheelNdc.z).toBeLessThan(1);
          expect(wheelNdc.y).toBeGreaterThanOrEqual(CHASE_FRAME.wheelMinNdc - 1e-6);
          expect(helmet.clone().project(camera).y).toBeLessThanOrEqual(
            CHASE_FRAME.helmetMaxNdc + 1e-6,
          );
        }
      },
    );

    it.each(modes)(
      `keeps the helmet below 0.25 on a ${grade * 100}% descent at $speedMps m/s, dir $dir`,
      ({ speedMps, dir }) => {
        const { camera, point, update } = steadyScene(-grade, speedMps, dir);
        const { wheel, helmet } = wheelAndHelmet(point);
        for (let frame = 0; frame < 3; frame++) {
          update();
          // All requested descents are feasible: the higher rear road raises the boom.
          // Assert feasibility explicitly so an incompatible setup cannot silently pass.
          const { lower, upper } = framingLimits(camera, wheel);
          expect(lower).toBeLessThanOrEqual(upper);
          const helmetNdc = helmet.clone().project(camera);
          expect(helmetNdc.z).toBeGreaterThan(-1);
          expect(helmetNdc.z).toBeLessThan(1);
          expect(helmetNdc.y).toBeLessThanOrEqual(CHASE_FRAME.helmetMaxNdc + 1e-6);
          expect(wheel.clone().project(camera).y).toBeGreaterThanOrEqual(
            CHASE_FRAME.wheelMinNdc - 1e-6,
          );
        }
      },
    );
  }
});

describe('ChaseCamera acceptance: manual look and continuity', () => {
  it.each(modes)(
    'preserves the fully upward manual look on a 60% ascent at $speedMps m/s, dir $dir',
    ({ speedMps, dir }) => {
      const { camera, point, rider, update } = steadyScene(0.6, speedMps, dir);
      const expected = legacyView(0.6, speedMps, point.headingRad, rider, LOOK_PITCH_MIN_RAD);
      update(LOOK_PITCH_MIN_RAD);
      expect(
        camera.getWorldDirection(new Vector3()).distanceTo(expected.direction),
      ).toBeLessThanOrEqual(1e-9);
    },
  );

  it.each(modes)(
    'does not jump when upward dragging starts at -0.001 rad on a 60% ascent at $speedMps m/s, dir $dir',
    ({ speedMps, dir }) => {
      const { camera, update } = steadyScene(0.6, speedMps, dir);
      update();
      const before = camera.getWorldDirection(new Vector3());
      update(-0.001);
      const after = camera.getWorldDirection(new Vector3());
      expect(before.angleTo(after)).toBeLessThanOrEqual(0.01);
    },
  );

  it('changes direction by at most 3 degrees per frame entering a 60% ascent at maximum speed', () => {
    // A continuous elevation profile with an abrupt grade change at 100 m.
    // Start 30 m before it so both boom and aim are initialized on flat ground.
    const points = [roadPoint(0, 0), roadPoint(100, 0), roadPoint(500, 240)];
    const chase = new ChaseCamera(MAX_SPEED_MPS);
    const camera = newCamera();
    const terrain = new Group();
    let previous: Vector3 | undefined;
    let maxAngleRad = 0;
    let worstDistM = 0;
    for (let frame = 0; frame <= 360; frame++) {
      // Match the rendered travel distance: the simulation multiplies real speed by SPEED_SCALE.
      const state = rideState(MAX_SPEED_MPS, 1, 70 + frame * MAX_SPEED_MPS * SPEED_SCALE * DT_S);
      const point = directedSampleAt(points, state.distM, state.dir);
      chase.update(camera, DT_S, state, points, point, riderPosition(point), terrain);
      camera.updateMatrixWorld(true);
      const direction = camera.getWorldDirection(new Vector3());
      if (previous !== undefined) {
        const angleRad = previous.angleTo(direction);
        if (angleRad > maxAngleRad) {
          maxAngleRad = angleRad;
          worstDistM = state.distM;
        }
      }
      previous = direction;
    }
    expect(Number.isFinite(maxAngleRad)).toBe(true);
    expect(
      maxAngleRad,
      `Maximum ${(maxAngleRad * 180) / Math.PI} degrees at ${worstDistM} m`,
    ).toBeLessThanOrEqual((3 * Math.PI) / 180);
  });
});
