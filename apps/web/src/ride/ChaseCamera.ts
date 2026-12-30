import type { NetRideState, RoutePointLike } from '@phuot/shared';
import { sampleAlongDirection } from '@phuot/shared';
import { Camera, Group, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import type { Intersection } from 'three';
import { framedPitchRad, type ChaseFraming } from './chase-framing';
import type { LookState } from './look-around';
import { LOOK_PITCH_MAX_RAD, LOOK_PITCH_MIN_RAD } from './look-around';

// Extra clearance lets the rear passenger see over the driver's helmet.
const PASSENGER_HEIGHT_M = 0.65;
const PASSENGER_DISTANCE_M = 0.8;
// RiderModel lifts its group above the road; subtract this to frame the wheel contact point.
const RIDER_LIFT_M = 0.15;
// Road-to-helmet envelope measured from RiderModel on level ground, including its lift.
const RIDER_HEIGHT_M = 2.88;
// A quarter-turn gives manual sightseeing full control of the view.
const FRAME_FADE_YAW_RAD = Math.PI / 2;
const FORWARD_LOOK = { yawRad: 0, pitchRad: 0 } as const;
const UP = new Vector3(0, 1, 0);

export class ChaseCamera {
  private boom = new Vector3();
  private offset = new Vector3();
  private aim = new Vector3();
  private desired = new Vector3();
  private look = new Vector3();
  private target = new Vector3();
  private origin = new Vector3();
  private direction = new Vector3();
  private ray = new Raycaster();
  private hits: Intersection[] = [];
  private framing: ChaseFraming = {
    pitchRad: 0,
    aboveWheelM: 0,
    flatDistanceM: 0,
    riderHeightM: RIDER_HEIGHT_M,
    fovRad: 0,
    weight: 1,
  };
  private initialized = false;
  private maxSpeedMps: number;

  constructor(maxSpeedMps: number) {
    this.maxSpeedMps = maxSpeedMps;
  }

  update(
    camera: Camera,
    dtS: number,
    state: NetRideState,
    points: readonly RoutePointLike[],
    point: RoutePointLike & { headingRad: number },
    rider: Vector3,
    terrain: Group,
    look: Pick<LookState, 'yawRad' | 'pitchRad'> = FORWARD_LOOK,
    shakeM = 0,
    shakeTimeS = 0,
    passenger = false,
  ) {
    const headingRad = point.headingRad;
    const ahead = sampleAlongDirection(points, state.distM, state.dir, 9);
    const distance =
      (passenger ? PASSENGER_DISTANCE_M : 0) +
      6.5 +
      Math.min(state.speedMps / this.maxSpeedMps, 1) * 1.5;
    const behind = sampleAlongDirection(points, state.distM, state.dir, -distance);
    const alpha = this.initialized ? -Math.expm1(-7 * dtS) : 1;
    this.desired.set(
      -Math.sin(headingRad) * distance,
      3.2 + (passenger ? PASSENGER_HEIGHT_M : 0) + Math.max(0, behind.elevM - point.elevM),
      Math.cos(headingRad) * distance,
    );
    // Smooth the boom relative to the bike so SPEED_SCALE cannot leave the camera behind.
    this.boom.lerp(this.desired, alpha);
    this.offset.copy(this.boom);
    this.desired.set(
      Math.sin(headingRad) * 9,
      ahead.elevM - point.elevM + 1.15,
      -Math.cos(headingRad) * 9,
    );
    this.look.lerp(this.desired, alpha);
    this.aim.copy(this.look);
    if (look.yawRad !== 0 || look.pitchRad !== 0) {
      // Orbit the smoothed boom: pitch lifts the camera on the same radius, and pulls the aim
      // point in so a full pitch looks ~30° down into a gorge instead of at the horizon.
      const flat = Math.hypot(this.offset.x, this.offset.z);
      const radius = this.offset.length();
      const elevation = Math.max(0.05, Math.atan2(this.offset.y, flat) + look.pitchRad);
      const shrink = flat > 0 ? (radius * Math.cos(elevation)) / flat : 1;
      this.offset.set(this.offset.x * shrink, radius * Math.sin(elevation), this.offset.z * shrink);
      const down = Math.max(0, look.pitchRad) / LOOK_PITCH_MAX_RAD;
      this.aim.multiplyScalar(1 - 0.6 * down);
      this.aim.y = this.look.y + Math.max(0, -look.pitchRad) * 12;
      // Three's +Y rotation turns north toward west, so looking right is a negative angle.
      this.offset.applyAxisAngle(UP, -look.yawRad);
      this.aim.applyAxisAngle(UP, -look.yawRad);
    }
    camera.position.copy(rider).add(this.offset);
    this.target.copy(rider).add(this.aim);
    // Apply before both terrain checks; never accumulate jitter into the chase boom.
    camera.position.x += Math.sin(shakeTimeS * 43) * shakeM;
    camera.position.y += Math.sin(shakeTimeS * 57) * shakeM;
    camera.position.z += Math.cos(shakeTimeS * 37) * shakeM;

    // Test the rendered, carved terrain: route elevation alone misses the hillside on a bend.
    terrain.updateWorldMatrix(true, true);
    this.origin.copy(camera.position);
    this.origin.y += 100;
    this.direction.set(0, -1, 0);
    this.ray.set(this.origin, this.direction);
    this.ray.far = 200;
    this.hits.length = 0;
    this.ray.intersectObjects(terrain.children, false, this.hits);
    const ground = this.hits[0];
    if (ground) camera.position.y = Math.max(camera.position.y, ground.point.y + 1.2);

    this.origin.copy(rider);
    this.origin.y += 1.5;
    this.direction.subVectors(camera.position, this.origin);
    this.ray.far = this.direction.length();
    this.direction.normalize();
    this.ray.set(this.origin, this.direction);
    this.hits.length = 0;
    this.ray.intersectObjects(terrain.children, false, this.hits);
    const obstruction = this.hits[0];
    if (obstruction)
      camera.position
        .copy(this.origin)
        .addScaledVector(this.direction, Math.max(0, obstruction.distance - 0.6));

    // Use the final boom after shake and both terrain checks. Only change target height,
    // leaving camera position, horizontal heading and an already-framed view untouched.
    if (camera instanceof PerspectiveCamera) {
      const manual = Math.min(
        1,
        Math.max(
          Math.abs(look.yawRad) / FRAME_FADE_YAW_RAD,
          look.pitchRad < 0
            ? look.pitchRad / LOOK_PITCH_MIN_RAD
            : look.pitchRad / LOOK_PITCH_MAX_RAD,
        ),
      );
      // Smoothstep keeps both ends of the fade continuous, including the start of a drag.
      this.framing.weight = 1 - manual * manual * (3 - 2 * manual);
      this.framing.aboveWheelM = camera.position.y - rider.y + RIDER_LIFT_M;
      this.framing.flatDistanceM = Math.hypot(
        camera.position.x - rider.x,
        camera.position.z - rider.z,
      );
      this.framing.fovRad = (camera.getEffectiveFOV() * Math.PI) / 180;
      const targetDistanceM = Math.hypot(
        this.target.x - camera.position.x,
        this.target.z - camera.position.z,
      );
      const pitchRad = Math.atan2(this.target.y - camera.position.y, targetDistanceM);
      this.framing.pitchRad = pitchRad;
      const framed = framedPitchRad(this.framing);
      if (framed !== pitchRad)
        this.target.y = camera.position.y + Math.tan(framed) * targetDistanceM;
    }
    camera.lookAt(this.target);
    this.initialized = true;
  }
}
