import { sampleRouteAt } from '@phuot/shared';
import type { Route } from '@phuot/shared';
import { Camera, Vector3 } from 'three';

function parameter(name: string, fallback: number) {
  const raw = new URLSearchParams(window.location.search).get(name);
  const value = raw === null ? fallback : Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export class FlyCamera {
  distM: number;
  speed = Math.max(0, Math.min(300, parameter('speed', 30)));
  paused = false;
  private target = new Vector3();
  private direction = new Vector3();
  private initialized = false;
  private route: Route;
  constructor(route: Route) {
    this.route = route;
    this.distM = Math.max(0, Math.min(route.lengthM, parameter('km', 0) * 1000));
  }
  key = (event: KeyboardEvent) => {
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) this.paused = !this.paused;
    }
    if (event.key === '+' || event.key === '=') this.speed = Math.min(300, this.speed + 10);
    if (event.key === '-') this.speed = Math.max(0, this.speed - 10);
  };
  nextDistance(dt: number) {
    return this.paused
      ? this.distM
      : Math.min(this.route.lengthM, this.distM + this.speed * Math.min(dt, 0.1));
  }
  update(camera: Camera, dt: number, ready: boolean) {
    if (ready) this.distM = this.nextDistance(dt);
    const p = sampleRouteAt(this.route.points, this.distM);
    const ahead = sampleRouteAt(this.route.points, this.distM + 60);
    camera.position.set(p.x, p.elevM + 12, -p.y);
    this.target.set(ahead.x - p.x, ahead.elevM - p.elevM - 9, p.y - ahead.y);
    if (this.target.lengthSq() < 1)
      this.target.set(Math.sin(p.headingRad) * 60, -9, -Math.cos(p.headingRad) * 60);
    this.direction.lerp(this.target, this.initialized ? 1 - Math.exp(-dt * 5) : 1);
    this.initialized = true;
    camera.lookAt(this.target.copy(camera.position).add(this.direction));
  }
}
