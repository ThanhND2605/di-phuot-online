import type { RideState, Route } from '@phuot/shared';
import { sampleRouteAt } from '@phuot/shared';
import { Camera, Group, Raycaster, Vector3 } from 'three';
import type { Intersection } from 'three';

export class ChaseCamera {
  private boom = new Vector3();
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
    state: RideState,
    route: Route,
    rider: Vector3,
    terrain: Group,
  ) {
    const point = sampleRouteAt(route.points, state.distM);
    const ahead = sampleRouteAt(route.points, state.distM + 9);
    const distance = 6.5 + Math.min(state.speedMps / this.maxSpeedMps, 1) * 1.5;
    const behind = sampleRouteAt(route.points, state.distM - distance);
    const alpha = this.initialized ? -Math.expm1(-7 * dtS) : 1;
    this.desired.set(
      -Math.sin(point.headingRad) * distance,
      3.2 + Math.max(0, behind.elevM - point.elevM),
      Math.cos(point.headingRad) * distance,
    );
    // Smooth the boom relative to the bike so SPEED_SCALE cannot leave the camera behind.
    this.boom.lerp(this.desired, alpha);
    camera.position.copy(rider).add(this.boom);
    this.desired.set(ahead.x - point.x, ahead.elevM - point.elevM + 1.15, point.y - ahead.y);
    this.look.lerp(this.desired, alpha);
    this.target.copy(rider).add(this.look);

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
