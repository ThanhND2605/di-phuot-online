import type { NetRideState, RoutePointLike } from '@phuot/shared';
import { sampleAlongDirection } from '@phuot/shared';
import { Camera, Group, Raycaster, Vector3 } from 'three';
import type { Intersection } from 'three';
import type { LookState } from './look-around';
import { LOOK_PITCH_MAX_RAD } from './look-around';

// Extra clearance lets the rear passenger see over the driver's helmet.
const PASSENGER_HEIGHT_M = 0.65;
const PASSENGER_DISTANCE_M = 0.8;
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
    look: Pick<LookState, 'yawRad' | 'pitchRad'> = { yawRad: 0, pitchRad: 0 },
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
    camera.lookAt(this.target);
    this.initialized = true;
  }
}
