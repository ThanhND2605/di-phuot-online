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
// Group-local bounds measured from RiderModel's visible, mounted mesh vertices
// (getVertexPosition includes the seated skeleton), rounded outward in metres.
// Solo: x ±0.629, y -0.001..2.738, z -1.018..1.280.
// setTravelPose('passenger'), rear person: y 0.356..2.819, z 0.159..1.981;
// vertices beyond the solo rear bound have y >= 1.261 (the streaming scarf).
const MODEL_HALF_WIDTH_M = 0.63;
const MODEL_BOTTOM_M = -0.001;
const MODEL_TOP_M = 2.74;
const MODEL_FRONT_M = -1.02;
const MODEL_REAR_M = 1.28;
const PILLION_BOTTOM_M = 1.25;
const PILLION_TOP_M = 2.82;
const PILLION_FRONT_M = 0.15;
const PILLION_REAR_M = 1.99;
const MIN_VIEW_DEPTH_M = 0.001;
const FRAME_FADE_DEPTH_M = 0.5;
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
    point: RoutePointLike & { headingRad: number; grade?: number },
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
      // Same signed grade and YXZ rotation as RiderModel.update; do not resample
      // the road, which may differ from the ground grade supplied by World.
      const slopeRad = Math.atan(point.grade ?? 0);
      const sinSlope = Math.sin(slopeRad);
      const cosSlope = Math.cos(slopeRad);
      const sinHeading = Math.sin(headingRad);
      const cosHeading = Math.cos(headingRad);
      const viewX =
        (this.target.x - camera.position.x) / Math.max(MIN_VIEW_DEPTH_M, targetDistanceM);
      const viewZ =
        (this.target.z - camera.position.z) / Math.max(MIN_VIEW_DEPTH_M, targetDistanceM);
      let minElevation = Infinity;
      let maxElevation = -Infinity;
      let minDepth = Infinity;
      // Fixed bike/driver and rear-person boxes, not a per-frame mesh traversal.
      // Include the pillion even with the driver's camera. Its feet are inside
      // the solo box; only its helmet/scarf need the second, higher box.
      // With positive view depths, projection has its extrema at box corners.
      for (let corner = 0; corner < 16; corner++) {
        const pillion = corner >= 8;
        const x = corner & 1 ? MODEL_HALF_WIDTH_M : -MODEL_HALF_WIDTH_M;
        const bottom = pillion ? PILLION_BOTTOM_M : MODEL_BOTTOM_M;
        const top = pillion ? PILLION_TOP_M : MODEL_TOP_M;
        const front = pillion ? PILLION_FRONT_M : MODEL_FRONT_M;
        const rear = pillion ? PILLION_REAR_M : MODEL_REAR_M;
        const y = corner & 2 ? top : bottom;
        const z = corner & 4 ? rear : front;
        const pitchedY = y * cosSlope - z * sinSlope;
        const pitchedZ = y * sinSlope + z * cosSlope;
        const depth =
          (rider.x + x * cosHeading - pitchedZ * sinHeading - camera.position.x) * viewX +
          (rider.z + x * sinHeading + pitchedZ * cosHeading - camera.position.z) * viewZ;
        const elevation = Math.atan2(rider.y + pitchedY - camera.position.y, depth);
        minDepth = Math.min(minDepth, depth);
        minElevation = Math.min(minElevation, elevation);
        maxElevation = Math.max(maxElevation, elevation);
      }
      this.framing.modelMinElevationRad = minElevation;
      this.framing.modelMaxElevationRad = maxElevation;
      // A terrain-shortened boom can put the envelope across/behind the camera.
      // Fade out before that happens: pitch alone cannot frame it, and an abrupt
      // switch at zero depth would jump between the correction and manual aim.
      const depthWeight = Math.max(
        0,
        Math.min(1, (minDepth - MIN_VIEW_DEPTH_M) / FRAME_FADE_DEPTH_M),
      );
      this.framing.weight *= depthWeight * depthWeight * (3 - 2 * depthWeight);
      if (targetDistanceM <= MIN_VIEW_DEPTH_M) this.framing.weight = 0;
      const framed = framedPitchRad(this.framing);
      if (framed !== pitchRad)
        this.target.y =
          camera.position.y +
          Math.tan(Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, framed))) *
            targetDistanceM;
    }
    camera.lookAt(this.target);
    this.initialized = true;
  }
}
